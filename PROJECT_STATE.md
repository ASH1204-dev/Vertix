# Vertix project state

The Bauhaus Archival Studio is the approved frontend. The live local workspace now connects to FastAPI, SQLite, Ollama and Tesseract. The landing invoice, sample workspace processing and historical evaluation charts remain separately labeled demonstrations.

The workspace handles PDF, PNG, JPEG, UTF-8 text files and pasted text. It previews original sources, shows processing events and evidence, and generates editable invoices, receipts, contract drafts, statements and reports. Revision-aware autosave and history use local SQLite. Transformations export PDF, DOCX, CSV, JSON, TXT, PNG and JPEG.

The operating-system workspace is the local access boundary. Optional Supabase integration handles email accounts and consent-based private copies of original PDFs or images and saved reviews. The separate Online Mode implementation adds Groq and revision-aware hosted drafts with Postgres RLS. Deployment, live hosted verification and automatic transfer of local drafts remain open. [Online Mode setup](docs/online-mode.md)

See the [README](README.md), [architecture](docs/architecture.md), [security audit](SECURITY_AUDIT.md), [API contract](API_CONTRACT.md), [design system](DESIGN_SYSTEM.md) and [Supabase setup guide](SUPABASE_SETUP.md).
