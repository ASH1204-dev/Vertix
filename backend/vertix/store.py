import hashlib
import json
import sqlite3
from contextlib import asynccontextmanager, contextmanager, suppress
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4

from .drafts import DraftStore
from .errors import VertixError
from .schemas import Document, Event, Fields, Job, JobResult, Process, Report, Review, ReviewInput
from .transform_types import Draft

ACTIVE = ('queued', 'running')


def now() -> str:
    return datetime.now(UTC).isoformat()


def required(row):
    if row is None:
        raise VertixError('That record was not found.', 404)
    return row


class Store:
    source_status = 'Local file'
    saved_message = 'Extraction and validation saved on this device.'

    def __init__(self, directory: Path):
        self.directory = directory
        self.files = directory / 'files'
        self.database = directory / 'vertix.sqlite3'
        self.drafts = DraftStore(self.connect)

    @contextmanager
    def connect(self):
        conn = sqlite3.connect(self.database, timeout=4)
        conn.row_factory = sqlite3.Row
        conn.execute('pragma foreign_keys=on')
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def initialize(self):
        self.files.mkdir(parents=True, exist_ok=True, mode=0o700)
        with self.connect() as db:
            db.execute('pragma journal_mode=wal')
            db.executescript('''
                create table if not exists documents (
                    id text primary key, digest text unique not null, name text not null,
                    mime text not null, bytes integer not null, added text not null,
                    report text
                );
                create index if not exists document_history on documents (added desc, id desc);
                create table if not exists jobs (
                    id text primary key, document_id text not null references documents(id) on delete cascade,
                    created text not null, status text not null, request text not null,
                    event text not null, error text, result text
                );
                create index if not exists document_jobs on jobs (document_id, created desc);
                create index if not exists job_queue on jobs (status, created);
                create unique index if not exists active_job_per_document on jobs (document_id)
                    where status in ('queued', 'running');
                create table if not exists reviews (
                    id text primary key, document_id text not null references documents(id) on delete cascade,
                    created text not null, payload text not null
                );
                create index if not exists document_reviews on reviews (document_id, created);
            ''')
            self.drafts.migrate(db)
            db.execute("update jobs set status='failed', error=? where status='running'", ('Processing stopped when the server shut down. Start it again from the document.',))
            existing = {row['id'] for row in db.execute('select id from documents')}
        self.clean_files(existing)

    def clean_files(self, existing: set[str]):
        for path in self.files.iterdir():
            try:
                identifier = str(UUID(path.stem))
            except ValueError:
                continue
            if path.suffix == '.part' or (path.suffix == '.source' and identifier not in existing):
                with suppress(OSError):
                    path.unlink()

    def path(self, document_id: str) -> Path:
        return self.files / f'{UUID(document_id)}.source'

    @asynccontextmanager
    async def source_path(self, identifier: str):
        yield self.path(identifier)

    def ingest(self, name: str, mime: str, content: bytes) -> Document:
        digest = hashlib.sha256(content).hexdigest()
        identifier = str(uuid4())
        path = self.path(identifier)
        temporary = path.with_suffix('.part')
        try:
            with self.connect() as db:
                db.execute('begin immediate')
                duplicate = db.execute('select * from documents where digest=?', (digest,)).fetchone()
                if duplicate and self.path(duplicate['id']).exists():
                    return self.document(db, duplicate, duplicate=True)
                if duplicate:
                    raise VertixError('The existing copy has lost its local file. Remove that record before uploading it again.', 409)
                temporary.write_bytes(content)
                temporary.replace(path)
                db.execute('insert into documents (id,digest,name,mime,bytes,added) values (?,?,?,?,?,?)', (identifier, digest, name, mime, len(content), now()))
                result = self.document(db, self.record(db, identifier))
            return result
        except BaseException:
            temporary.unlink(missing_ok=True)
            path.unlink(missing_ok=True)
            raise

    def record(self, db, identifier: str):
        return required(db.execute('select * from documents where id=?', (identifier,)).fetchone())

    def reviews(self, db, identifier: str) -> list[Review]:
        rows = db.execute('select payload from reviews where document_id=? order by created,id', (identifier,))
        return [Review.model_validate_json(row['payload']) for row in rows]

    def document(self, db, row, duplicate: bool = False, include_reviews: bool = True) -> Document:
        job = db.execute("select status from jobs where document_id=? and json_extract(request, '$.transformTo') is null order by created desc limit 1", (row['id'],)).fetchone()
        reviews = self.reviews(db, row['id']) if include_reviews else []
        latest = reviews[-1] if reviews else self.latest_review(db, row['id'])
        report = json.loads(row['report']) if row['report'] else None
        if latest:
            completed = db.execute("select created from jobs where document_id=? and status='completed' and json_extract(request, '$.transformTo') is null order by created desc limit 1", (row['id'],)).fetchone()
            if completed and latest.date < datetime.fromisoformat(completed['created']):
                latest = None
        status = 'Pending review' if report and report['issues'] else 'Ready' if report else self.source_status
        return Document(id=row['id'], name=row['name'], added=row['added'], mimeType=row['mime'], bytes=row['bytes'], duplicate=duplicate,
                        status=latest.decision if latest else status, processingStatus=job['status'] if job else 'unprocessed',
                        reviews=reviews, original=report['fields'] if report else None,
                        fields=latest.fields if latest else report['fields'] if report else None)

    def latest_review(self, db, identifier: str):
        row = db.execute('select payload from reviews where document_id=? order by created desc,id desc limit 1', (identifier,)).fetchone()
        return Review.model_validate_json(row['payload']) if row else None

    def get(self, identifier: str) -> Document:
        with self.connect() as db:
            return self.document(db, self.record(db, identifier))

    def source_metadata(self, identifier: str):
        with self.connect() as db:
            return required(db.execute('select name, mime from documents where id=?', (identifier,)).fetchone())

    def history(self, limit: int, offset: int) -> list[Document]:
        with self.connect() as db:
            rows = db.execute('select * from documents order by added desc,id desc limit ? offset ?', (limit, offset))
            return [self.document(db, row, include_reviews=False) for row in rows]

    def report(self, identifier: str) -> Report | None:
        with self.connect() as db:
            row = self.record(db, identifier)
            return Report.model_validate_json(row['report']) if row['report'] else None

    def enqueue(self, identifier: str, request: Process, limit: int) -> UUID:
        with self.connect() as db:
            db.execute('begin immediate')
            self.record(db, identifier)
            if not self.path(identifier).is_file():
                raise VertixError('The local file for this document is missing.', 409)
            active = db.execute("select id, request from jobs where document_id=? and status in ('queued','running')", (identifier,)).fetchone()
            if active:
                if Process.model_validate_json(active['request']) != request:
                    raise VertixError('A different job is already active for this source. Wait for it before starting another.', 409)
                return UUID(active['id'])
            if db.execute("select count(*) from jobs where status in ('queued','running')").fetchone()[0] >= limit:
                raise VertixError('The processing queue is full. Retry after another job finishes.', 429)
            job_id = uuid4()
            event = Event(stage='Ingest', progress=0, message='Waiting for the local worker.')
            db.execute('insert into jobs (id,document_id,created,status,request,event) values (?,?,?,?,?,?)', (str(job_id), identifier, now(), 'queued', request.model_dump_json(), event.model_dump_json()))
            return job_id

    def take_job(self):
        with self.connect() as db:
            db.execute('begin immediate')
            row = db.execute('''select jobs.*, documents.mime from jobs join documents on documents.id=jobs.document_id
                                where jobs.status='queued' order by jobs.created limit 1''').fetchone()
            if row:
                db.execute("update jobs set status='running' where id=?", (row['id'],))
            return row

    def progress(self, job_id: str, event: Event):
        with self.connect() as db:
            db.execute("update jobs set event=? where id=? and status='running'", (event.model_dump_json(), job_id))

    def finish(self, job_id: str, report: Report):
        event = Event(stage='Store', progress=100, message=self.saved_message)
        result = JobResult(documentId=report.documentId, fields=report.fields)
        with self.connect() as db:
            db.execute('update documents set report=? where id=?', (report.model_dump_json(), str(report.documentId)))
            db.execute("update jobs set status='completed', event=?, result=? where id=?", (event.model_dump_json(), result.model_dump_json(), job_id))

    def finish_transformation(self, job_id: str, document_id: str, draft: Draft):
        event = Event(stage='Store', progress=100, message='The transformation draft is ready to edit.')
        with self.connect() as db:
            db.execute('begin immediate')
            source = self.record(db, document_id)
            identifier = self.drafts.insert(db, draft, document_id, source['name'], original=draft, job_id=job_id)
            result = JobResult(documentId=document_id, fields=Fields(), draft=draft, draftId=identifier)
            db.execute("update jobs set status='completed', event=?, result=? where id=?",
                       (event.model_dump_json(), result.model_dump_json(), job_id))

    def fail(self, job_id: str, message: str):
        with self.connect() as db:
            db.execute("update jobs set status='failed', error=? where id=? and status='running'", (message, job_id))

    def job(self, identifier: str) -> Job:
        with self.connect() as db:
            row = required(db.execute('select * from jobs where id=?', (identifier,)).fetchone())
            result = json.loads(row['result']) if row['result'] else None
            if result and result.get('draft') and not result.get('draftId'):
                saved = db.execute('select id from transformation_drafts where job_id=?', (identifier,)).fetchone()
                if saved:
                    result['draftId'] = saved['id']
            return Job(jobId=row['id'], status=row['status'], error=row['error'], event=json.loads(row['event']), result=result)

    def cancel(self, identifier: str):
        with self.connect() as db:
            db.execute('begin immediate')
            row = required(db.execute('select status from jobs where id=?', (identifier,)).fetchone())
            if row['status'] == 'cancelled':
                return
            if row['status'] != 'queued':
                raise VertixError('Only jobs waiting in the queue can be cancelled.', 409)
            event = Event(stage='Ingest', progress=0, message='Job cancelled before processing began.')
            db.execute("update jobs set status='cancelled', error=?, event=? where id=?", (event.message, event.model_dump_json(), identifier))

    def review(self, identifier: str, payload: ReviewInput):
        with self.connect() as db:
            db.execute('begin immediate')
            if not self.record(db, identifier)['report']:
                raise VertixError('Process the document before adding a review.', 409)
            if db.execute("select 1 from jobs where document_id=? and status in ('queued','running')", (identifier,)).fetchone():
                raise VertixError('Wait for processing to finish before recording a review.', 409)
            if db.execute('select count(*) as total from reviews where document_id=?', (identifier,)).fetchone()['total'] >= 100:
                raise VertixError('This document has reached its review history limit.', 409)
            entry = Review(id=uuid4(), date=datetime.now(UTC), **payload.model_dump(exclude={'date'}))
            db.execute('insert into reviews (id,document_id,created,payload) values (?,?,?,?)',
                       (str(entry.id), identifier, entry.date.isoformat(), entry.model_dump_json()))

    def delete(self, identifier: str):
        with self.connect() as db:
            db.execute('begin immediate')
            self.record(db, identifier)
            active = db.execute("select 1 from jobs where document_id=? and status in ('queued','running')", (identifier,)).fetchone()
            if active:
                raise VertixError('Wait for processing or cancel the queued job before removing the document.', 409)
            db.execute('delete from documents where id=?', (identifier,))
        try:
            self.path(identifier).unlink(missing_ok=True)
        except OSError:
            raise VertixError('The record was removed. A locked source file will be cleaned up on the next launch.', 503) from None
