create role vertix_hosted_runtime login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema vertix_hosted;
revoke all on schema vertix_hosted from public, anon, authenticated, service_role;
grant usage on schema vertix_hosted to vertix_hosted_runtime;

create function vertix_hosted.current_owner() returns uuid
language sql stable set search_path = pg_catalog
as $$ select nullif(current_setting('vertix.owner', true), '')::uuid $$;

create function vertix_hosted.json_extract(payload text, path text) returns text
language sql immutable set search_path = pg_catalog
as $$ select payload::jsonb #>> string_to_array(substr(path, 3), '.') $$;

revoke execute on all functions in schema vertix_hosted from public, anon, authenticated, service_role;
grant execute on all functions in schema vertix_hosted to vertix_hosted_runtime;

create table vertix_hosted.documents (
    owner_id uuid not null default vertix_hosted.current_owner(),
    id text not null,
    digest text not null,
    name text not null,
    mime text not null check (mime in ('application/pdf','image/png','image/jpeg','text/plain')),
    bytes integer not null check (bytes between 1 and 3145728),
    added text not null,
    report text,
    storage_state text not null default 'pending' check (storage_state in ('pending','available','deleting')),
    primary key (owner_id, id),
    unique (owner_id, digest)
);

create table vertix_hosted.jobs (
    owner_id uuid not null default vertix_hosted.current_owner(),
    id text not null,
    document_id text not null,
    created text not null,
    status text not null check (status in ('queued','running','completed','failed','cancelled')),
    request text not null,
    event text not null,
    error text,
    result text,
    consent_version text not null check (consent_version = 'non-sensitive-v1'),
    claim_token text,
    primary key (owner_id, id),
    foreign key (owner_id, document_id) references vertix_hosted.documents(owner_id, id) on delete cascade
);

create table vertix_hosted.reviews (
    owner_id uuid not null default vertix_hosted.current_owner(),
    id text not null,
    document_id text not null,
    created text not null,
    payload text not null,
    primary key (owner_id, id),
    foreign key (owner_id, document_id) references vertix_hosted.documents(owner_id, id) on delete cascade
);

create table vertix_hosted.transformation_drafts (
    owner_id uuid not null default vertix_hosted.current_owner(),
    id text not null,
    source_id text,
    source_name text,
    job_id text,
    name text not null check(length(name) between 1 and 120),
    target text not null check(target in ('invoice','receipt','contract','statement','report')),
    schema_version integer not null default 1 check(schema_version >= 1),
    draft_json text not null,
    original_json text,
    base_status text not null check(base_status in ('draft','incomplete','ready')),
    revision integer not null default 1 check(revision >= 1),
    last_mutation_id text,
    created_at text not null,
    modified_at text not null,
    exported_revision integer,
    exported_at text,
    primary key (owner_id, id),
    unique (owner_id, job_id),
    foreign key (owner_id, source_id) references vertix_hosted.documents(owner_id, id) on delete set null (source_id),
    foreign key (owner_id, job_id) references vertix_hosted.jobs(owner_id, id) on delete set null (job_id)
);

create table vertix_hosted.account_usage (
    owner_id uuid not null default vertix_hosted.current_owner(),
    day date not null,
    category text not null check (category in ('upload','job')),
    count integer not null check (count > 0),
    primary key (owner_id, day, category)
);

create table vertix_hosted.inference_usage (
    bucket text not null check (bucket in ('minute','day')),
    starts_at timestamptz not null,
    requests integer not null check (requests > 0),
    tokens integer not null check (tokens > 0),
    primary key (bucket, starts_at)
);

create index hosted_documents_recent on vertix_hosted.documents(owner_id, added desc, id desc);
create index hosted_job_dispatch on vertix_hosted.jobs(status, created) where status in ('queued','running');
create index hosted_document_jobs on vertix_hosted.jobs(owner_id, document_id, created desc);
create unique index hosted_active_job on vertix_hosted.jobs(owner_id, document_id) where status in ('queued','running');
create index hosted_reviews_document on vertix_hosted.reviews(owner_id, document_id, created);
create index hosted_drafts_modified on vertix_hosted.transformation_drafts(owner_id, modified_at desc, id desc);
create index hosted_drafts_created on vertix_hosted.transformation_drafts(owner_id, created_at desc, id desc);
create index hosted_drafts_source on vertix_hosted.transformation_drafts(owner_id, source_id);

do $$
declare entry text;
begin
    foreach entry in array array['documents','jobs','reviews','transformation_drafts','account_usage'] loop
        execute format('alter table vertix_hosted.%I enable row level security', entry);
        execute format('alter table vertix_hosted.%I force row level security', entry);
        execute format('create policy owner_access on vertix_hosted.%I to vertix_hosted_runtime
            using (owner_id = (select vertix_hosted.current_owner()))
            with check (owner_id = (select vertix_hosted.current_owner()))', entry);
    end loop;
end $$;

-- Only the backend's worker connection sets this transaction-local flag.
create policy scheduler_job_read on vertix_hosted.jobs for select to vertix_hosted_runtime
    using (current_setting('vertix.scheduler', true) = 'on');

alter table vertix_hosted.inference_usage enable row level security;
alter table vertix_hosted.inference_usage force row level security;
create policy inference_meter on vertix_hosted.inference_usage to vertix_hosted_runtime
    using (current_setting('vertix.meter', true) = 'on')
    with check (current_setting('vertix.meter', true) = 'on');

revoke all on all tables in schema vertix_hosted from public, anon, authenticated, service_role;

-- The runtime fills ownership via transaction context and column defaults.
-- Foreign keys perform document cleanup without direct deletes on jobs or reviews.
grant select on all tables in schema vertix_hosted to vertix_hosted_runtime;
grant insert (id, digest, name, mime, bytes, added), update (report, storage_state), delete
    on vertix_hosted.documents to vertix_hosted_runtime;
grant insert (id, document_id, created, status, request, event, consent_version),
      update (status, event, error, result, claim_token)
    on vertix_hosted.jobs to vertix_hosted_runtime;
grant insert (id, document_id, created, payload)
    on vertix_hosted.reviews to vertix_hosted_runtime;
grant insert (id, source_id, source_name, job_id, name, target, draft_json, original_json, base_status, created_at, modified_at),
      update (name, draft_json, base_status, revision, last_mutation_id, modified_at, exported_at, exported_revision), delete
    on vertix_hosted.transformation_drafts to vertix_hosted_runtime;
grant insert (day, category, count), update (count)
    on vertix_hosted.account_usage to vertix_hosted_runtime;
grant insert (bucket, starts_at, requests, tokens), update (requests, tokens), delete
    on vertix_hosted.inference_usage to vertix_hosted_runtime;

-- This bucket does not grant browser roles access. FastAPI verifies the account,
-- checks the owner-scoped row, and uses a private server credential to handle the bytes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vertix-online-sources', 'vertix-online-sources', false, 3145728,
        array['application/pdf','image/png','image/jpeg','text/plain']);

-- Ordinary Storage roles cannot gain access through another permissive policy.
-- The server-only Supabase Storage secret uses the service role, which bypasses RLS.
create policy vertix_online_sources_backend_only on storage.objects as restrictive
    for all to public
    using (bucket_id is distinct from 'vertix-online-sources')
    with check (bucket_id is distinct from 'vertix-online-sources');
