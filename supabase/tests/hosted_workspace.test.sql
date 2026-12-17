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

select '1..6' as tap;

select pg_temp.check_true((
  select count(*) = 6 and bool_and(relrowsecurity and relforcerowsecurity)
  from pg_class join pg_namespace on pg_namespace.oid = pg_class.relnamespace
  where nspname = 'vertix_hosted' and relkind = 'r'
), 'all six hosted tables have forced RLS');
select pg_temp.check_true((
  select rolcanlogin and not (rolsuper or rolinherit or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls)
  from pg_roles where rolname = 'vertix_hosted_runtime'
), 'non-administrative runtime login');
select pg_temp.check_true(not exists (
  select 1 from unnest(array['anon','authenticated','service_role']) as roles(role_name)
  where has_schema_privilege(role_name, 'vertix_hosted', 'usage')
     or has_table_privilege(role_name, 'vertix_hosted.documents', 'select')
     or has_function_privilege(role_name, 'vertix_hosted.current_owner()', 'execute')
), 'Data API roles have no access to hosted schema, tables, or functions');
select pg_temp.check_true(not has_column_privilege('vertix_hosted_runtime', 'vertix_hosted.documents', 'owner_id', 'insert')
  and not has_column_privilege('vertix_hosted_runtime', 'vertix_hosted.documents', 'owner_id', 'update')
  and not has_column_privilege('vertix_hosted_runtime', 'vertix_hosted.transformation_drafts', 'source_id', 'update')
  and not has_table_privilege('vertix_hosted_runtime', 'vertix_hosted.reviews', 'update')
  and not has_table_privilege('vertix_hosted_runtime', 'vertix_hosted.jobs', 'delete'),
  'owner, relationship, and immutable review columns cannot be rewritten');
select 'ok 1 - forced RLS and least-privilege grants' as tap;

set local role vertix_hosted_runtime;
set local vertix.owner = '00000000-0000-4000-8000-000000000001';
insert into vertix_hosted.documents (id,digest,name,mime,bytes,added)
values ('document-a','digest-a','Source A','text/plain',10,'2026-12-17T00:00:00Z');
update vertix_hosted.documents set report='{"fields":{}}',storage_state='available' where id='document-a';
insert into vertix_hosted.jobs (id,document_id,created,status,request,event,consent_version)
values ('job-a','document-a','2026-12-17T00:00:00Z','queued','{}','{}','non-sensitive-v1');
insert into vertix_hosted.transformation_drafts
  (id,source_id,job_id,name,target,draft_json,base_status,created_at,modified_at)
values ('draft-a','document-a','job-a','Draft A','report','{}','draft','2026-12-17T00:00:00Z','2026-12-17T00:00:00Z');
insert into vertix_hosted.reviews (id,document_id,created,payload)
values ('review-a','document-a','2026-12-17T00:00:00Z','{}');
insert into vertix_hosted.account_usage (day,category,count) values ('2026-12-17','job',1)
on conflict (owner_id,day,category) do update set count=vertix_hosted.account_usage.count+1;

set local vertix.owner = '00000000-0000-4000-8000-000000000002';
select pg_temp.check_true((select count(*)=0 from vertix_hosted.documents)
  and (select count(*)=0 from vertix_hosted.jobs)
  and (select count(*)=0 from vertix_hosted.transformation_drafts)
  and (select count(*)=0 from vertix_hosted.reviews)
  and (select count(*)=0 from vertix_hosted.account_usage), 'second owner cannot read the first owner rows');
with changed as (update vertix_hosted.transformation_drafts set name='Changed' where id='draft-a' returning 1)
select pg_temp.check_true((select count(*)=0 from changed), 'second owner cannot edit the first owner draft');
with removed as (delete from vertix_hosted.documents where id='document-a' returning 1)
select pg_temp.check_true((select count(*)=0 from removed), 'second owner cannot delete the first owner source');
insert into vertix_hosted.documents (id,digest,name,mime,bytes,added)
values ('document-b','digest-a','Source B','text/plain',10,'2026-12-17T00:00:00Z');

set local vertix.owner = '00000000-0000-4000-8000-000000000001';
select pg_temp.check_true((select array_agg(id) = array['document-a'] from vertix_hosted.documents),
  'the first owner only sees their own source and duplicate hashes are independent');
