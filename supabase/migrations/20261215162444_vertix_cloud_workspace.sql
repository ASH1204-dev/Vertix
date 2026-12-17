create schema vertix_internal;
revoke all on schema vertix_internal from public, anon, authenticated, service_role;

create table public.profiles (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.application_preferences (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  motion text not null default 'system' check (motion in ('system', 'subtle', 'reduced')),
  density text not null default 'comfortable' check (density in ('comfortable', 'compact')),
  model text not null default 'llama3.2' check (char_length(btrim(model)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf', 'image/png', 'image/jpeg')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  storage_path text generated always as (owner_id::text || '/' || id::text || '/source') stored unique,
  storage_state text not null default 'pending_upload' check (storage_state in ('pending_upload', 'available', 'deleting')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);

create index documents_owner_history_idx on public.documents (owner_id, created_at desc, id desc);

create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  document_id uuid not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  stage text check (stage in ('ingest', 'parse', 'ocr', 'extract', 'validate', 'store')),
  progress smallint not null default 0 check (progress between 0 and 100),
  message text check (char_length(message) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, document_id) references public.documents (owner_id, id) on delete cascade,
  unique (owner_id, document_id, id),
  check (status <> 'completed' or progress = 100)
);

create table public.extraction_results (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  document_id uuid not null,
  job_id uuid not null,
  schema_version integer not null default 1 check (schema_version > 0),
  model text check (char_length(model) <= 100),
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (owner_id, document_id, job_id) references public.processing_jobs (owner_id, document_id, id) on delete cascade,
  unique (owner_id, document_id, job_id),
  unique (owner_id, document_id, id)
);

create table public.validation_issues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  document_id uuid not null,
  extraction_result_id uuid not null,
  field_name text check (char_length(field_name) <= 100),
  severity text not null default 'error' check (severity in ('warning', 'error')),
  message text not null check (char_length(btrim(message)) between 1 and 1000),
  created_at timestamptz not null default now(),
  foreign key (owner_id, document_id, extraction_result_id) references public.extraction_results (owner_id, document_id, id) on delete cascade
);

create index validation_issues_result_idx on public.validation_issues (owner_id, document_id, extraction_result_id);

create table public.review_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  document_id uuid not null,
  extraction_result_id uuid,
  decision text not null check (decision in ('accepted', 'rejected')),
  notes text not null default '' check (char_length(notes) <= 4000),
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (owner_id, document_id) references public.documents (owner_id, id) on delete cascade,
  foreign key (owner_id, document_id, extraction_result_id) references public.extraction_results (owner_id, document_id, id) on delete set null (extraction_result_id)
);

create index review_history_document_idx on public.review_history (owner_id, document_id, created_at desc, id desc);
create index review_history_result_idx on public.review_history (owner_id, document_id, extraction_result_id) where extraction_result_id is not null;

create table public.evaluation_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dataset_label text not null check (char_length(btrim(dataset_label)) between 1 and 200),
  model text check (char_length(model) <= 100),
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  sample_count integer check (sample_count >= 0),
  metrics jsonb check (metrics is null or jsonb_typeof(metrics) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'completed' or (sample_count is not null and metrics is not null))
);

create index evaluation_runs_owner_history_idx on public.evaluation_runs (owner_id, created_at desc, id desc);

-- Explicit grants accommodate projects with or without Supabase's default table grants.
revoke all on public.profiles, public.application_preferences, public.documents,
  public.processing_jobs, public.extraction_results, public.validation_issues,
  public.review_history, public.evaluation_runs from public, anon, authenticated, service_role;

grant select on public.profiles, public.application_preferences, public.documents,
  public.processing_jobs, public.extraction_results, public.validation_issues,
  public.review_history, public.evaluation_runs to authenticated;

grant insert (display_name), update (display_name) on public.profiles to authenticated;
grant insert (motion, density, model), update (motion, density, model) on public.application_preferences to authenticated;
grant insert (id, name, mime_type, size_bytes), update (name, storage_state), delete on public.documents to authenticated;
grant insert (id, document_id, extraction_result_id, decision, notes, fields) on public.review_history to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'application_preferences', 'documents', 'processing_jobs',
    'extraction_results', 'validation_issues', 'review_history', 'evaluation_runs'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format($policy$
      create policy vertix_owner_access on public.%I
      for all to authenticated
      using (owner_id = (select auth.uid()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
      with check (owner_id = (select auth.uid()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
    $policy$, table_name);
  end loop;
end;
$$;

create policy vertix_review_available_document on public.review_history
as restrictive for insert to authenticated
with check (exists (
  select 1 from public.documents as document
  where document.owner_id = review_history.owner_id
    and document.id = review_history.document_id
    and document.storage_state = 'available'
));

create function vertix_internal.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function vertix_internal.touch_updated_at() from public, anon, authenticated, service_role;

do $$
declare
  table_name text;
begin
  foreach table_name in array array['profiles', 'application_preferences', 'documents', 'processing_jobs', 'evaluation_runs'] loop
    execute format('create trigger vertix_touch_updated_at before update on public.%I for each row execute function vertix_internal.touch_updated_at()', table_name);
  end loop;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vertix-documents', 'vertix-documents', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg']);

create policy vertix_insert_reserved_object on storage.objects
for insert to authenticated
with check (
  bucket_id = 'vertix-documents'
  and owner_id = (select auth.uid())::text
  and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  and exists (
    select 1 from public.documents as document
    where document.owner_id = (select auth.uid())
      and document.storage_path = objects.name
      and document.storage_state = 'pending_upload'
    for share of document
  )
);

create policy vertix_read_owned_object on storage.objects
for select to authenticated
using (
  bucket_id = 'vertix-documents'
  and owner_id = (select auth.uid())::text
  and split_part(name, '/', 1) = (select auth.uid())::text
  and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
);

create policy vertix_delete_owned_object on storage.objects
for delete to authenticated
using (
  bucket_id = 'vertix-documents'
  and owner_id = (select auth.uid())::text
  and split_part(name, '/', 1) = (select auth.uid())::text
  and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  and not exists (
    select 1 from public.documents as document
    where document.owner_id = (select auth.uid())
      and document.storage_path = objects.name
      and document.storage_state <> 'deleting'
  )
);

create function vertix_internal.guard_document_storage()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if (current_user = 'authenticated' and old.storage_state <> 'deleting') or exists (
      select 1 from storage.objects as object
      where object.bucket_id = 'vertix-documents' and object.name = old.storage_path
    ) then
      raise exception 'Remove the stored file before deleting its document record.' using errcode = '23514';
    end if;
    return old;
  end if;

  if new.storage_state = old.storage_state or new.storage_state = 'deleting' then
    return new;
  end if;

  if old.storage_state = 'pending_upload' and new.storage_state = 'available' and exists (
    select 1 from storage.objects as object
    where object.bucket_id = 'vertix-documents'
      and object.name = old.storage_path
      and object.owner_id = old.owner_id::text
      and object.metadata ->> 'mimetype' = old.mime_type
      and object.metadata ->> 'size' = old.size_bytes::text
  ) then
    return new;
  end if;

  raise exception 'The document storage state cannot change without a matching stored file.' using errcode = '23514';
end;
$$;

revoke all on function vertix_internal.guard_document_storage() from public, anon, authenticated, service_role;

create trigger vertix_guard_document_storage
before update of storage_state or delete on public.documents
for each row execute function vertix_internal.guard_document_storage();
