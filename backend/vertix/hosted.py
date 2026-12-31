"""Private PostgreSQL workspace and Storage adapter for the hosted API."""

import asyncio
import hashlib
import tempfile
from contextlib import asynccontextmanager, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID, uuid4

import httpx
import psycopg
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .drafts import DraftStore
from .errors import InferenceWindowFull, VertixError
from .schemas import Event, Process
from .store import Store, now

CONSENT_VERSION = 'non-sensitive-v1'
BUCKET = 'vertix-online-sources'
WORKER_LOCK = 683149372001


class RuntimeStorage:
    def __init__(self, client, max_bytes):
        self.client = client
        self.max_bytes = max_bytes

    @staticmethod
    def key(owner, identifier):
        return f'{UUID(str(owner))}/{UUID(str(identifier))}/source'

    def put(self, owner, identifier, mime, content):
        try:
            response = self.client.post(f'/storage/v1/object/{BUCKET}/{self.key(owner, identifier)}',
                                        headers={'Content-Type': mime, 'x-upsert': 'false'}, content=content)
            if response.status_code in {400, 409}:
                # A previous PUT may have succeeded before its acknowledgment was lost.
                # The reserved key is private and never reused for a different digest.
                if self.get(owner, identifier) == content:
                    return
            response.raise_for_status()
        except httpx.HTTPError:
            raise VertixError('Private Storage could not save the source. Retry the same file.', 503) from None

    def get(self, owner, identifier):
        path = self.key(owner, identifier)
        body = bytearray()
        try:
            with self.client.stream('GET', f'/storage/v1/object/authenticated/{BUCKET}/{path}',
                                    headers={'Accept-Encoding': 'identity'}) as response:
                if response.status_code == 404:
                    raise VertixError('The private source is missing. Retry the upload or remove the record.', 409)
                response.raise_for_status()
                if response.headers.get('content-encoding', 'identity').lower() != 'identity':
                    raise VertixError('Private Storage returned an unsupported source encoding.', 502)
                for chunk in response.iter_bytes(chunk_size=65_536):
                    if len(body) + len(chunk) > self.max_bytes:
                        raise VertixError('The private source exceeds the online processing limit.', 413)
                    body.extend(chunk)
        except httpx.HTTPError:
            raise VertixError('Private Storage could not read the source. Try again shortly.', 503) from None
        return bytes(body)

    def delete(self, owner, identifier):
        try:
            response = self.client.request('DELETE', f'/storage/v1/object/{BUCKET}',
                                           json={'prefixes': [self.key(owner, identifier)]})
            response.raise_for_status()
        except httpx.HTTPError:
            raise VertixError('Private Storage could not remove the source. Retry deletion.', 503) from None


class HostedConnection:
    """Run the existing parameterized store queries under the current owner."""

    def __init__(self, connection, owner):
        self.connection = connection
        self.owner = owner

    def execute(self, sql, arguments=()):
        if sql == 'begin immediate':
            return self.connection.execute('select pg_advisory_xact_lock(hashtextextended(%s, 787232))', (self.owner,))
        return self.connection.execute(sql.replace('?', '%s'), arguments)


class HostedDraftStore(DraftStore):
    search = 'strpos(lower(name), ?) > 0'

    @staticmethod
    def prepare_search(db):
        pass


