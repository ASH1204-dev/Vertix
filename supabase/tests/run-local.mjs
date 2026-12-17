import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const dependencyDir = process.argv[2]
if (!dependencyDir) {
  throw new Error('Pass the temporary directory containing @electric-sql/pglite. See SUPABASE_SETUP.md.')
}

const { PGlite } = createRequire(resolve(dependencyDir, 'package.json'))('@electric-sql/pglite')
const db = new PGlite()

try {
  // Minimal Supabase catalog and role model. No network, Auth service, or file bytes.
  await db.exec(`
    set vertix.sql_test_harness = 'on';
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create table auth.users (id uuid primary key, email text);

    create function auth.jwt() returns jsonb language sql stable
    as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable
    as $$ select (auth.jwt() ->> 'sub')::uuid $$;

    grant usage on schema auth, storage to anon, authenticated, service_role;
    create table storage.buckets (
      id text primary key, name text not null unique, public boolean default false,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
      name text, owner_id text, metadata jsonb, user_metadata jsonb, unique (bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

    create function public.rls_auto_enable() returns event_trigger language plpgsql security definer
    as $$ begin end; $$;
    create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE')
    execute function public.rls_auto_enable();
    grant execute on function public.rls_auto_enable() to anon, authenticated;
  `)

  const migrations = new URL('../migrations/', import.meta.url)
  const files = (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()
  for (const file of files) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'))
    console.log(`Applied locally: ${file}`)
  }

  for (const fixture of ['cloud_workspace.test.sql', 'hosted_workspace.test.sql']) {
    const test = await readFile(new URL(fixture, import.meta.url), 'utf8')
    const results = await db.exec(test)
    const tap = results.flatMap(({ rows }) => rows.map((row) => row.tap).filter(Boolean))
    const plannedCount = Number(tap[0].split('..')[1])
    assert.equal(tap.length, plannedCount + 1)
    for (const [index, result] of tap.slice(1).entries()) {
      assert.ok(result.startsWith(`ok ${index + 1} - `), result)
    }
    console.log(fixture)
    for (const line of tap) console.log(line)
  }

  const { rows: [catalog] } = await db.query(`
    select count(*)::integer as tables, count(*) filter (where rowsecurity)::integer as rls_enabled,
      (select evtenabled = 'O' from pg_event_trigger where evtname = 'ensure_rls') as trigger_enabled
    from pg_tables where schemaname = 'public'
  `)
  assert.deepEqual(catalog, { tables: 8, rls_enabled: 8, trigger_enabled: true })
  const { rows: [{ version }] } = await db.query("select current_setting('server_version') as version")
  console.log(`PostgreSQL ${version}: all eight application tables use RLS and the platform trigger is enabled.`)
} finally {
  await db.close()
}
