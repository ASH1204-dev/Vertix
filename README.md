# Vertix

**Make sense of any document.**

[Open Vertix](https://vertix-woad.vercel.app/) · [Document Extraction](https://vertix-woad.vercel.app/workspace/new) · [Presentation Studio](https://vertix-woad.vercel.app/presentations) · [Workspace](https://vertix-woad.vercel.app/workspace)

Vertix helps you check what a source says and turn it into something you can use. Compare an invoice total with the exact passage it came from, turn notes into a draft agreement, or prepare an illustrated lecture from a PDF. Review the output before sharing it.

## Choose a workflow

| Tool | What you can do | Take away |
| --- | --- | --- |
| Document Extraction | Upload a PDF, image or text. Inspect OCR and source evidence, correct fields, check validation findings and record a human review. | JSON or CSV |
| [Transform](https://vertix-woad.vercel.app/workspace/transform) | Create an invoice, receipt, contract draft, statement or report. Add fields, rows or columns and check calculated amounts against the preview. | PDF, DOCX, CSV, JSON, TXT, PNG or JPEG |
| Presentation Studio | Supply a topic, notes or PDF. Review the outline, edit slide text and layouts, and optionally request educational YouTube links for selected public topics. | Widescreen deck or portrait study guide in PDF or editable PPTX |
| Workspace | Reopen documents, inspect review history and manage saved document drafts with revision checks. | Private account workspace online or a local SQLite library |

On a phone, swipe up through the opening or tap **Skip**. Choose either landscape in the stacked gateway. Each product has its own replay control. Reduced motion opens the working interface directly. The sample documents and Alpine lakes deck use labeled synthetic data.

### Where your work lives

- **Guest** — Temporary online processing for 30 minutes, subject to capacity and quotas. Server restarts can end a visit earlier. Download results before leaving. Signing in starts a separate private workspace.
- **Signed in** — Supabase Auth identifies the account. The API uses owner-scoped PostgreSQL access and private Storage for document sources. Document drafts support autosave and conflict detection.
- **Local** — FastAPI, SQLite, Tesseract and Ollama can process documents on your computer. Optional external media lookups require a connection.
- **Presentation editing** is session-only in every mode. Export before refreshing or closing the page.

## Architecture

```mermaid
flowchart TB
    Browser["React + TypeScript · Vite"] -->|documents| API["FastAPI"]
    Browser -->|online authentication| Auth["Supabase Auth"]
    API -->|verify account| Auth
    API --> Parse["PDF / images / text · Tesseract OCR"]
    Parse --> Model["Ollama locally · Groq online"]
    Model --> Review["Evidence, validation and corrections"]
    Review --> Draft["Transformation schemas and deterministic calculations"]
    Draft --> Files["Document export renderers"]
    API -->|local| SQLite["SQLite and local files"]
    API -->|signed in| Private["PostgreSQL with RLS and private Storage"]
    API -->|guest| Temp["Isolated temporary workspace"]
    Browser -->|brief and source| Plan["Studio analysis and outline"]
    Plan -->|model requests| API
    Plan --> Scene["Scene layout, diagrams and quality checks"]
    Scene --> Editor["SVG editor"]
    Editor --> Export["pdf-lib + fontkit · PptxGenJS"]
```

The browser renders the gateway and films using Canvas, SVG, GSAP ScrollTrigger and Lenis. Native touch scrolling drives the same progress as the desktop wheel. Readers and editing surfaces keep their own scrolling.

## Earlier local workspace screenshots

The screenshots show an earlier application with a synthetic print order. The invoice editor shows a manually completed address alongside extracted values and the generated preview.

| Source and output selection | Invoice editor |
| --- | --- |
| [![Transformation workspace with the original order notes and invoice mode selected](docs/screenshots/transformation-workspace.png)](docs/screenshots/transformation-workspace.png) | [![Invoice draft with an editable seller address and a generated preview](docs/screenshots/invoice-editor.png)](docs/screenshots/invoice-editor.png) |

<details>
<summary>Generated invoice preview</summary>

[![Expanded generated invoice with two line items and the calculated total](docs/screenshots/generated-document.png)](docs/screenshots/generated-document.png)

</details>

The interface uses warm paper surfaces, geometric navigation, and editorial typography. Anime.js, GSAP, and Lenis coordinate motion. The document reader keeps native scrolling, keyboard controls, and reduced-motion support. [Design system](DESIGN_SYSTEM.md)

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

### Hosted configuration

The frontend is a Vercel Vite project rooted at `frontend/` with `npm ci`, `npm run build` and `dist`. The existing Render service uses the [backend Dockerfile](backend/Dockerfile) and [health endpoint](https://vertix-api-xl1q.onrender.com/api/v1/health). The services run separately.

Use `VITE_WORKSPACE_MODE=online`, the public HTTPS API base ending in `/api/v1`, and only the public Supabase URL and publishable key in the browser. See the [server example](backend/.env.online.example) for the exact backend variables. Keep the database URL, Storage secret, Groq key and optional `YOUTUBE_API_KEY` on the server. Match the frontend origin exactly and allow the login and reset-password callback paths in Auth. Preview services sharing the database must enable `VERTIX_PREVIEW_MODE` to avoid taking production jobs. Keep it off on the production worker.

## Safety and limits

- Use non-sensitive material you have permission to process. Online AI analysis sends content to Groq after consent. Public topic searches may go to external media providers. A guest workspace does not guarantee immediate deletion by downstream providers.
- Online document intake is capped at 3 MiB, 12 pages, 8 megapixels and 12,000 text characters. Studio has separate source limits. Processing time depends on scans, the amount of text and free-tier capacity. A sleeping service may need time to start.
- Check OCR, generated claims, numbers and external links. Review modes flag common problems but cannot certify accuracy. Unsigned agreements remain drafts. Technical figures depend on the input and supported layouts. PowerPoint font substitution may change wrapping.
- The local API is for a trusted workstation. Keep it on loopback. Authentication, temporary sessions and example data are separate. See [Supabase setup](SUPABASE_SETUP.md) and the [API contract](API_CONTRACT.md) for implementation background.

## Verification

From the repository root on Windows with the local dependencies installed, run the following checks.

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend/tests -q
Push-Location frontend
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:e2e -- --config=playwright.online.config.ts
Pop-Location
```

Browser fixtures exercise the editor, gateway, document review and online error paths without spending AI quota. Live provider checks are separate. PostgreSQL integration tests require a disposable migrated database via `VERTIX_TEST_HOSTED_DSN`. Never point test fixtures at a production database.