class HostedDatabase:
    def __init__(self, settings, storage, connection_options=None):
        self.settings = settings
        self.storage = storage
        self.dsn = settings.hosted_database_url.get_secret_value()
        options = {'sslmode': 'verify-full', 'sslrootcert': 'system',
                   'connect_timeout': 5, 'row_factory': dict_row, 'prepare_threshold': None}
        if connection_options is None:
            try:
                parsed = conninfo_to_dict(self.dsn)
            except psycopg.Error:
                raise ValueError('The hosted database URL is invalid.') from None
            hostname = parsed.get('host', '')
            project = urlsplit(settings.supabase_url).hostname.split('.')[0]
            if (hostname != f'db.{project}.supabase.co' and not hostname.endswith('.pooler.supabase.com')) or parsed.get('hostaddr'):
                raise ValueError('Use the configured Supabase direct endpoint or session pooler for hosted persistence.')
            if hostname.endswith('.pooler.supabase.com') and (parsed.get('port', '5432') != '5432' or
                                                               parsed.get('user') != f'vertix_hosted_runtime.{project}'):
                raise ValueError('Use the Supabase session pooler and the dedicated role for this project.')
            if hostname.startswith('db.') and parsed.get('user') != 'vertix_hosted_runtime':
                raise ValueError('Use the dedicated hosted runtime role.')
        else:
            options.update(connection_options)  # Only the local integration harness supplies overrides.
            if options['sslmode'] == 'disable':
                options.pop('sslrootcert', None)
        self.options = options
        self.pool = ConnectionPool(self.dsn, kwargs=options, min_size=0, max_size=4, timeout=6, open=False)

    @contextmanager
    def connect(self, owner=None, *, scheduler=False, meter=False):
        with self.pool.connection() as connection:
            connection.execute("set local search_path to pg_catalog, vertix_hosted")
            connection.execute("set local statement_timeout = '8000ms'")
            connection.execute("set local lock_timeout = '5000ms'")
            if owner:
                connection.execute("select set_config('vertix.owner', %s, true)", (str(owner),))
            if scheduler:
                connection.execute("select set_config('vertix.scheduler', 'on', true)")
            if meter:
                connection.execute("select set_config('vertix.meter', 'on', true)")
            yield HostedConnection(connection, str(owner) if owner else None)

    def verify(self):
        with self.connect() as db:
            row = db.execute('select current_user as role').fetchone()
            if row['role'] != 'vertix_hosted_runtime':
                raise RuntimeError('The online database connection must use vertix_hosted_runtime.')
            db.execute('select 1 from documents limit 1')
            db.execute('select 1 from jobs limit 1')
            db.execute('select 1 from transformation_drafts limit 1')
        if not self.settings.preview_mode:
            with self.connect(meter=True) as db:
                db.execute("delete from inference_usage where starts_at < now() - interval '2 days'")

    def account(self, owner, claim=None):
        return HostedStore(self, UUID(str(owner)), claim)

    def reserve_inference(self, tokens):
        current = datetime.now(UTC)
        windows = [('day', current.replace(hour=0, minute=0, second=0, microsecond=0),
                    self.settings.daily_inference_requests, self.settings.daily_inference_tokens),
                   ('minute', current.replace(second=0, microsecond=0), self.settings.minute_inference_requests,
                    self.settings.minute_inference_tokens)]
        with self.connect(meter=True) as db:
            for bucket, starts, request_cap, token_cap in windows:
                if tokens > token_cap:
                    raise VertixError('This section exceeds the online token budget. Use a shorter document.', 429)
                reserved = db.execute('''insert into inference_usage (bucket, starts_at, requests, tokens)
                    values (?,?,1,?) on conflict (bucket, starts_at) do update
                    set requests=inference_usage.requests + 1, tokens=inference_usage.tokens + excluded.tokens
                    where inference_usage.requests < ? and inference_usage.tokens + excluded.tokens <= ?
                    returning requests''', (bucket, starts, tokens, request_cap, token_cap)).fetchone()
                if not reserved:
                    if bucket == 'minute':
                        raise InferenceWindowFull(60 - current.second - current.microsecond / 1_000_000)
                    raise VertixError('The daily online inference budget is exhausted. Retry after midnight UTC.', 429)

    @contextmanager
    def leadership(self):
        with psycopg.connect(self.dsn, **self.options, autocommit=True) as connection:
            row = connection.execute('select pg_try_advisory_lock(%s) as acquired', (WORKER_LOCK,)).fetchone()
            yield connection if row['acquired'] else None

    def next_account(self, status):
        with self.connect(scheduler=True) as db:
            return db.execute('select owner_id from jobs where status=? order by created, id limit 1', (status,)).fetchone()

    def recover_jobs(self):
        while row := self.next_account('running'):
            with self.connect(row['owner_id']) as db:
                db.execute('begin immediate')
                db.execute("""update jobs set status='failed', error=?, claim_token=null where status='running'""",
                           ('The online worker restarted. Retry this document.',))


