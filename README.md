<img src="frontend/public/vertix.svg" width="48" height="48" alt="Vertix brand mark">

# Vertix

**Make sense of any document.**

Vertix is a local-first document transformation studio. Give it a PDF, a scan, an image, or a block of messy notes. It extracts what it can, shows the source evidence, and turns the result into an editable document you can review, save, and export.

[Product](#from-source-to-document) · [Screenshots](#screenshots) · [Run locally](#run-locally) · [Architecture](#architecture) · [Verification](#verification) · [Roadmap](#limits-and-roadmap)

[![Vertix Bauhaus homepage with geometric artwork and document intake controls](docs/screenshots/bauhaus-homepage.png)](docs/screenshots/bauhaus-homepage.png)

## From source to document

Copying details from a scan or untidy PDF into a fresh document creates two jobs. Someone has to recover the information and then check that the new document still agrees with the original. A missing name, a misread number, or a currency mismatch can survive both steps.

Vertix keeps the original, extracted evidence, and editable result in one workspace. Use the suggested values as a starting point, fill missing fields, and inspect the validation findings before export. Add fields, table rows, or columns when a template needs to fit the document at hand. Drafts save automatically and can be reopened from local history after a refresh or restart.

| Output | What you can make |
| --- | --- |
| **Invoice** | Build an invoice from order notes or an existing source. Edit parties and line items, with decimal calculations for discounts, tax, and total due. |
| **Receipt** | Organize a purchase around its merchant, items, and amount. Confirm payment status from the source or supply it during review. |
| **Contract draft** | Assemble named parties, scope, terms, and deliverables into a draft with signature placeholders for later review. |
| **Statement** | Organize dated debit and credit entries and reconcile the running balance against the opening balance. |
| **Report** | Turn notes or findings into a structured report, with editable sections and a supporting-data table. |

### A typical workflow

1. **Add a source.** Upload a PDF, PNG, JPEG, or UTF-8 text file, or paste text. Vertix reads embedded PDF text and uses Tesseract for scans and images.
2. **Choose what to make.** Pick a transformation mode, or start with a blank template. Local Ollama inference proposes values. The extraction pipeline checks field candidates against source text and preserves supporting excerpts.
3. **Review and edit.** Switch between the original source, extracted information, and generated preview. Missing values remain editable, and the backend recalculates dependent amounts with deterministic decimal arithmetic.
4. **Save and export.** Wait for the **Saved** indicator. Search, filter, rename, duplicate, or remove drafts in **Document history**. Download **PDF, DOCX, CSV, JSON, TXT, PNG, or JPEG**. Image exports use the selected page.

## Screenshots

The screenshots show the running application with a synthetic print order. The invoice editor shows a manually completed address alongside extracted values and the generated preview.

| Source and output selection | Invoice editor |
| --- | --- |
| [![Transformation workspace with the original order notes and invoice mode selected](docs/screenshots/transformation-workspace.png)](docs/screenshots/transformation-workspace.png) | [![Invoice draft with an editable seller address and a generated preview](docs/screenshots/invoice-editor.png)](docs/screenshots/invoice-editor.png) |

<details>
<summary>Generated invoice preview</summary>

[![Expanded generated invoice with two line items and the calculated total](docs/screenshots/generated-document.png)](docs/screenshots/generated-document.png)

</details>

The interface uses warm paper surfaces, geometric navigation, and editorial typography. Anime.js, GSAP, and Lenis coordinate motion. The document reader keeps native scrolling, keyboard controls, and reduced-motion support. [Design system](DESIGN_SYSTEM.md)

## Architecture

```mermaid
flowchart LR
    UI["React workspace"] --> API["FastAPI on loopback"]
    API --> Worker["Local processing worker"]
    Worker --> Parser["Document parsing and Tesseract OCR"]
    Worker --> Model["Ollama structured inference"]
    Worker --> Engine["Templates, validation and calculations"]
    API <--> Store[("SQLite and original files")]
    Engine --> Store
    API --> Export["Preview and seven export formats"]
    UI -.-> Auth["Optional Supabase Auth"]
    API -.-> Copies["Optional private original-file and review copies"]
```

| Layer | Stack |
| --- | --- |
| Interface | React, TypeScript, Vite, PDF.js, Anime.js, GSAP, Lenis |
| Local services | FastAPI, Pydantic, Uvicorn, SQLite |
| Parsing and extraction | pypdf, pdfplumber, PDFium, Tesseract, Ollama |
| Rendering | ReportLab, python-docx, PDFium, Pillow |
| Optional accounts and cloud copies | Supabase Auth, Postgres row-level security, private Storage |

The core workflow runs on the local machine after dependencies and the model have been installed. Optional cloud copies cover supported originals and saved reviews with explicit consent. Transformation drafts and revision history stay in SQLite. [Architecture and data flows](docs/architecture.md) · [API contract](API_CONTRACT.md)

The separate Online Mode implementation uses Render, Vercel, Supabase and Groq. It stores account-scoped hosted drafts and revisions in PostgreSQL. Deployment, account verification and live Groq testing are still pending. [Online Mode setup and boundaries](docs/online-mode.md)

## Run locally

Install Python **3.13** with the Windows Python launcher, Node.js **24 or newer**, Ollama, and Tesseract with the English language pack. Open Ollama once before downloading the model.

For first-time setup, run these commands in PowerShell from the project root.

```powershell
ollama pull qwen2.5:1.5b
.\backend\setup.ps1
Push-Location frontend
npm.cmd ci
Pop-Location
```

For everyday use, double-click [Start-Vertix.cmd](Start-Vertix.cmd) or run `.\Start-Vertix.cmd` from the project root. It starts or reuses Ollama, FastAPI and Vite on loopback, checks SQLite, the local model and OCR, then opens the browser. Keep the launcher window open. Press Ctrl+C there to stop the services it started. Services already running stay open. Use `--no-browser` to skip opening a tab.

The launcher selects local mode for its child processes without editing your environment files. If another app or an online or demo server occupies port 5173 or 8000, stop that server in its own terminal and try again.

Open the [home page](http://127.0.0.1:5173/), [workspace](http://127.0.0.1:5173/workspace), or [interactive API docs](http://127.0.0.1:8000/docs). Check the [backend health endpoint](http://127.0.0.1:8000/api/v1/health) if the workspace cannot connect. For a browser-only introduction, run the demo command from `frontend/`.

```powershell
$env:VITE_WORKSPACE_MODE = 'demo'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

The labeled demo uses synthetic extraction fixtures and local previews. In a new terminal, the default live workspace uses FastAPI.

### Environment configuration

Standard local startup uses the defaults. Copy an example file when you need an override.

| Configuration | Common settings |
| --- | --- |
| [Backend example](backend/.env.example) → `backend/.env` | `VERTIX_DATA_DIR` overrides `%LOCALAPPDATA%\Vertix\backend`. `VERTIX_TESSERACT_PATH` sets the OCR executable if discovery fails. `VERTIX_OLLAMA_URL` and `VERTIX_MODEL` default to `http://127.0.0.1:11434` and `qwen2.5:1.5b`. |
| [Frontend example](frontend/.env.example) → `frontend/.env.local` | `VITE_API_BASE_URL` defaults to `http://127.0.0.1:8000/api/v1`. `VITE_WORKSPACE_MODE=demo` enables browser-only examples. |
| Optional Supabase | Set `VERTIX_SUPABASE_URL` and `VERTIX_SUPABASE_PUBLISHABLE_KEY` on the backend, and `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` on the frontend. Use the project HTTPS URL and a publishable key. See [Supabase setup](SUPABASE_SETUP.md). |

## Security and privacy

- FastAPI and Ollama use loopback for the local workflow. The OS account controls access to the database and original files. Use this configuration on a trusted personal workstation.
- Uploaded content is treated as untrusted evidence. Intake checks signatures and MIME types and applies file, page, image, and inference limits. Review extracted values against the source before use.
- Cloud copies require user consent and a confirmed account. The private bucket and database use owner-scoped policies. Browser auth sessions stay in memory, and environment overrides are excluded from Git. [Security audit](SECURITY_AUDIT.md)

## Verification

These results come from the Phase 8 audit. The live runs used synthetic sources and a disposable local database. [Full test results and performance measurements](SECURITY_AUDIT.md)

| Check | Observed result |
| --- | --- |
| Backend and frontend unit tests | 36 pytest cases and 15 Vitest cases passed |
| Static checks | TypeScript, ESLint, and the production build passed |
| Browser tests | 23 demo and layout tests plus 11 live Chromium tests passed |
| Live API and persistence | Exercised 36 OpenAPI operations, all five transformations, seven export formats, and draft recovery after restarting FastAPI |
| Supabase | Five local SQL test groups passed. Hosted RLS and signed-out rejection were checked. Successful hosted workflows with two authenticated accounts remain unverified. |

Run the local checks in PowerShell from the project root.

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m pytest -q
Pop-Location
Push-Location frontend
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
Pop-Location
```

For the live browser checks and synthetic source fixtures, see [integration verification](INTEGRATION_REPORT.md#reproduce-the-live-browser-checks).

## Limits and roadmap

- **Local workflow.** The default input cap is 10 MiB and 25 PDF pages. Low-quality scans and unusual layouts can require manual correction. The 25-page audit sample took about 101 seconds on the test machine. Accuracy on actual handwriting and other OCR languages remains unmeasured.
- **Hosted verification.** Complete confirmation and recovery email checks, then verify private upload, download, and deletion with two authorized hosted accounts.
- **Hosted drafts.** Verify revision conflicts and account isolation in a deployed private preview before opening access. Automatic transfer of Local Mode drafts into Online Mode remains future work.
- **Extraction quality.** Expand the reproducible evaluation corpus and measure field accuracy by document type and input quality. The current Evaluation charts use labeled examples.
- **Deployment.** Public multi-user hosting needs authenticated ownership for server-side sources and drafts, plus resource isolation and storage quotas.

[Browse the technical documentation](docs/architecture.md) · [Read the security audit](SECURITY_AUDIT.md)