set local vertix.owner = '';
select pg_temp.check_true((select count(*)=0 from vertix_hosted.documents), 'unbound runtime reads no source rows');
select 'ok 2 - accounts are isolated and ownership is required' as tap;

set local vertix.owner = '00000000-0000-4000-8000-000000000002';
select pg_temp.expect_error($sql$
  insert into vertix_hosted.jobs (id,document_id,created,status,request,event,consent_version)
  values ('foreign-job','document-a','2026-12-17T00:00:00Z','queued','{}','{}','non-sensitive-v1')
$sql$, '23503');
select pg_temp.expect_error($sql$
  insert into vertix_hosted.transformation_drafts
    (id,source_id,name,target,draft_json,base_status,created_at,modified_at)
  values ('foreign-draft','document-a','Foreign draft','report','{}','draft','2026-12-17T00:00:00Z','2026-12-17T00:00:00Z')
$sql$, '23503');
select 'ok 3 - foreign keys prevent cross-account links' as tap;

set local vertix.scheduler = 'on';
select pg_temp.check_true((select array_agg(id) = array['job-a'] from vertix_hosted.jobs),
  'trusted scheduler can find queued jobs across accounts');
select pg_temp.check_true((select array_agg(id) = array['document-b'] from vertix_hosted.documents),
  'scheduler context does not expose cross-account documents');
with changed as (update vertix_hosted.jobs set status='running' where id='job-a' returning 1)
select pg_temp.check_true((select count(*)=0 from changed), 'scheduler context does not change cross-account write authority');
set local vertix.scheduler = 'off';
set local vertix.meter = 'on';
insert into vertix_hosted.inference_usage (bucket,starts_at,requests,tokens)
values ('day','2026-12-17T00:00:00Z',1,100)
on conflict (bucket,starts_at) do update set requests=vertix_hosted.inference_usage.requests+1,
  tokens=vertix_hosted.inference_usage.tokens+excluded.tokens;
set local vertix.meter = 'off';
select pg_temp.check_true((select count(*)=0 from vertix_hosted.inference_usage), 'budget rows require meter context');
select 'ok 4 - scheduler and budget scopes are explicit' as tap;

set local vertix.owner = '00000000-0000-4000-8000-000000000001';
delete from vertix_hosted.documents where id='document-a';
select pg_temp.check_true((select source_id is null and job_id is null from vertix_hosted.transformation_drafts where id='draft-a')
  and (select count(*)=0 from vertix_hosted.jobs)
  and (select count(*)=0 from vertix_hosted.reviews), 'source deletion cascades work records and unlinks the saved draft');
select 'ok 5 - source cleanup retains the editable draft' as tap;
reset role;

select pg_temp.check_true((select not public and file_size_limit=3145728
  and allowed_mime_types=array['application/pdf','image/png','image/jpeg','text/plain']
  from storage.buckets where id='vertix-online-sources'), 'online bucket is private, capped, and MIME-scoped');

-- Disposable policy verifies that the restriction still applies if another feature
-- grants broader browser access later. The legacy bucket is outside this guard.
create policy hosted_fixture_permissive on storage.objects for all to authenticated
using (true) with check (true);

set local role service_role;
insert into storage.objects (bucket_id,name,owner_id) values
  ('vertix-online-sources','online/source','00000000-0000-4000-8000-000000000001'),
  ('vertix-documents','legacy/source','00000000-0000-4000-8000-000000000001');
select pg_temp.check_true((select count(*)=1 from storage.objects where bucket_id='vertix-online-sources'),
  'server Storage role can read the private object');
reset role;

set local role authenticated;
select pg_temp.check_true((select count(*)=0 from storage.objects where bucket_id='vertix-online-sources'),
  'online object stays hidden under a permissive browser policy');
select pg_temp.check_true((select count(*)=1 from storage.objects where bucket_id='vertix-documents'),
  'online restriction does not block the legacy bucket');
select pg_temp.expect_error($sql$
  insert into storage.objects (bucket_id,name) values ('vertix-online-sources','unaccepted/source')
$sql$, '42501');
select 'ok 6 - online Storage is private and only the server has access' as tap;

rollback;
