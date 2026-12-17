# Vertix local processing backend

This FastAPI service accepts digital PDFs, scanned PDFs, PNG and JPEG images, and pasted text. It uses local text extraction, Tesseract OCR, and an installed Ollama model to produce a source-linked report. It stores the original file, structured result, validation findings, job history, and reviews locally. JSON and CSV exports are available from the API and Swagger UI.

## Start on Windows

Use a PowerShell terminal at the repository root. Python 3.13, Node/npm, Ollama, and a Tesseract installation with the `eng` language pack are required. Setup installs the pinned Python dependencies in `backend\.venv` and the pinned Swagger assets in `backend\.swagger`. Keep the installed Ollama app running with `qwen2.5:1.5b` available. Tesseract is discovered on `PATH` or at `C:\Program Files\Tesseract-OCR\tesseract.exe`.

```powershell
.\backend\setup.ps1
.\backend\start.ps1
```

- [Swagger UI](http://127.0.0.1:8000/docs) and [OpenAPI schema](http://127.0.0.1:8000/openapi.json)
- [Health](http://127.0.0.1:8000/api/v1/health), [OCR status](http://127.0.0.1:8000/api/v1/ocr/status), and [installed models](http://127.0.0.1:8000/api/v1/models)
- Run `.\backend\start.ps1 -WithFrontend` for parallel startup once the frontend dependencies are installed. The Vite server is at [127.0.0.1:5173](http://127.0.0.1:5173). The frontend uses the local API by default.

For overrides, copy [`.env.example`](.env.example) to `backend/.env` and edit it before restarting. Windows data defaults to `%LOCALAPPDATA%\Vertix\backend` with original files in `files/` and metadata in `vertix.sqlite3`. Use `VERTIX_DATA_DIR` for a separate test or user workspace. Run one API worker per data directory. Setup and start require no system security changes.

## Try the API

In Swagger, expand an operation and select **Try it out**. Upload through `POST /documents` with the multipart field `document`, or submit the example below through `POST /documents/text`. Routes in the table are relative to `/api/v1`.

```json
{
  "name": "Synthetic invoice",
  "text": "INVOICE\nHarbor Office\nInvoice Number: SWG-101\nDate: 2026-12-10\nCurrency: USD\nSubtotal: 30.00\nTax: 3.00\nTotal: 33.00"
}
```

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/health`, `/status`, `/ollama/status`, `/ocr/status`, `/models`, `/storage`, `/evaluation` | Runtime checks and installed models. Evaluation returns an empty array until a real evaluation dataset is wired to that endpoint. |
| POST | `/documents`, `/documents/text` | Create local document metadata. Exact duplicate content returns the existing record and `duplicate: true`. |
| GET | `/documents`, `/documents/{id}`, `/documents/{id}/source` | History, review metadata, and the original source for resumed previews. |
| DELETE | `/documents/{id}` | Delete local data after any active job finishes. |
| POST | `/documents/{id}/process` | Queue processing. `{}` selects automatic classification. Optional `kind` and `instruction` allow a classification override and extra fields. Returns `202` and `jobId`. |
| GET | `/jobs/{jobId}` | Job state and current progress event. Completed jobs include the five-field result expected by the current adapter. |
| POST | `/jobs/{jobId}/cancel` | Cancel a queued job. Once a job is running, wait for its bounded OCR and inference calls to finish. |
| GET | `/documents/{id}/extraction`, `/documents/{id}/report` | The compatibility route returns the five invoice fields. The full report includes typed values, raw model output, page text, evidence, issues, and timings. Both return `204` before a result exists. |
| POST | `/documents/{id}/reviews` | Append `Accepted` or `Rejected` with the editable legacy fields and an optional note. The server records its own timestamp. |
| GET | `/documents/{id}/export.json`, `/documents/{id}/export.csv` | Download structured extraction data and review information. |
| POST | `/playground` | Run a short prompt on an installed local model and report elapsed inference time. |
| POST, DELETE | `/documents/{id}/cloud-sync` | Create or remove an optional private cloud copy. Upload requires a verified Supabase bearer token and `{ "consent": true }`. |

The service preserves the existing upload, job, extraction, review, and status wire shapes. `/storage` keeps the legacy `mode: "browser"` flag and adds `persistence: "local-sqlite"` for actual storage. The frontend calls Supabase Auth directly for account creation, login, and recovery.

## Processing and persistence

- `vertix/app.py` provides HTTP routes, same-machine browser origin checks, and the offline Swagger UI. The local API is a single-user service bound to loopback. The operating-system account is the local trust boundary.
- `vertix/parsing.py` and `vertix/parser_worker.py` validate uploads and run parsers in a separate, time-limited process. PDF text is read per page with pypdf, and pdfplumber captures tables where it can identify them. Pages without usable text are rasterized with PDFium at bounded dimensions. OCR applies EXIF orientation, grayscale, contrast, resizing, and light noise reduction. OCR accepts the configured language and reports when the executable or language is unavailable.
- `vertix/ollama.py`, `vertix/extraction.py`, and `vertix/validation.py` chunk source text, serialize inference at about 2,048 context tokens, request JSON schemas, and validate values against source lines. Explicit headers and amount columns can fill documented values left out by the model. The report keeps raw values, normalized values, the page and quote for grounded fields, and distinct `missing`, `invalid`, and `review` states. Arithmetic uses `Decimal`. Model summaries are treated as reviewable. Source content is never passed to execution tools.
- `vertix/jobs.py` and `vertix/store.py` use one processing worker, a bounded SQLite queue, and UUID-named local files. Jobs that were running at shutdown can be retried. Queued jobs resume on launch. A new extraction needs a fresh review, and previous reviews stay in history. Defaults are 10 MiB per file, 25 PDF pages, 16 million pixels per image, and 27,000 source characters. OCR, parsing, and inference each have time limits.
- `vertix/cloud.py` checks the user's token with Supabase Auth and uses that same user token for RLS-protected writes. It reserves the document, uploads to `vertix-documents`, finalizes the reservation, and copies reviews. Retrying reuses the same account-scoped ID. Cloud removal uses the existing `deleting` state and removes the object before its metadata. A local delete is independent of cloud removal. Keep the local ID to retry removing a cloud copy. Existing hosted policies leave extraction artifacts, jobs, evaluation, and pasted text local. The server uses a publishable key and does not need a service-role key. [Supabase Auth user verification](https://supabase.com/docs/reference/javascript/auth-getuser) · [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs)

## Verify and troubleshoot

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m tests.live_check
```

The pytest suite uses temporary data and fake HTTP transports for Ollama and Supabase. The live check reads the running server's OpenAPI document and exercises each documented method and path with synthetic data. It removes the temporary document records after checking them. It verifies cloud-disabled or token-required responses without creating hosted resources.

### Original backend verification

The final Windows run passed 17 pytest cases and exercised all 23 OpenAPI operations. Swagger's browser workflow independently checked runtime status, pasted text, real inference progress, report retrieval, review, CSV download, and deletion. The dependency check passed. Pytest reported one upstream Starlette TestClient deprecation warning.

| Synthetic input | End-to-end | Ollama calls | Verified output |
| --- | ---: | ---: | --- |
| Digital invoice PDF | 15.84 s | 13.98 s | Text layer used. `INV-2048`, `USD 103.00`, date, customer, and two line items matched the source. |
| Scanned invoice PDF | 13.10 s | 9.48 s | Tesseract OCR used. The same invoice values and both line items matched. |
| PNG receipt | 8.73 s | 6.34 s | Tesseract OCR used. `R-420`, `USD 25.20`, date, and the single line item matched. |
| JPEG receipt | 7.66 s | 5.27 s | Tesseract OCR used. The same receipt values and line item matched. |
| Pasted meeting notes | 10.75 s | 9.25 s | Summary and the requested coordinator and `EUR 450.00` budget returned. An embedded instruction line was excluded. |

Timings are single-run wall-clock measurements on the observed Windows CPU Ollama runner. The playground returned `4` in 0.66 s. Raw model results contained unsupported amount prefixes and invalid item values. Explicit source labels and rows supplied the verified financial values, and the report kept the discrepancies for review. These synthetic cases give examples of observed behavior rather than a corpus accuracy score.

- If port 8000 is in use, check the existing service's [health endpoint](http://127.0.0.1:8000/api/v1/health). The startup script leaves existing processes alone.
- If Swagger reports missing assets, rerun `backend/setup.ps1`. Swagger serves its assets locally and disables the remote validator.
- If OCR is unavailable, check `VERTIX_TESSERACT_PATH` and the status endpoint's installed languages. If OCR confuses characters, supply a higher-quality scan or paste the text.
- If the model is unavailable, launch the installed Ollama app and verify it exposes the configured model on the loopback endpoint. Structured extraction can miss fields or require review even when the API reports a successful job. Split very dense PDFs or multi-page scans if they exceed the configured parsing budget.
- Cloud setup requires the existing project's HTTPS URL and publishable key in `backend/.env`. Hosted token, file, and review verification require authorized test credentials and approval to create disposable hosted data. Public deployment would need an authenticated multi-user boundary, deployment-specific resource controls, and a private Ollama runtime. The local package uses a single OS account and stays on loopback.
