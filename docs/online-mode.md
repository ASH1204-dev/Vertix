# Vertix Online Mode

Online Mode uses the Vercel frontend, a Render FastAPI process, Supabase Auth and private persistence, and Groq inference. Local Mode still uses Ollama and SQLite. The two modes are independent installations. Hosted drafts synchronize through a shared account workspace with revision checks. Local drafts and source files stay on the local machine unless the user explicitly uses the existing optional local cloud-copy flow.

Online Mode has two gates. A confirmed Supabase account is required to access the workspace. Processing also requires a backend activation flag and explicit consent for each new AI job. The flag defaults to off. Start with synthetic or otherwise non-sensitive sources only. The worker rejects several common sensitive identifiers after parsing. That filter cannot classify every sensitive document. [Groq data controls](https://console.groq.com/docs/your-data)

Keep the hosted environment variables on Render and Vercel. The [online backend example](../backend/.env.online.example) is a list of settings for your hosted server. Local startup still reads the ordinary [local environment example](../backend/.env.example).

## Architecture

```mermaid
flowchart LR
    Web["React on Vercel"] -->|"Email sign-in"| Auth["Supabase Auth"]
    Web -->|"HTTPS with user's bearer token"| API["FastAPI on Render"]
    API -->|"Verify token and confirmed account"| Auth
    API -->|"Owner-scoped transactions"| DB[("Supabase Postgres")]
    API -->|"Owner-verified private files"| Storage[("Supabase Storage")]
    API --> Worker["Bounded parser and processing worker"]
    Worker -->|"Consented source text and schema"| Groq["Groq GPT-OSS 20B"]
    Worker -->|"Validated results and draft revisions"| DB
```

The API determines the owner from the verified Supabase user. PostgreSQL enforces that owner on source records, jobs, reviews and drafts. The private schema is reserved for a dedicated runtime database role. The browser has no direct access to the online Storage bucket. Its upload and download requests go through FastAPI, which validates ownership before using the server-side Storage key on the reserved path.

PostgreSQL stores the job queue, usage counters, the latest saved draft and its revision metadata. A single worker takes the database leadership lock. A new worker marks interrupted jobs as failed so the user can retry. Draft saves use the expected revision and a mutation ID. Stale edits return a conflict and the editor lets the user reopen the latest revision or explicitly replace it. A duplicate source upload within one account reuses its reservation. A repeated active or completed job for the same inputs can reuse the existing result.

PDF parsing, OCR, and rendering run on Render. Only source text and the file-derived extraction request reach Groq. Original binaries stay in Supabase Storage. The server uses temporary files only to parse a source and discards those files after processing. No permanent record depends on Render disk.

## Supabase preparation

The configured project is [Vertix](https://supabase.com/dashboard/project/vmxtqxswnjcfdvgcggje), reference `vmxtqxswnjcfdvgcggje`, in Tokyo. The backend and frontend local configurations point to this project. The hosted database reported PostgreSQL 17.12.

| Migration | Hosted state |
| --- | --- |
| `20261215162444_vertix_cloud_workspace.sql` | Applied. The recorded SQL matches the local file after newline normalization. |
| `20261215162555_restrict_auto_rls_function_execute.sql` | Applied. The recorded SQL matches the local file after newline normalization. |
| [`20261216193356_hosted_workspace.sql`](../supabase/migrations/20261216193356_hosted_workspace.sql) | Applied once. Supabase assigned this version to the approved file originally named `20261216183608_hosted_workspace.sql`. |

All three local files matched the SHA-256 hashes of the SQL in the hosted ledger. The new migration's digest is `24db37d73c798dd3da388bb20f0c40ced098d6d55b1effbb4bdc1e8f1161af17`. The original eight application tables still have RLS enabled. The private `vertix-documents` bucket and its three policies remain in place.

### Hosted verification

- All six `vertix_hosted` tables have forced RLS. All four foreign keys include the owner and are validated. All 16 indexes are valid and ready. Five tables enforce the transaction owner on reads and writes. The scheduler can read jobs across accounts. The inference budget uses a separate transaction flag.
- The runtime has column-specific writes, no ownership writes, no role memberships, no DDL privileges on the workspace and no RLS bypass. Only the trusted backend should hold this login because it sets the owner and worker flags. The API roles cannot use the schema, execute either helper or access its tables. A live Data API request selecting the private schema returned HTTP 406 with `PGRST106`.
- The private `vertix-online-sources` bucket accepts PDF, PNG, JPEG and plain text up to 3 MiB. Its restrictive policy covers reads and writes. Read-only query plans for both `anon` and `authenticated` ruled out all rows in this bucket. The bucket was absent from the anonymous Storage API listing.
- Security and health advisors returned no findings at verification time. Performance notices for the workspace covered [two worker policy expressions](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan), [two SELECT paths on jobs](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies) and [seven unused indexes](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). Review these under representative traffic.

### Remaining setup

1. **Use the existing hosted schema.** Do not replay the migration on this project. It created the runtime login without a password.
2. **Configure the dedicated database login after the migration.** In the project dashboard, open **Connect**, select **Session pooler**, and copy its exact hostname and database name. Open psql with an administrative PostgreSQL session, then run `\password vertix_hosted_runtime` and enter a new strong password at the prompt. Build `VERTIX_HOSTED_DATABASE_URL` from the copied template, replacing the username with `vertix_hosted_runtime.vmxtqxswnjcfdvgcggje` and the password with the URL-encoded runtime password. Use port `5432`. FastAPI enforces TLS certificate verification. The worker uses a session advisory lock, which requires the session pooler when connecting through Supavisor. [Supabase connection options](https://supabase.com/docs/guides/database/connecting-to-postgres) · [psql password command](https://www.postgresql.org/docs/17/app-psql.html)
3. **Configure Auth redirects for Vercel.** In [Auth URL Configuration](https://supabase.com/dashboard/project/vmxtqxswnjcfdvgcggje/auth/url-configuration), set the Site URL to the final Vercel HTTPS origin and allow that origin's exact `/login` and `/reset-password` destinations. Keep email confirmation enabled and verify SMTP and both email flows with authorized accounts. [Supabase setup](../SUPABASE_SETUP.md)
4. **Get both project keys from Supabase.** Open the project's [API Keys](https://supabase.com/dashboard/project/vmxtqxswnjcfdvgcggje/settings/api-keys). Use the `sb_publishable_…` key for Auth and create a dedicated `sb_secret_…` key for Render's private Storage adapter. Paste the secret directly into the Render backend environment. This credential bypasses Storage RLS, so FastAPI checks ownership against PostgreSQL before each Storage operation. The runtime PostgreSQL login is a separate credential. [Supabase API keys](https://supabase.com/docs/guides/api/api-keys) · [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

The session pooler connection template uses the actual hostname shown in **Connect**.

```text
postgresql://vertix_hosted_runtime.vmxtqxswnjcfdvgcggje:<URL_ENCODED_RUNTIME_PASSWORD>@<SESSION_POOLER_HOST>:5432/postgres
```

The hosted workspace does not automatically delete data when an Auth account is removed. Account removal requires explicit cleanup of the owner's private source objects, dependent records and drafts before deleting the account. Ordinary clients have no access to the online source bucket.

## Render API configuration

The proposed [Render Blueprint](../render.yaml) uses a Docker web service on the Free plan and disables automatic deployments. The [Dockerfile](../backend/Dockerfile) installs Linux Tesseract and its English data, runs FastAPI as a non-root user with one worker, and uses the assigned port. Health is checked at `/api/v1/health`.

To stage credentials in Render, use the service's **Environment** page and select **Save only**. The values take effect on the next separately approved deployment. [Render environment settings](https://render.com/docs/configure-environment-variables)

| Variable | Value or purpose |
| --- | --- |
| `VERTIX_MODE` / `AI_PROVIDER` | `online` / `groq` |
| `VERTIX_PUBLIC_HOST` | Exact Render service hostname, such as `your-service.onrender.com` |
| `VERTIX_FRONTEND_ORIGIN` | Exact Vercel HTTPS origin, with no trailing slash |
| `VERTIX_SUPABASE_URL` | `https://vmxtqxswnjcfdvgcggje.supabase.co` |
| `VERTIX_SUPABASE_PUBLISHABLE_KEY` | Publishable key from that project's API Keys page, used for user-token verification |
| `VERTIX_HOSTED_DATABASE_URL` | Dedicated runtime connection string from the session pooler template above |
| `VERTIX_SUPABASE_STORAGE_SECRET` | Dedicated `sb_secret_…` key from the same project, kept on Render |
| `GROQ_API_KEY` | Server-only Groq key. The API can start with the key unset and rejects new inference jobs. |
| `GROQ_MODEL` | `openai/gpt-oss-20b` |
| `VERTIX_ONLINE_PROCESSING_ENABLED` | Leave `false` until account limits, privacy and live smoke tests have been reviewed. |
| `VERTIX_DAILY_SUBMISSIONS` | Default `3` unique source uploads and `3` new AI jobs per account per UTC day, counted independently |
| `VERTIX_DAILY_INFERENCE_REQUESTS` / `VERTIX_DAILY_INFERENCE_TOKENS` | Global per-UTC-day caps, default 80 requests and 150,000 conservatively reserved tokens |
| `VERTIX_MINUTE_INFERENCE_REQUESTS` / `VERTIX_MINUTE_INFERENCE_TOKENS` | Global minute caps, default 8 requests and 8,000 conservatively reserved tokens |

The first Online Mode profile also caps a file at 3 MiB, a PDF at 12 pages, an uploaded image at 8 million pixels and an account's private source archive at 30 files or 30 MiB. A single worker serializes inference. Requests reserve budget before calling Groq. The app waits for the next minute when a minute cap is reached, performs one brief retry when Groq gives a short retry interval, and reports longer rate limits or daily exhaustion without escalating to a paid plan.

### Add the Groq key

Create a key for the intended Groq **Free Plan** project. In the Render service, open **Environment**, add `GROQ_API_KEY` with the full key and save it as a backend environment variable. Leave the processing flag off during initial environment checks. Use the Groq console's account Limits page to confirm the actual request and token caps. Review retention and privacy settings before enabling a private smoke test with a synthetic document. Keep the key out of Vercel, Git and chat. Once these checks are met and activation is approved, set `VERTIX_ONLINE_PROCESSING_ENABLED=true` and run the live preflight in the deployed private preview. [Groq API keys](https://console.groq.com/keys) · [Structured outputs](https://console.groq.com/docs/structured-outputs) · [Published rate limits](https://console.groq.com/docs/rate-limits)

Groq lists GPT-OSS 20B for strict structured outputs and shows Free Plan limits of 10 requests/minute, 100 requests/day, 8,000 tokens/minute, and 200,000 tokens/day. The account console is authoritative for the specific project. Live inference with the configured account remains a separate verification step.

## Vercel frontend configuration

Choose Vite, set the root directory to `frontend`, and include source files outside the root directory so the build can read `supabase/generated/database.types.ts`. The [Vercel configuration](../frontend/vercel.json) adds SPA routing for direct visits to workspace and Auth pages.

| Variable | Value |
| --- | --- |
| `VITE_WORKSPACE_MODE` | `online` |
| `VITE_API_BASE_URL` | `https://your-service.onrender.com/api/v1` |
| `VITE_SUPABASE_URL` | Project HTTPS URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Project publishable key |

A hosted page only gets an online API client when explicitly built in Online Mode with a valid HTTPS API URL. The local API fallback is restricted to a frontend running on loopback. The app leaves session credentials in browser memory. A fresh browser session requires sign-in again. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)

## Verification

| Check | Result |
| --- | --- |
| Python tests | 44 passed. The online integration cases used disposable PostgreSQL with real owner policies and mocked Supabase Auth, Storage and Groq. They exercised isolation, consent, blocked sensitive text, durable quotas, restart recovery, revision conflicts, real Tesseract OCR, all five transformations and all seven export formats. |
| Existing local API smoke test | Exercised 36 operations with real Ollama, Tesseract, and synthetic digital PDF, scanned PDF, PNG, JPEG and text. |
| SQL checks | Five legacy groups and six hosted groups passed with all three migrations loaded in disposable PostgreSQL 17. The hosted checks covered forced RLS, least-privilege grants, account isolation, cross-owner link rejection, trusted worker scopes, deletion and server-only Storage. |
| Frontend | TypeScript, lint, 15 Vitest tests, both build modes, 23 demo Chromium tests and 11 live local Chromium tests passed. A separate online Chromium test passed sign-in, consent rejection and acceptance, and sign-out with mocked APIs. |
| Linux dependencies | Resolved the 43 pinned Python wheels for CPython 3.13 on Linux x86-64. The local Docker daemon was unavailable, so the container was not started. |

All eight online Python tests passed against disposable PostgreSQL after narrowing the runtime grants and adding the Storage deny policy. The Auth and Storage external calls in these tests use mocks. All 11 SQL groups passed again locally after aligning the migration filename. The new workspace still needs a live runtime TLS connection, two authenticated accounts and a private file round trip to verify the full application path.

Run the online Chromium test from `frontend/` with `npm.cmd run test:e2e -- --config playwright.online.config.ts`. The local SQL runner is documented in [Supabase setup](../SUPABASE_SETUP.md#verification). To run the Python integration cases, install `backend/requirements-hosted.txt` and set `VERTIX_TEST_HOSTED_DSN` to the dedicated runtime login on a disposable PostgreSQL database named `vertix_online_test` on 127.0.0.1. Load the migration on that local database after provisioning the Supabase fixture roles, a test `storage.buckets` table, and an RLS-enabled test `storage.objects` table. The provider-only tests run without a PostgreSQL server.

## Deployment readiness

The database is provisioned. A private preview still requires credentials and separate deployment approval. Positive Auth flows, private Storage operations, live Groq schema compatibility and data handling, and OCR/export performance on the target Render instance all require deployed verification. The documented Render Free plan has 0.1 CPU and 512 MB RAM. It spins down on idle, and its filesystem is ephemeral. Complex scans or exports can hit memory limits or cold-start timeouts. Public processing should wait for representative load tests and stronger isolation of untrusted native parsers. [Render compute plans](https://render.com/docs/compute-plans) · [Free service behavior](https://render.com/docs/free)
