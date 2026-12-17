# Vertix Supabase setup

The Vertix project in Tokyo (`ap-northeast-1`) has reference `vmxtqxswnjcfdvgcggje`. All three migrations are live. See the [original cloud-copy verification report](supabase/HOSTED_VERIFICATION.md) for the first two migrations and [Online Mode preparation](docs/online-mode.md#supabase-preparation) for the private workspace, hosted checks and remaining Render configuration.

## Applied migrations

| Table | Purpose and relationships |
| --- | --- |
| `profiles` | One optional display profile per `auth.users` account. |
| `application_preferences` | One cloud preference record per account for motion, density, and model. |
| `documents` | One account-owned record per explicitly uploaded file. Stores name, MIME type, byte size, generated path, timestamps, and storage lifecycle state. |
| `processing_jobs` | Multiple processing attempts per document with status, stage, progress, and a short message. A document without a job is pending backend integration. |
| `extraction_results` | One versioned JSONB result per processing job. The current frontend invoice fields are `invoiceId`, `vendor`, `subtotal`, `tax`, and `total`. |
| `validation_issues` | Multiple field or document issues per extraction result, with severity. |
| `review_history` | Multiple append-only human decisions per document, with notes, edited fields, and an optional extraction-result reference. |
| `evaluation_runs` | Account-owned evaluation runs with status, dataset label, model, sample count, and JSONB metrics. |

Document descendants carry the same owner across composite foreign keys. Account deletion cascades application records after the Storage cleanup described below. Every application table enables RLS with owner checks on reads and writes. Public Data API roles have no unauthenticated table privileges. Signed-in accounts can update their own display profile, preferences, and allowed document fields, and append reviews. The browser role has read-only access to processing, extraction, validation, and evaluation records. Column grants keep ownership, object paths, and system timestamps out of browser writes. Application policies also exclude Supabase anonymous sign-in sessions. For document history, use bounded pages ordered by `created_at DESC, id DESC` and use both fields as the cursor.

The [workspace migration](supabase/migrations/20261215162444_vertix_cloud_workspace.sql) creates the schema, policies, and bucket. The [advisor migration](supabase/migrations/20261215162555_restrict_auto_rls_function_execute.sql) removes direct execution grants from the hosted `public.rls_auto_enable()` event-trigger function. Hosted tests verified that `ensure_rls` continues to enable RLS automatically.

## Storage contract

`vertix-documents` is private. It accepts `application/pdf`, `image/png`, and `image/jpeg`, with a maximum of 10 MiB (10,485,760 bytes). A cloud client should validate type, file signature, and its configured size limit before upload. The application limit can be lowered independently. The database and bucket caps must also be updated before raising it. Cloud storage starts with explicit upload consent. Local selections stay in the browser, and the demo uses synthetic fixtures. [Supabase bucket restrictions](https://supabase.com/docs/guides/storage/buckets/creating-buckets)

1. Generate a document UUID once, then insert `id`, `name`, `mime_type`, and `size_bytes` into `documents`. The authenticated user ID is set by Postgres. Use the returned `storage_path` of `<user UUID>/<document UUID>/source`.
2. Upload with the user's session and the reserved path. Use the canonical MIME type and disable overwrite. Supabase's resumable upload endpoint supports byte progress and retry for larger files. The Storage INSERT policy requires an active reservation and takes a shared row lock during the authorization check.
3. Update the document to `storage_state = 'available'`. Postgres checks the object owner, path, Storage MIME metadata, and byte size. After a lost response, reread the reservation before retrying. A duplicate upload can be recovered by finalizing the same reservation if the stored metadata matches. Treat a preview as ready only after this transition succeeds. Request a signed URL using the owner's session, with a short lifetime such as 60 seconds. Keep signed URLs out of persistent storage and logs.
4. To cancel or remove a cloud document, stop the upload in the initiating client, set `storage_state = 'deleting'`, call Storage `remove` for the reserved path, then delete the document row. Database triggers reject deleting the row while object metadata exists. A failed or interrupted removal leaves the reservation in `deleting` for retry. If the object is already absent, the database guard permits deleting the reservation. Retry removal with the same path if a late upload leaves an orphan. Use Storage APIs for byte operations, including all object removal before administrative account deletion.

The object SELECT policy requires Supabase's `owner_id` and the caller's path prefix. DELETE checks the same ownership and allows either a matching reservation in the deleting state or a leftover object whose reservation has already been removed. Storage upsert and object updates have no app policy. The application APIs use user tokens throughout. [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership) · [Resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) · [Signed URLs](https://supabase.com/docs/reference/javascript/storage-from-createsignedurl)

## Authentication configuration

The browser uses the Supabase JavaScript SDK with email and password and keeps the session in memory. The current implementation uses implicit-flow email links. Signup sends `/login` as the confirmation destination and password recovery sends `/reset-password`. The browser must sign in again after a hard reload. Recovery updates the password after the SDK makes a recovery session available. Local and demo workflows remain accessible without a Supabase account. [Supabase implicit flow](https://supabase.com/docs/guides/auth/sessions/implicit-flow) · [Password-based Auth](https://supabase.com/docs/guides/auth/passwords)

For the default frontend origin, verify these exact development destinations in the project's redirect allowlist.

- `http://127.0.0.1:5173/login` for email confirmation.
- `http://127.0.0.1:5173/reset-password` for password recovery.

Phase 8 confirmed that hosted Auth requires email confirmation and rejects invalid sign-in. Successful confirmation and password recovery still need hosted browser verification. Verify the Site URL, redirect allowlist, and SMTP delivery before relying on email flows. Use authorized test inboxes. [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls) · [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

Use `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `frontend/.env.local`. The backend reads `VERTIX_SUPABASE_URL` and `VERTIX_SUPABASE_PUBLISHABLE_KEY` from `backend/.env`. The browser variables are public configuration. Use only a publishable or supported legacy anon key. [Frontend example](frontend/.env.example) · [Backend example](backend/.env.example) · [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)

## FastAPI handoff

FastAPI's cloud-copy routes accept the caller's Supabase access token as a bearer token and verify the user through Supabase Auth at `/auth/v1/user`. The backend requires a confirmed email, rejects anonymous users, and derives the owner's UUID from the verified Auth user record. It calls the Data API and Storage with the same user token so hosted RLS governs writes. Upload reserves a document row, sends the original as a standard Storage upload, finalizes the row, then copies saved reviews. Owners download through the browser Storage SDK. Local extraction and draft revisions stay in SQLite. [Cloud adapter](backend/vertix/cloud.py) · [Cloud library](frontend/src/features/CloudLibrary.tsx)

## Verification

Run the local SQL tests from the repository root in PowerShell. The dependency is installed in a temporary directory. The runner uses a disposable PostgreSQL database and models Supabase's catalog, grants, and JWT role context.

```powershell
$vertixSqlTest = Join-Path $env:TEMP 'vertix-postgres-validation'
npm install --prefix $vertixSqlTest --no-package-lock --no-save @electric-sql/pglite@0.3.15
node .\supabase\tests\run-local.mjs $vertixSqlTest
```

The local suite covers all three migrations, RLS, isolation between two synthetic account IDs, denied anonymous access, blocked ownership reassignment, preferences and review persistence, the object lifecycle, worker access and dependent record cleanup. Storage statements in the fixture exercise simulated object metadata inside the disposable database. Hosted verification should use the real APIs.

The [hosted verification report](supabase/HOSTED_VERIFICATION.md) records the completed database, Auth settings, and Storage checks. The local filenames match hosted migration history. Before any subsequent push, use `supabase db push --dry-run` from a CLI workspace linked to the intended project. Complete live signup, confirmation, password recovery, sign-out, and private-file tests with two authorized hosted accounts. See the [security audit](SECURITY_AUDIT.md#supabase) for the verification already completed.


## Transformation documents

Local transformation records have stable UUIDs, a JSON schema version, revisions, timestamps and an optional source reference. The implemented cloud-copy flow handles account-scoped PDF and image originals and saved reviews. Transformation drafts stay in the local SQLite workspace.

Online Mode has a separate `vertix_hosted.transformation_drafts` table with owner-scoped revisions and same-owner references to hosted sources and jobs. Applying the migration does not upload or synchronize SQLite drafts. No additional credential is needed for local use.
