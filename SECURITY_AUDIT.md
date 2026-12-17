# Vertix Phase 8 audit

The local workspace passed its extraction, transformation, persistence and export checks. Public multi-user deployment and hosted transformation-draft sync remain blocked. The SQLite workspace belongs to the operating-system account. Supabase sign-in gates private cloud copies.

## Corrections and controls reviewed

| Area | Audit result |
| --- | --- |
| Local API and browser transport | FastAPI now checks the socket peer before serving HTTP, including CORS preflights. The launcher disables proxy headers. Host and browser Origin are restricted. The frontend requires a loopback API URL and refuses redirects on document and bearer-token requests. |
| Uploads and rendering | MIME declarations must agree with signatures, and files still go through parser validation. JPEG intake now decodes the image under the existing caps to catch truncation. Original-source downloads use attachments with a sandbox policy. The canvas-only PDF preview limits embedded image size and canvas memory and has XFA disabled. Switching sources remounts the preview. |
| Resource limits and errors | Ollama responses are capped at 1 MiB and the playground refuses concurrent inference. The PDF and image renderer returns a retryable busy response during contention. Unexpected request failures return generic text and log the exception class before the response starts. |
| Spreadsheet export | Both CSV paths guard formula prefixes in labels and values, including leading control characters and compatibility forms. Spreadsheet programs may remove CSV escaping when users re-save the file. [OWASP guidance](https://community.owasp.org/attacks/CSV_Injection) |
| Extraction | Invoice extraction separates adjacent labels across PDF columns and withholds amounts with a conflicting currency before arithmetic. Source text remains untrusted evidence. The model receives bounded text, has no application tools or access to other records, and must return a typed result. Field candidates need supporting source text. Generated summaries are marked for review. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) |
| Stored and rendered content | SQLite uses bound parameters with a fixed allowlist for draft ordering. File paths are derived from typed UUIDs. React renders document text as text and ReportLab receives escaped document content. File download now reads only source metadata. PDF font definitions are cached and preview export avoids repeating calculation. |
| Private cloud cleanup | Interrupted uploads can be found and removed from the owner's cloud list even when their local source was removed. The existing hosted policies require object-first deletion. |

Default limits include a 10 MiB upload, 25 PDF pages, 16 million pixels per uploaded image, 27,000 extracted characters, 20 inference chunks, and six queued or running jobs. Native parsing has process and time limits and runs with the local user's permissions. It has no separate OS memory sandbox. The SQLite archive has no aggregate disk quota. Document instructions can still influence model interpretation, so source review remains important.

## Secrets and dependencies

- A location-only scan checked the trackable worktree and the single commit in available Git history. It found no matching private keys, common provider tokens, database connection passwords, service-role credentials or SQLite files. The three ignored Supabase configurations use publishable keys.
- Git now ignores dotenv variants, databases and journals, private-key bundles, browser test authentication state and Supabase CLI state. The provided environment examples use placeholders and list local processing limits.
- npm audit reported zero known advisories. pip-audit reported zero across 40 pinned packages, and pip check found no broken requirements. These scans reflect the advisory data available during the audit.

## Supabase