class HostedStore(Store):
    source_status = 'Online file'
    saved_message = 'Extraction and validation saved in your private workspace.'

    def __init__(self, runtime, owner, claim):
        self.runtime = runtime
        self.owner = owner
        self.claim = claim
        self.drafts = HostedDraftStore(self.connect)

    @contextmanager
    def connect(self):
        with self.runtime.connect(self.owner) as db:
            if self.claim:
                db.execute('begin immediate')
                identifier, token = self.claim
                claimed = db.execute("select id from jobs where id=? and claim_token=? and status='running' for update",
                                     (identifier, token)).fetchone()
                if not claimed:
                    raise VertixError('The online worker no longer owns this job.', 409)
            yield db

    def use_submission(self, db, category):
        record = db.execute('''insert into account_usage (day, category, count) values (?,?,1)
            on conflict (owner_id, day, category) do update set count=account_usage.count+1
            where account_usage.count < ? returning count''',
                            (datetime.now(UTC).date(), category, self.runtime.settings.daily_submissions)).fetchone()
        if not record:
            raise VertixError('Your daily online submission limit is reached. Try again after midnight UTC.', 429)

    def ingest(self, name, mime, content):
        digest = hashlib.sha256(content).hexdigest()
        with self.connect() as db:
            db.execute('begin immediate')
            row = db.execute('select * from documents where digest=?', (digest,)).fetchone()
            if row and row['storage_state'] == 'available':
                return self.document(db, row, duplicate=True)
            if not row:
                usage = db.execute('select count(*) as files, coalesce(sum(bytes),0) as size from documents').fetchone()
                if usage['files'] >= 30 or usage['size'] + len(content) > 30 * 1024 * 1024:
                    raise VertixError('Your private source archive is full. Remove a source first.', 413)
                self.use_submission(db, 'upload')
                identifier = str(uuid4())
                db.execute('insert into documents (id,digest,name,mime,bytes,added) values (?,?,?,?,?,?)',
                           (identifier, digest, name, mime, len(content), now()))
            else:
                identifier = row['id']
        with self.connect() as db:
            db.execute('begin immediate')
            record = self.record(db, identifier)
            if record['storage_state'] == 'available':
                return self.document(db, record, duplicate=True)
            if record['storage_state'] != 'pending':
                raise VertixError('This source is being removed. Finish deletion before uploading it again.', 409)
            self.runtime.storage.put(self.owner, identifier, record['mime'], content)
            db.execute("update documents set storage_state='available' where id=?", (identifier,))
            return self.document(db, self.record(db, identifier))

    @staticmethod
    def available(row):
        if row['storage_state'] != 'available':
            raise VertixError('This online source is pending upload or deletion.', 409)
        return row

    def source(self, identifier):
        with self.connect() as db:
            row = self.available(self.record(db, identifier))
        data = self.runtime.storage.get(self.owner, identifier)
        if len(data) != row['bytes'] or hashlib.sha256(data).hexdigest() != row['digest']:
            raise VertixError('The private source could not be verified.', 502)
        return row['mime'], data

    @asynccontextmanager
    async def source_path(self, identifier):
        _, data = await asyncio.to_thread(self.source, identifier)
        scratch = self.runtime.settings.data_dir / 'scratch'
        scratch.mkdir(mode=0o700, parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='online-', dir=scratch) as directory:
            path = Path(directory) / 'source'
            await asyncio.to_thread(path.write_bytes, data)
            yield path

    def enqueue(self, identifier, request: Process, limit):
        raw = request.model_dump_json()
        with self.connect() as db:
            db.execute('begin immediate')
            self.available(self.record(db, identifier))
            active = db.execute("select id, request from jobs where document_id=? and status in ('queued','running')", (identifier,)).fetchone()
            if active:
                if Process.model_validate_json(active['request']) != request:
                    raise VertixError('A different job is already active for this source.', 409)
                return UUID(active['id'])
            done = db.execute("""select jobs.id from jobs
                where jobs.document_id=? and jobs.request=? and jobs.status='completed'
                and (exists(select 1 from transformation_drafts where job_id=jobs.id)
                or (json_extract(jobs.request, '$.transformTo') is null and
                    jobs.id=(select latest.id from jobs latest where latest.document_id=jobs.document_id
                        and latest.status='completed' and json_extract(latest.request, '$.transformTo') is null
                        order by latest.created desc limit 1)))
                order by jobs.created desc limit 1""", (identifier, raw)).fetchone()
            if done:
                return UUID(done['id'])
            db.execute("select pg_advisory_xact_lock(683149372002)")
            db.execute("select set_config('vertix.scheduler', 'on', true)")
            queued = db.execute("select count(*) as total from jobs where status in ('queued','running')").fetchone()['total']
            db.execute("select set_config('vertix.scheduler', 'off', true)")
            if queued >= limit:
                raise VertixError('The online processing queue is full. Retry shortly.', 429)
            self.use_submission(db, 'job')
            job_id = uuid4()
            event = Event(stage='Ingest', progress=0, message='Waiting for the online worker.')
            db.execute('insert into jobs (id,document_id,created,status,request,event,consent_version) values (?,?,?,?,?,?,?)',
                       (str(job_id), identifier, now(), 'queued', raw, event.model_dump_json(), CONSENT_VERSION))
            return job_id

    def take_job(self):
        with self.connect() as db:
            db.execute('begin immediate')
            job = db.execute("""select jobs.*, documents.mime from jobs
                join documents on documents.id=jobs.document_id and documents.owner_id=jobs.owner_id
                where jobs.status='queued' order by jobs.created, jobs.id limit 1""").fetchone()
            if job:
                token = str(uuid4())
                db.execute("update jobs set status='running', claim_token=? where id=?", (token, job['id']))
                job['claim_token'] = token
            return job

    def delete(self, identifier):
        with self.connect() as db:
            db.execute('begin immediate')
            self.record(db, identifier)
            if db.execute("select 1 from jobs where document_id=? and status in ('queued','running')", (identifier,)).fetchone():
                raise VertixError('Wait for processing or cancel the queued job before removing the document.', 409)
            db.execute("update documents set storage_state='deleting' where id=?", (identifier,))
        with self.connect() as db:
            db.execute('begin immediate')
            row = db.execute('select id from documents where id=?', (identifier,)).fetchone()
            if row:
                self.runtime.storage.delete(self.owner, identifier)
                db.execute('delete from documents where id=?', (identifier,))
