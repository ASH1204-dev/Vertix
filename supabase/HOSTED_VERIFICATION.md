# Vertix hosted Supabase verification

Verified on 15 December 2026. The project name, reference `vmxtqxswnjcfdvgcggje`, API URL, and Tokyo region (`ap-northeast-1`) matched the project setup notes and connected Supabase organization. Supabase reported the project healthy, with PostgreSQL 17.12 on the Free plan. The hosted baseline had zero application tables, Storage buckets, migration records, or Auth users. [Project dashboard](https://supabase.com/dashboard/project/vmxtqxswnjcfdvgcggje)

## Applied migrations

| Hosted version | Migration | Verified result |
| --- | --- | --- |
| `20261215162444` | [Workspace](migrations/20261215162444_vertix_cloud_workspace.sql) | Eight tables, ownership RLS, grants, constraints, indexes, triggers, and the private bucket |
| `20261215162555` | [Automatic RLS function grants](migrations/20261215162555_restrict_auto_rls_function_execute.sql) | Removed direct function execution from `PUBLIC`, `anon`, and `authenticated` |

The connector recorded the prepared SQL verbatim. The local filenames were aligned with the hosted versions while preserving the original file hashes.

### Automatic RLS function

The hosted catalog identified `public.rls_auto_enable()` as a `postgres`-owned `SECURITY DEFINER` function with return type `event_trigger` and `search_path = pg_catalog`. Its sole catalog dependent was the enabled `ensure_rls` trigger. The function was outside extension ownership. The two advisor findings reflected effective `EXECUTE` access through the default `PUBLIC` grant. Direct execution has no application purpose for this event-trigger function. The revocation was applied as access hardening. [Supabase event triggers](https://supabase.com/docs/guides/database/postgres/event-triggers) · [Security advisor 0028](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) · [Security advisor 0029](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)

Before applying the migration, a rolled-back hosted transaction temporarily revoked the grants. The `pg_database_owner` role, which had schema creation access and no direct function execution access, ran `CREATE TABLE`, `CREATE TABLE AS`, and `SELECT INTO` in `public`. RLS enabled automatically in all three cases. The same test passed after the permanent migration. The trigger stayed enabled, its definition and the function body stayed intact, `postgres` retained its grant, and the platform superuser retained effective access. No probe tables remained. PostgreSQL invokes installed event-trigger functions through its trigger mechanism. [PostgreSQL 17 event-trigger implementation](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/commands/event_trigger.c)

## Database and Storage configuration

| Check | Hosted result |
| --- | --- |
| Application tables | RLS enabled on `profiles`, `application_preferences`, `documents`, `processing_jobs`, `extraction_results`, `validation_issues`, `review_history`, and `evaluation_runs` |
| Ownership policies | Each table has authenticated owner predicates for visibility and writes, with anonymous Auth sessions excluded. A restrictive review insert policy also requires an available document. |
| API grants | `authenticated` can read all eight tables subject to RLS. It has column-scoped writes for profiles, preferences, documents, and review inserts, plus document deletion subject to the lifecycle guard. Ownership, generated paths, and timestamps are outside the writable column grants. `anon` and `service_role` had zero effective application table or column grants. |
| Constraints and indexes | All nine foreign keys were validated. All 18 indexes were valid and ready, including five explicit secondary indexes and 13 primary-key or uniqueness indexes. |
| Internal triggers | Five timestamp triggers and the document storage guard were enabled. Both functions are security invokers with an empty search path and owner-only direct execution. The API roles lack schema usage. |
| Bucket | `vertix-documents` is private and limited to 10 MiB (10,485,760 bytes). Accepted MIME types are `application/pdf`, `image/png`, and `image/jpeg`. |
| Storage policies | `storage.objects` has RLS and three Vertix policies for reservation-backed insertion, owner reads, and owner deletion. The application has no object update policy. |

## Hosted test results

Two temporary synthetic users with non-deliverable addresses were seeded as confirmed fixtures and used real hosted password sign-ins. Their user access tokens exercised the public APIs. Administrative SQL provided fixture accounts and synthetic processing rows. The project kept email confirmation enabled throughout. The fixtures exercised sign-in and sign-out, with email delivery and recovery excluded from this test.

- **Setup and isolation.** All 30 setup and 90 isolation assertions passed. Both owners created profiles, preferences, document reservations, and reviews of available documents. User sessions saw exactly their own row in each table, and unauthenticated Data API reads were rejected. Both directions blocked cross-owner updates, document deletion, and review linking. Attempts to change ownership, edit review history, or write worker-owned rows failed. A separate hosted SQL check using a synthetic anonymous Auth claim returned zero app or object rows.
- **Object lifecycle.** Two 593-byte synthetic PDFs uploaded to their generated paths. Hosted metadata matched each owner, path, MIME type, and size. Direct owner downloads and 60-second signed downloads matched the original bytes. Cross-owner and unsigned access, public-path reads, cross-owner and anonymous signing, overwrite, and premature or cross-owner removal were denied. Setup rejected a disallowed MIME type and blocked review and finalization before upload. The 16 additional limit and integrity assertions passed. They included mismatched file metadata, an oversize reservation, a 10 MiB plus one byte upload that returned a Storage limit error, and unauthenticated and cross-owner uploads to a valid reservation.
- **Deletion and cache.** The Storage API removed the objects and the database refused to delete a document while its object existed. Three immediate same-session reads returned cached bytes following successful deletion. In timed reproduction, the exact prior URL returned a cache hit at roughly 30 seconds and failed at roughly 66 seconds. A fresh URL, a new signing request, anonymous access, and the other account were denied immediately. The object list was empty after removal. The measured interval is specific to this run. Frontend integration should clear previews and revoke local object URLs on deletion, use short-lived signed URLs and deliberate cache settings, and avoid promising immediate revocation of a previously issued URL. [Supabase Storage CDN](https://supabase.com/docs/guides/storage/cdn/fundamentals)
- **Cleanup.** Test accounts were signed out globally and both fixture users were removed after object cleanup. Follow-up catalog queries returned zero fixture users, identities, sessions, refresh tokens, application rows, bucket objects, and pending multipart uploads. The temporary password file and test scripts were removed locally. The private bucket remains available.

The disposable local SQL suite passed all five test groups. The generated public schema types passed strict standalone TypeScript checking.

## Advisors

| Advisor | Results |
| --- | --- |
| Security | Both function grant findings cleared. Leaked-password protection appeared in an intermediate run while test accounts existed and was absent in the post-cleanup run. The feature is disabled and requires Pro or above. The project remained on Free. |
| Performance | Eight `auth_rls_initplan` warnings remained, one for each owner policy. Hosted `EXPLAIN ANALYZE` under the authenticated role with fixture data verified both Auth expressions were InitPlans with one execution each per tested SELECT on all eight tables. Five unused-index INFO notices appeared on the empty schema immediately after migration and were absent on the final run. All five indexes are retained. |

References for [leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), [Auth InitPlan warnings](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan), and [unused-index notices](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

## Integration handoff

1. **Frontend Auth routes.** The dashboard showed Site URL `http://localhost:3000` and an empty redirect allowlist. The frontend has a demo `/reset-password` request form and lacks callback and recovery handlers. Once both real routes exist, verify their paths and origin, then set the Site URL and exact redirect URLs. The Auth settings API reported email signup and confirmation enabled and anonymous sign-in disabled. Test confirmation, PKCE exchange, password recovery and update, session restoration and expiry, logout, and protected routing. Use authorized test inboxes. Supabase's default SMTP is restricted to team addresses, so public email delivery requires compatible SMTP configuration. [Auth URL settings](https://supabase.com/dashboard/project/vmxtqxswnjcfdvgcggje/auth/url-configuration) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [SMTP limitations](https://supabase.com/docs/guides/auth/auth-smtp)
2. **Environment and types.** The local git-ignored file `supabase/hosted/.env` contains `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Windows file permissions limit it to the current account. Its values worked against the hosted APIs. The frontend integrator can transfer those two values to the Vite dev environment and use the [generated public database types](generated/database.types.ts) with the Supabase client. The browser configuration contains the publishable key and project URL only. Preserve the repository's browser-storage rule for credentials, local documents, and review notes. [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)
3. **Document and processing integration.** Keep local preview and demo behavior distinct from explicit cloud upload. Use the typed document service and follow the reservation, upload, finalization, and deletion flow in the [setup guide](../SUPABASE_SETUP.md). The backend needs the project URL and publishable key for user-scoped calls. Verify user JWTs against the project's ES256 JWKS with the expected issuer, audience, lifetime, role, and subject. Worker writes require a separately reviewed permission model. The application grant configuration does not give the service role access to the eight tables. [Supabase JWT guidance](https://supabase.com/docs/guides/auth/jwts)
