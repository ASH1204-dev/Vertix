# Vertix integration report

This report records the original full-stack integration milestone. For current transformation, persistence and security verification, see the [Phase 8 audit](SECURITY_AUDIT.md). The fixture and live browser commands below still describe how to reproduce the integration checks.

## Readiness

The local document workflow is ready for the next development phase. FastAPI, Tesseract, Ollama and SQLite processed real synthetic inputs through the approved React workspace. Hosted cloud acceptance remains open for confirmed-user sign-in, email confirmation and recovery, and a two-account cloud copy test.

| Component | Connected behavior |
| --- | --- |
| React and FastAPI | The existing upload, paste, library, processing, extraction, review and export controls use the typed HTTP adapter in live mode. The example invoice and synthetic evaluation data stay on the demo path. |
| PDF and image parsing | Digital PDFs use the embedded text layer. Scanned PDFs and supported images use Tesseract. The reader can reopen original files saved by the local backend. |
| Ollama | The worker calls the installed `qwen2.5:1.5b` model. The workspace displays actual server events and saved results. The AI Playground sends prompts to the installed local model. |
| SQLite and local files | History, original sources, results, validation findings and submitted reviews persist on the computer. Edits are held in the current session until the user submits an Accept or Reject decision. |
| Review and export | Invoice and receipt fields support inline edits, copy and validation. Arithmetic accounts for the source discount and currency precision. The backend exports JSON and CSV, including saved review information. General documents show the structured report with copy and exports. |
| Supabase Auth and storage | Email sign-in, signup, reset and password update use Supabase Auth. Sessions stay in browser memory. Confirmed accounts can explicitly sync supported originals and their saved reviews through FastAPI. The library queries and downloads private copies with the account's RLS-scoped credentials. The copy can be removed from the cloud library independently of the local record. |

## Verification results

| Check | Observed result |
| --- | --- |
| TypeScript, ESLint and Vite production build | Passed |
| Vitest | 11 passed |
| Chromium regression suite | 23 passed, covering the landing motion, independent archival tabs, viewport layout, preview controls, navigation and demonstration workflows |
| Chromium live integration suite | 4 passed, covering PDF processing, source reload, clipboard, invoice validation, persisted review, JSON and CSV, PNG OCR, duplicate uploads, pasted-text processing, invalid files, dropped upload connections and job polling recovery without duplicate jobs |
| Backend pytest and dependency check | 17 tests passed. `pip check` found no broken requirements. Pytest reported a Starlette TestClient deprecation warning. |
| Live API coverage | All 24 OpenAPI operations exercised with the real parser, OCR and Ollama. The digital and scanned invoices returned `INV-2048` with total `103.00`. PNG and JPEG receipts returned `R-420` with total `25.20`. General pasted text returned structured details from the source. |
| Browser smoke on the served localhost URL | Settings reported FastAPI, OCR and Supabase configuration. The Playground returned the expected arithmetic result from Ollama. A real hosted Auth request rejected synthetic invalid credentials. A real general text report rendered and offered a JSON download. |
| Supabase checks | Hosted project reported healthy. All eight application tables had RLS enabled. The private document bucket retained its 10 MiB limit. Requests without a user token received 401 for current-user lookup and document reads. |
| SQL isolation | All five disposable SQL test groups passed, including owner access, cross-account denial, anonymous denial, object-first deletion and recovery from interrupted uploads. The backend test suite also covered authenticated sync, retry and removal using a simulated Supabase transport. |

## Local startup

Frontend review is available on [port 5173](http://127.0.0.1:5173/). The backend is on [port 8000](http://127.0.0.1:8000/docs) with a [health endpoint](http://127.0.0.1:8000/api/v1/health).

In PowerShell from the repository root, with Ollama running and Tesseract installed with the `eng` language pack:

```powershell
ollama pull qwen2.5:1.5b
.\backend\setup.ps1
Push-Location frontend
npm.cmd ci
Pop-Location
.\backend\start.ps1 -WithFrontend
```

With the current dependencies installed, the final command starts both services. Start the backend alone with `.\backend\start.ps1`. From `frontend/`, start Vite with `npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort`. Use the same hostname throughout sign-in and email callbacks.

The current checkout uses the existing hosted project's public configuration in ignored local environment files.

- `frontend/.env.local` takes `VITE_API_BASE_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- `backend/.env` takes `VERTIX_SUPABASE_URL` and `VERTIX_SUPABASE_PUBLISHABLE_KEY` to enable cloud sync.
- Local extraction needs no Supabase account. A service-role key is unnecessary for the cloud workflow.

## Reproduce the live browser checks

Generate disposable fixtures from `backend/`:

```powershell
$env:VERTIX_FIXTURE_DIR = Join-Path $env:TEMP 'vertix-browser-fixtures'
.\.venv\Scripts\python.exe -c "import os; from pathlib import Path; from tests.fixtures import digital_pdf, raster, RECEIPT; p=Path(os.environ['VERTIX_FIXTURE_DIR']); p.mkdir(exist_ok=True); (p/'invoice.pdf').write_bytes(digital_pdf()); (p/'receipt.png').write_bytes(raster(RECEIPT))"
```

Run FastAPI with a disposable `VERTIX_DATA_DIR` and point the live frontend at its `/api/v1` URL. With the frontend on port 5173, set `VERTIX_LIVE_CHECK_URL` to the API origin without `/api/v1`, then run `npm.cmd run test:e2e -- --config playwright.live.config.ts` from `frontend/`. The suite deletes the synthetic records it creates. The backend's independent smoke check is `.\.venv\Scripts\python.exe -m tests.live_check` from `backend/`.

## Remaining limits

- **Hosted cloud acceptance.** A confirmed disposable account, a second account for the isolation check, and access to the relevant inboxes are needed to verify successful hosted login, private upload, download, removal, confirmation and recovery through the browser. The hosted account can authorize those checks without privileged database credentials.
- **Email configuration.** Confirm the Supabase Site URL and exact allowed destinations for the chosen frontend origin, including `/login` and `/reset-password`. Public signup and recovery email require working SMTP configuration. [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls) · [SMTP configuration](https://supabase.com/docs/guides/auth/auth-smtp)
- **Access boundary.** The local engine uses a single operating-system workspace on loopback. Supabase scopes private copies by user. The local SQLite collection requires an authenticated multi-user architecture before public hosting.
- **Cloud scope.** The existing policies support private originals and saved review metadata. Pasted text, processing jobs and extraction artifacts stay local. The app supports one-way sync with an explicit action for each copy.
- **Extraction scope.** The default live intake accepts PDF, PNG and JPEG files up to 10 MiB. General reports are reviewable and exportable. The backend's editable review schema covers five invoice or receipt fields. Extraction results can require source verification. The evaluation endpoint currently has no live dataset.
- **Build warnings.** Browser development logs include the existing Anime.js `createSpring()` deprecation notice. The animation regression suite passed.
