# Vertix architecture

Vertix runs a React workspace and a loopback FastAPI service on one machine. The local service owns document ingestion, model inference, validation, draft revisions, and export. The optional Supabase connection adds email accounts and private cloud copies of selected originals and reviews.

The diagrams below describe Local Mode. The separate hosted implementation uses the same parser, extraction, calculation and export paths with Groq and owner-scoped PostgreSQL persistence. [Online Mode architecture](online-mode.md)

## System boundaries

```mermaid
flowchart LR
    U["User"]

    subgraph Local["Local machine"]
        Web["React and TypeScript"]
        Client["Typed HTTP adapter and draft sessions"]
        API["FastAPI loopback API"]
        Worker["Single processing worker"]
        Parser["Bounded parser subprocess"]
        OCR["Tesseract"]
        Ollama["Ollama on loopback"]
        Drafts["Transformation schemas, validation and decimal calculations"]
        Render["PDF, DOCX, CSV, JSON, TXT, PNG and JPEG"]
        DB[("SQLite")]
        Files[("Original source files")]
        Web --> Client
        Client <-->|"HTTP and job polling"| API
        API --> Worker
        API --> Drafts
        API --> Render
        API <--> DB
        API <--> Files
        Worker --> Parser
        Parser --> OCR
        Worker --> Ollama
        Worker --> Drafts
        Worker -->|"Reports and saved draft snapshots"| DB
    end

    subgraph Cloud["Optional Supabase project"]
        Auth["Email Auth"]
        Rows[("Postgres with owner-scoped RLS")]
        Bucket[("Private Storage bucket")]
    end

    U --> Web
    Web -.->|"Email operations and in-memory session"| Auth
    Web -.->|"Owner-scoped listing and file access"| Rows
    Web -.->|"Private downloads and cleanup"| Bucket
    API -.->|"Verify the user's bearer token"| Auth
    API -.->|"File reservation and saved reviews with consent"| Rows
    API -.->|"Original PDF or image using the user's token"| Bucket
```

| Component | Implementation |
| --- | --- |
| Workspace and viewer | The React workspace selects the live or demo adapter through [workspace.ts](../frontend/src/services/workspace.ts). [PDF.js](../frontend/src/features/PdfPreview.tsx) renders PDFs to a canvas. The document viewer also supports images and text. |
| API and intake | [FastAPI routes](../backend/vertix/app.py) validate upload type and size, use a content digest for duplicate detection, and start jobs. The browser polls the job endpoint for actual stages and status. |
| Parse and infer | The [worker](../backend/vertix/jobs.py) uses a bounded [parser subprocess](../backend/vertix/parser_worker.py). Digital PDFs use the text layer where usable. Scanned pages and supported images go through Tesseract. [Ollama](../backend/vertix/ollama.py) returns schema-shaped suggestions. |
| Extract and calculate | [Extraction](../backend/vertix/extraction.py) builds structured reports. The [transformation engine](../backend/vertix/transform_extract.py) applies the chosen [template](../backend/vertix/transform_types.py), keeps supporting field evidence, and passes the result to [decimal calculations and validation](../backend/vertix/transform_calculate.py). |
| Persist and export | The [SQLite store](../backend/vertix/store.py) records source metadata, job state, and reports. [Draft records](../backend/vertix/drafts.py) retain the editable draft, original extraction snapshot, and revision. [Export renderers](../backend/vertix/transform_export.py) produce the preview PDF and download formats. |

## From intake to a saved draft

```mermaid
flowchart TD
    Input["Upload PDF, PNG, JPEG or UTF-8 text, or paste text"]
    Check["Validate input and resolve duplicate content"]
    Source["Save original bytes locally and add SQLite metadata"]
    Queue["Queue an extraction or target-specific transformation"]
    Pages{"Existing parsed pages or readable text layer?"}
    Text["Use cached pages or read document text"]
    OCR["Rasterize scanned PDF pages or decode image and run OCR"]
    Evidence["Collect bounded page text and source evidence"]
    Route{"Requested output"}
    Extract["General, invoice or receipt extraction report"]
    Transform["Invoice, receipt, contract draft, statement or report template"]
    CheckFields["Check suggestions against the source and validate fields"]
    Calc["Recalculate decimal totals or balances when applicable"]
    Report[("Save extraction report")]
    Saved[("Save first editable revision and extraction snapshot")]

    Input --> Check --> Source --> Queue --> Pages
    Pages -->|"Yes, or source is text"| Text --> Evidence
    Pages -->|"Scan or image"| OCR --> Evidence
    Evidence --> Route
    Route -->|"Extract information"| Extract --> Report
    Route -->|"Transform to document"| Transform --> CheckFields --> Calc --> Saved
    Blank["Start from a blank template"] --> Calc
```

A transformation can reuse parsed pages from a previous extraction of the same source. The engine combines labeled values and supported table rows with local model suggestions. A model failure can leave an editable draft with explicit values and a warning. A failed parse or timed-out job reports its failure in the workspace. Missing values can stay blank for human review. The original extraction snapshot stays available as the user edits the draft.

## Edit, validate, persist and export

```mermaid
sequenceDiagram
    actor User
    participant UI as React editor
    participant API as FastAPI
    participant DB as SQLite
    participant Export as Export renderers

    User->>UI: Edit a field or table cell
    UI->>API: Validate draft and calculate dependent values
    API-->>UI: Values and validation findings
    opt Generated preview is open
        UI->>API: Render preview PDF from current values
        API->>Export: Render PDF
        Export-->>API: PDF bytes
        API-->>UI: Preview PDF
    end
    UI->>API: Debounced save with revision and mutation ID
    alt Revision matches
        API->>DB: Atomically save and increment revision
        API-->>UI: Confirm saved revision
    else A newer revision exists
        API-->>UI: 409 conflict
        UI-->>User: Offer saved or locally edited version
    end
    User->>UI: Request a download
    UI->>API: Export the confirmed saved revision
    API->>DB: Verify requested revision
    API->>Export: Render requested format
    API->>DB: Record export if the revision still matches
    API-->>UI: Download attachment
```

The editor queues one save per draft, and an immediate retry with the same mutation ID can recover a lost acknowledgment. The **Saved** indicator reflects a backend response. Edits after export move the draft to a new revision. History can reopen, search, filter, rename, duplicate or delete a saved draft. PNG and JPEG render one selected page from the generated PDF.

## Cloud status and ownership

Local sources, extracted reports, and transformation revisions belong to the OS user's workspace. The database and originals live under `%LOCALAPPDATA%\Vertix\backend` by default. FastAPI accepts browser requests from the local app origins. The local API is designed for loopback on the same machine.

Supabase Auth handles password operations directly from the browser. Private cloud copies require a confirmed account and explicit consent. FastAPI verifies the bearer token through Supabase Auth, then uses the same user token to reserve the cloud record, upload the supported original, and copy saved reviews. The owner's browser can list and download private copies. Deletion removes the object before its metadata. The [cloud adapter](../backend/vertix/cloud.py), [browser library](../frontend/src/features/CloudLibrary.tsx), and [migrations](../supabase/migrations/) implement that flow.

The Local Mode cloud-copy flow leaves transformation drafts in SQLite. The [security audit](../SECURITY_AUDIT.md) records the hosted checks that passed and the authenticated account flows still awaiting end-to-end verification. See [Supabase setup](../SUPABASE_SETUP.md) for configuration or the [API contract](../API_CONTRACT.md) for route details.
