import json
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import Field, StringConstraints, ValidationError

from .errors import VertixError
from .transform_calculate import calculate
from .transform_types import Draft, Strict, Target, blank

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Revision = Annotated[int, Field(ge=1)]
DraftStatus = Literal['draft', 'incomplete', 'ready', 'exported']
Sort = Literal['modified', 'created']


class NewDraft(Strict):
    target: Target
    source_id: UUID | None = None


class ExpectedRevision(Strict):
    revision: Revision


class SaveDraft(ExpectedRevision):
    mutation_id: UUID
    draft: Draft


class RenameDraft(ExpectedRevision):
    name: Name


class DraftSummary(Strict):
    id: UUID
    source_id: UUID | None
    source_name: str | None
    name: str
    target: Target
    status: DraftStatus
    incomplete: bool
    revision: int
    schema_version: int
    created_at: datetime
    modified_at: datetime
    exported_at: datetime | None


class SavedDraft(DraftSummary):
    draft: Draft
    original: Draft | None


class DraftPage(Strict):
    items: list[DraftSummary]
    next_offset: int | None


def stamp() -> str:
    return datetime.now(UTC).isoformat(timespec='microseconds')


def draft_status(draft: Draft) -> DraftStatus:
    if draft.findings:
        return 'incomplete'
    return 'draft' if draft.target == 'contract' else 'ready'


def suggested_name(draft: Draft, source_name: str | None) -> str:
    names = {'invoice':'invoice_number', 'receipt':'receipt_number', 'contract':'title',
             'statement':'account', 'report':'title'}
    for field in draft.fields:
        if field.key == names[draft.target] and field.value:
            label = ' '.join(field.value.split())
            if field.key == 'title':
                return label[:120]
            return (draft.target.title() + ' ' + label)[:120]
    if source_name:
        return (draft.target.title() + ' from ' + source_name)[:120]
    return 'Untitled ' + draft.target