- The hosted catalog confirmed owner-scoped RLS on all eight application tables, zero anonymous public-table grants and a private 10 MiB document bucket. Supabase Security Advisor returned zero findings.
- Hosted Auth settings confirm that email confirmation is required and anonymous sign-ins are disabled. Requests without a user token returned HTTP 401 from the Auth user and documents endpoints. Anonymous Storage listing returned zero visible objects. A synthetic invalid sign-in returned HTTP 400 and displayed the error in Chromium.
- All five local SQL test groups passed. They covered isolation between two synthetic accounts, unauthorized access rejection, private object access, object-first deletion, dependent records and interrupted-upload cleanup. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- Users explicitly authorize sync of original PDFs or images and saved reviews. Transformation drafts, local revision conflicts and pasted sources stay in SQLite. Hosted revision-aware draft sync requires a separate owner-scoped schema and a conflict and deletion protocol.
- Verification with two authenticated hosted accounts is open. No authorized hosted test-account credentials were available. The browser uses memory-only sessions and implicit-flow email links. Successful email confirmation, password recovery, owner downloads and authenticated deletion still need hosted verification. Check the redirect allowlist against the actual /login and /reset-password routes and verify SMTP delivery. [Supabase implicit flow](https://supabase.com/docs/guides/auth/sessions/implicit-flow)

## Verified locally

| Check | Result |
| --- | --- |
| Backend automated tests | 36 passed |
| TypeScript, ESLint, Vitest, production build | Passed, including 15 Vitest cases |
| Chromium demo and layout | 23 passed, including reduced motion, responsive views, keyboard controls and PDF previews |
| Chromium live | 11 passed against a disposable API. Verified extraction, editing, all seven downloads, draft recovery, stale-revision protection, renaming, duplication, deletion, search and filtering. |
| Live API | 36 OpenAPI operations exercised. Real PDF, scan, PNG, JPEG and pasted-text extraction. Hosted writes were covered by local mocked tests and real signed-out rejection. |
| Five source-to-draft modes | Invoice, receipt, contract, statement and report each saved an expected extracted field with page evidence. The intentionally incomplete samples kept draft status. |
| SQLite restart recovery | An edited title and revision 2 survived terminating and restarting FastAPI against the same test database. |

## Synthetic extraction and performance

Nine synthetic cases measured selected fields and OCR phrases using Tesseract English and Ollama qwen2.5:1.5b. The handwriting-style sample used a handwriting font. Accuracy on actual handwriting and other languages remains unmeasured.

| Input | Baseline checks | Whole-job time |
| --- | --- | ---: |
| Digital invoice PDF | ID, currency, total and tax matched | 27.1 s |
| Low-contrast rotated receipt scan | Tesseract recovered the expected ID, currency and total | 16.3 s |
| Handwriting-style image | All three expected OCR phrases found | 13.1 s |
| Irregularly formatted pasted invoice | ID, date, currency and total matched | 7.8 s |
| Missing invoice date | Left blank and flagged | 5.8 s |
| Conflicting totals | Withheld the total and flagged it | 5.5 s |
| Two-column invoice PDF | Merged adjacent customer and currency labels | 12.2 s |
| Invoice with a foreign-currency tax | Missed the tax-currency warning | 6.1 s |
| 25-page invoice PDF | Read all 25 pages and matched the tested ID and total | 101.4 s |

Both failed checks passed on the updated API. The two-column run recovered customer, invoice ID, currency and total in 12.3 s. The mixed-currency run flagged the GBP tax and kept the EUR invoice values in 6.3 s. The nine cases met their targeted checks across the baseline and retest runs.

The 25-page job spent 97.2 s in inference. A nine-render local PDF test measured a warm median of 54.8 ms before font caching and 32.1 ms after. The cold samples were 70.0 ms and 83.4 ms. The production entry chunk was 158 kB gzip. The separate PDF worker was 1.27 MB uncompressed. These measurements are from one development machine.

Run the corpus with **python -m tests.quality_check** from the backend directory. Point **VERTIX_LIVE_CHECK_URL** to a disposable local API. Pass case names to rerun them or **--transformations** for the five source-to-draft modes. The Evaluation page labels its example charts as synthetic. The live evaluation endpoint currently returns an empty list.

## Startup and readiness

On a fresh checkout, run **.\backend\setup.ps1** from the project root and **npm.cmd ci** from the frontend directory. Start Ollama or use the installed background service. Install qwen2.5:1.5b with **ollama pull qwen2.5:1.5b** if necessary, then run **.\backend\start.ps1 -WithFrontend** from the repository root.

- [Local workspace](http://127.0.0.1:5173/workspace)
- [Backend health](http://127.0.0.1:8000/api/v1/health)
- [Backend Swagger](http://127.0.0.1:8000/docs)

The application is suitable for continued development and single-user testing on loopback. Public release requires an authenticated server-side ownership boundary, isolated native processing and storage budgets, and positive hosted account-flow tests. Cloud draft synchronization requires its own approved migration and verification. No commits, pushes, deployment, hosted migration or hosted configuration changes were made.
