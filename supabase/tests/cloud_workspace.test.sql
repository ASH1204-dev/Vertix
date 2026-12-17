begin;

do $$
begin
  if current_setting('vertix.sql_test_harness', true) is distinct from 'on' then
    raise exception 'Run this fixture against the disposable database in run-local.mjs.';
  end if;
end;
$$;

create function pg_temp.check_true(condition boolean, description text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception 'Failed check: %', description;
  end if;
end;
$$;

create function pg_temp.expect_error(statement text, expected_code text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected SQLSTATE % from %', expected_code, statement;
exception when others then
  if sqlstate <> expected_code then
    raise;
  end if;
end;
$$;

select '1..5' as tap;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'vertix-a@example.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'vertix-b@example.invalid');

select pg_temp.check_true((select not public and file_size_limit = 10485760
  and allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg']
  from storage.buckets where id = 'vertix-documents'), 'private bucket, size limit and MIME allowlist');

do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    perform pg_temp.check_true(not has_function_privilege('anon', 'public.rls_auto_enable()', 'execute'), 'anon event function privilege revoked');
    perform pg_temp.check_true(not has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute'), 'authenticated event function privilege revoked');
  end if;
end;
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';

insert into public.profiles (display_name) values ('Synthetic owner A');
insert into public.application_preferences (motion) values ('reduced');
update public.application_preferences set density = 'compact';
select pg_temp.check_true((select density = 'compact' from public.application_preferences), 'preferences persist');

select pg_temp.expect_error($sql$insert into public.documents (name, mime_type, size_bytes)
  values ('oversized.pdf', 'application/pdf', 10485761)$sql$, '23514');
select pg_temp.expect_error($sql$insert into public.documents (name, mime_type, size_bytes)
  values ('invalid.gif', 'image/gif', 5)$sql$, '23514');

insert into public.documents (id, name, mime_type, size_bytes)
values ('10000000-0000-4000-8000-000000000001', 'synthetic.pdf', 'application/pdf', 5);

select pg_temp.expect_error($sql$update public.documents set owner_id = '00000000-0000-4000-8000-000000000002'$sql$, '42501');
select pg_temp.expect_error($sql$update public.documents set storage_state = 'available'$sql$, '23514');
select pg_temp.expect_error($sql$delete from public.documents$sql$, '23514');
select pg_temp.expect_error($sql$insert into public.review_history (document_id, decision, fields)
  values ('10000000-0000-4000-8000-000000000001', 'accepted', '{}')$sql$, '42501');
select pg_temp.expect_error($sql$insert into public.processing_jobs (document_id) values ('10000000-0000-4000-8000-000000000001')$sql$, '42501');
select pg_temp.expect_error($sql$insert into storage.objects (bucket_id, name, owner_id)
  values ('vertix-documents', '00000000-0000-4000-8000-000000000001/unreserved/source', auth.uid()::text)$sql$, '42501');

-- Exercise Storage's SQL role and metadata shape without making HTTP requests or writing file bytes.
insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'vertix-documents', storage_path, auth.uid()::text, '{"mimetype":"application/pdf","size":4}'
from public.documents;
select pg_temp.expect_error($sql$update public.documents set storage_state = 'available'$sql$, '23514');
reset role;
update storage.objects set metadata = '{"mimetype":"application/pdf","size":5}' where bucket_id = 'vertix-documents';
set local role authenticated;
update public.documents set storage_state = 'available';
select pg_temp.check_true((select storage_state = 'available' from public.documents), 'matching object finalizes upload');
select pg_temp.check_true((select count(*) = 1 from storage.objects where bucket_id = 'vertix-documents'), 'owner can read their file');
select pg_temp.expect_error($sql$update public.documents set storage_state = 'pending_upload'$sql$, '23514');

insert into public.review_history (document_id, decision, fields, notes)
values ('10000000-0000-4000-8000-000000000001', 'accepted', '{"invoiceId":"SYNTHETIC-1"}', 'Test review');
select pg_temp.check_true((select fields ->> 'invoiceId' = 'SYNTHETIC-1' from public.review_history), 'review persists');
select pg_temp.expect_error($sql$update public.review_history set decision = 'rejected'$sql$, '42501');
select 'ok 1 - owner can reserve, finalize, preview and review; malformed writes are rejected' as tap;

reset role;
insert into public.processing_jobs (id, owner_id, document_id)
values ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001');
insert into public.extraction_results (id, owner_id, document_id, job_id, fields)
values ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '{}');
insert into public.validation_issues (owner_id, document_id, extraction_result_id, message)
values ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Synthetic validation issue');
insert into public.evaluation_runs (owner_id, dataset_label) values ('00000000-0000-4000-8000-000000000001', 'Synthetic evaluation');
select pg_temp.expect_error($sql$insert into public.processing_jobs (owner_id, document_id)
  values ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001')$sql$, '23503');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}';

do $$
declare
  relation text;
  visible_count integer;
begin
  foreach relation in array array['profiles', 'application_preferences', 'documents', 'processing_jobs',
    'extraction_results', 'validation_issues', 'review_history', 'evaluation_runs'] loop
    execute format('select count(*) from public.%I', relation) into visible_count;
    perform pg_temp.check_true(visible_count = 0, 'cross-account read denied on ' || relation);
  end loop;
end;
$$;

with changed as (update public.documents set name = 'Unwanted rename' returning 1)
select pg_temp.check_true((select count(*) = 0 from changed), 'cross-account document update denied');
with changed as (delete from public.documents returning 1)
select pg_temp.check_true((select count(*) = 0 from changed), 'cross-account document deletion denied');
with changed as (delete from storage.objects where bucket_id = 'vertix-documents' returning 1)
select pg_temp.check_true((select count(*) = 0 from changed), 'cross-account object removal denied');
select pg_temp.check_true((select count(*) = 0 from storage.objects where bucket_id = 'vertix-documents'), 'cross-account object read denied');
select pg_temp.expect_error($sql$insert into storage.objects (bucket_id, name, owner_id)
  values ('vertix-documents', '00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000001/source', auth.uid()::text)$sql$, '42501');
insert into public.documents (name, mime_type, size_bytes) values ('second-owner.png', 'image/png', 5);
select pg_temp.check_true((select name = 'second-owner.png' from public.documents), 'second account can use its own workspace');
select 'ok 2 - accounts cannot read, alter or link to another account’s records or objects' as tap;

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select pg_temp.expect_error($sql$select * from public.documents$sql$, '42501');
select pg_temp.check_true((select count(*) = 0 from storage.objects where bucket_id = 'vertix-documents'), 'anonymous object read denied');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true}';
select pg_temp.check_true((select count(*) = 0 from public.documents), 'Supabase anonymous sign-in claims denied');
select pg_temp.expect_error($sql$insert into public.documents (name, mime_type, size_bytes) values ('anonymous.pdf', 'application/pdf', 5)$sql$, '42501');
select pg_temp.check_true((select count(*) = 0 from storage.objects where bucket_id = 'vertix-documents'), 'anonymous sign-in cannot read objects');
select 'ok 3 - unauthenticated and anonymous sessions cannot use the private workspace' as tap;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}';
select pg_temp.check_true((select name = 'synthetic.pdf' from public.documents), 'first account cannot see the second account’s document');
with changed as (delete from storage.objects where bucket_id = 'vertix-documents' returning 1)
select pg_temp.check_true((select count(*) = 0 from changed), 'available objects require a deletion state before removal');

update public.documents set storage_state = 'deleting';
select pg_temp.expect_error($sql$delete from public.documents$sql$, '23514');
delete from storage.objects where bucket_id = 'vertix-documents';
delete from public.documents;
select pg_temp.check_true((select count(*) = 0 from public.review_history), 'reviews cascade after document removal');
select pg_temp.check_true((select count(*) = 0 from public.processing_jobs), 'jobs cascade after document removal');
select pg_temp.check_true((select count(*) = 0 from public.extraction_results), 'extractions cascade after document removal');
select pg_temp.check_true((select count(*) = 0 from public.validation_issues), 'validation cascades after document removal');
select 'ok 4 - metadata deletion requires the object row to be removed and cascades related records' as tap;

insert into public.documents (id, name, mime_type, size_bytes)
values ('10000000-0000-4000-8000-000000000002', 'interrupted.png', 'image/png', 5);
update public.documents set storage_state = 'deleting' where id = '10000000-0000-4000-8000-000000000002';
select pg_temp.expect_error($sql$insert into storage.objects (bucket_id, name, owner_id)
  values ('vertix-documents', '00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/source', auth.uid()::text)$sql$, '42501');
delete from public.documents where id = '10000000-0000-4000-8000-000000000002';
select pg_temp.check_true((select count(*) = 0 from public.documents), 'cancelled reservations are removable');

-- A fixture models an object left behind after the document record was removed.
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata) values (
  'vertix-documents', '00000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/source',
  '00000000-0000-4000-8000-000000000001', '{"mimetype":"image/png","size":5}'
);
set local role authenticated;
with removed as (delete from storage.objects where bucket_id = 'vertix-documents' returning 1)
select pg_temp.check_true((select count(*) = 1 from removed), 'owner can reclaim an orphaned object');
select 'ok 5 - interrupted uploads and orphaned objects can be cleaned up' as tap;

rollback;