class DraftStore:
    search = 'instr(unicode_fold(name), ?) > 0'

    def __init__(self, connect):
        self.connect = connect

    @staticmethod
    def prepare_search(db):
        db.create_function('unicode_fold', 1, str.casefold, deterministic=True)

    def migrate(self, db):
        # DDL and the completed-job backfill share one transaction. The marker also
        # prevents deleted drafts from being recreated on the next startup.
        db.execute('begin immediate')
        db.execute('''create table if not exists workspace_schema_migrations (
            name text primary key, applied_at text not null
        )''')
        if db.execute("select 1 from workspace_schema_migrations where name='transformation_drafts_v1'").fetchone():
            return
        db.execute('''create table transformation_drafts (
            id text primary key,
            source_id text references documents(id) on delete set null,
            source_name text,
            job_id text unique references jobs(id) on delete set null,
            name text not null check(length(name) between 1 and 120),
            target text not null check(target in ('invoice','receipt','contract','statement','report')),
            schema_version integer not null default 1 check(schema_version >= 1),
            draft_json text not null check(json_valid(draft_json)),
            original_json text check(original_json is null or json_valid(original_json)),
            base_status text not null check(base_status in ('draft','incomplete','ready')),
            revision integer not null default 1 check(revision >= 1),
            last_mutation_id text,
            created_at text not null,
            modified_at text not null,
            exported_revision integer,
            exported_at text
        )''')
        db.execute('create index drafts_created_idx on transformation_drafts(created_at desc, id desc)')
        db.execute('create index drafts_modified_idx on transformation_drafts(modified_at desc, id desc)')
        db.execute('create index drafts_target_idx on transformation_drafts(target, modified_at desc, id desc)')
        db.execute('create index drafts_source_idx on transformation_drafts(source_id)')
        records = db.execute('''select jobs.id, jobs.document_id, jobs.created, jobs.result, documents.name
            from jobs join documents on documents.id=jobs.document_id
            where jobs.status='completed' and jobs.result is not null and json_valid(jobs.result)
              and json_type(jobs.result, '$.draft')='object' ''')
        for row in records:
            try:
                value = Draft.model_validate(json.loads(row['result'])['draft'])
                canonical = calculate(value)
            except (KeyError, ValidationError, VertixError):
                # Earlier job payloads remain readable through the original job API.
                continue
            self.insert(db, canonical, row['document_id'], row['name'], original=value,
                        job_id=row['id'], created=row['created'])
        db.execute("insert into workspace_schema_migrations values ('transformation_drafts_v1', ?)", (stamp(),))

    def insert(self, db, draft, source_id, source_name, *, original=None, job_id=None, created=None, name=None):
        identifier = str(uuid4())
        created = created or stamp()
        db.execute('''insert into transformation_drafts (
            id,source_id,source_name,job_id,name,target,draft_json,original_json,base_status,created_at,modified_at
        ) values (?,?,?,?,?,?,?,?,?,?,?)''', (
            identifier, source_id, source_name, job_id, name or suggested_name(draft, source_name),
            draft.target, draft.model_dump_json(), original.model_dump_json() if original else None,
            draft_status(draft), created, created,
        ))
        return identifier

    @staticmethod
    def row(db, identifier):
        row = db.execute('select * from transformation_drafts where id=?', (str(identifier),)).fetchone()
        if row is None:
            raise VertixError('This transformation document was not found.', 404)
        return row

    @staticmethod
    def summary(row):
        return DraftSummary(
            id=row['id'], source_id=row['source_id'], source_name=row['source_name'],
            name=row['name'], target=row['target'], revision=row['revision'], schema_version=row['schema_version'],
            created_at=row['created_at'], modified_at=row['modified_at'], exported_at=row['exported_at'],
            incomplete=row['base_status'] == 'incomplete' or row['target'] == 'contract',
            status='exported' if row['exported_revision'] == row['revision'] else row['base_status'],
        )

    def full(self, row):
        return SavedDraft(**self.summary(row).model_dump(), draft=Draft.model_validate_json(row['draft_json']),
                          original=Draft.model_validate_json(row['original_json']) if row['original_json'] else None)

    @staticmethod
    def verify_revision(row, revision):
        if row['revision'] != revision:
            raise VertixError('This document changed in another view. Open the latest saved version and try again.', 409)

    def new(self, request: NewDraft):
        draft = calculate(blank(request.target))
        source_id = str(request.source_id) if request.source_id else None
        with self.connect() as db:
            db.execute('begin immediate')
            source = db.execute('select name from documents where id=?', (source_id,)).fetchone() if source_id else None
            if source_id and source is None:
                raise VertixError('The source document is no longer available.', 404)
            identifier = self.insert(db, draft, source_id, source['name'] if source else None)
            return self.full(self.row(db, identifier))

    def get(self, identifier):
        with self.connect() as db:
            return self.full(self.row(db, identifier))

    def list(self, query, target, sort: Sort, limit, offset):
        order = {'created':'created_at', 'modified':'modified_at'}[sort]
        with self.connect() as db:
            self.prepare_search(db)
            rows = db.execute(f'''select id, source_id, source_name, name, target, base_status, revision,
                schema_version, created_at, modified_at, exported_at, exported_revision
                from transformation_drafts
                where (cast(? as text) is null or target=?) and {self.search}
                order by {order} desc, id desc limit ? offset ?''',
                (target, target, query.strip().casefold(), limit + 1, offset)).fetchall()
            return DraftPage(items=[self.summary(row) for row in rows[:limit]],
                             next_offset=offset + limit if len(rows) > limit else None)

    def save(self, identifier, request: SaveDraft):
        canonical = calculate(request.draft)
        token = str(request.mutation_id)
        with self.connect() as db:
            db.execute('begin immediate')
            row = self.row(db, identifier)
            if row['last_mutation_id'] == token and row['revision'] == request.revision + 1:
                return self.full(row)
            self.verify_revision(row, request.revision)
            if row['target'] != canonical.target:
                raise VertixError('Choose a new document to change the output type.', 422)
            name = suggested_name(canonical, None) if row['name'] == 'Untitled ' + canonical.target else row['name']
            db.execute('''update transformation_drafts set draft_json=?, base_status=?, last_mutation_id=?,
                name=?, revision=revision+1, modified_at=? where id=?''',
                (canonical.model_dump_json(), draft_status(canonical), token, name, stamp(), str(identifier)))
            return self.full(self.row(db, identifier))

    def rename(self, identifier, request: RenameDraft):
        name = ' '.join(request.name.split())
        with self.connect() as db:
            db.execute('begin immediate')
            row = self.row(db, identifier)
            self.verify_revision(row, request.revision)
            if name != row['name']:
                db.execute('''update transformation_drafts
                    set name=?, revision=revision+1, modified_at=?, last_mutation_id=null where id=?''',
                    (name, stamp(), str(identifier)))
            return self.summary(self.row(db, identifier))

    def duplicate(self, identifier, request: ExpectedRevision):
        with self.connect() as db:
            db.execute('begin immediate')
            row = self.row(db, identifier)
            self.verify_revision(row, request.revision)
            full = self.full(row)
            new_id = self.insert(db, full.draft, row['source_id'], row['source_name'],
                                 original=full.original, name=row['name'][:113] + ' (copy)')
            return self.summary(self.row(db, new_id))

    def remove(self, identifier, revision):
        with self.connect() as db:
            db.execute('begin immediate')
            self.verify_revision(self.row(db, identifier), revision)
            db.execute('delete from transformation_drafts where id=?', (str(identifier),))

    def exported(self, identifier, revision):
        with self.connect() as db:
            db.execute('begin immediate')
            self.verify_revision(self.row(db, identifier), revision)
            db.execute('update transformation_drafts set exported_revision=?, exported_at=? where id=?',
                       (revision, stamp(), str(identifier)))
            return self.summary(self.row(db, identifier))
