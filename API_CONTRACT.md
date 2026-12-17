# Vertix Local API

The live React workspace calls the loopback FastAPI service at `http://127.0.0.1:8000/api/v1`. Developer overrides use `VITE_API_BASE_URL`. The landing sample and synthetic workspace fixtures use the demonstration adapter. Set `VITE_WORKSPACE_MODE=demo` to run the browser-only workspace.

Online Mode uses the same document and draft endpoints on the hosted API. Requests need a current Supabase bearer token for a confirmed account except for the public health check and browser preflight. Processing and transformation submissions also need `X-Vertix-AI-Consent: non-sensitive-v1`. Source records, jobs, and revisions are restricted to the authenticated owner. The Ollama playground and separate cloud-copy actions belong to Local Mode. [Online Mode setup](docs/online-mode.md)

| Method | Path relative to `/api/v1` | Behavior |
| --- | --- | --- |
| GET | `/health`, `/status`, `/models`, `/ocr/status`, `/storage`, `/evaluation` | Check capabilities. The local evaluation endpoint currently returns an empty list. |
| POST | `/documents` | Upload using multipart field `document`. Identical input returns the original record with `duplicate: true`. |
| POST | `/documents/text` | Save `{ text, name? }` as a local document. |
| GET | `/documents`, `/documents/{id}`, `/documents/{id}/source` | Read paginated history, document metadata and reviews, or the original content. |
| DELETE | `/documents/{id}` | Remove the local document once processing is inactive. |
| POST | `/documents/{id}/process` | Start processing or return the current active job ID. |
| POST | `/documents/{id}/transform/{target}` | Queue a target-specific extraction draft using the same OCR and Ollama worker. |
| GET | `/jobs/{jobId}` | Read the current job state and event. Completed transformations include the compatible `result.draft` payload and a `result.draftId` for the saved document. |
| GET | `/transformations/templates/{target}` | Return a blank, editable template. |
| POST | `/transformations/validate` | Validate a draft and recalculate its dependent values. |
| POST | `/transformations/export/{format}` | Render the draft as PDF, DOCX, CSV, JSON, TXT, PNG or JPEG. Set `page` for image downloads. |
| POST | `/jobs/{jobId}/cancel` | Cancel a queued job. A running job is bounded by the server's time limits. |
| GET | `/documents/{id}/extraction`, `/documents/{id}/report` | Read the five-field compatibility result or the full extraction report. Both return HTTP 204 before extraction. |
| POST | `/documents/{id}/reviews` | Append a decision, notes and the edited compatibility fields. |
| GET | `/documents/{id}/export.json`, `/documents/{id}/export.csv` | Download the saved extraction and review data. |
| POST | `/playground` | Generate a short answer with an installed local model. |
| POST, DELETE | `/documents/{id}/cloud-sync` | Sync or remove a private Supabase copy using an authenticated user's bearer token. Upload requires `{ "consent": true }`. |

## Saved transformations

| Method | Path relative to `/api/v1` | Behavior |
| --- | --- | --- |
| GET | `/drafts` | Search `query`, filter `target`, sort `modified` or `created`, and page with `limit` and `offset`. |
| POST | `/drafts` | Create a blank saved draft from `{target, source_id?}`. |
| GET | `/drafts/{id}` | Read editable content, the immutable extraction snapshot, source reference and revision metadata. |
| POST | `/drafts/{id}/save` | Save `{revision, mutation_id, draft}`. A retry with the same mutation ID can acknowledge a completed write. |
| POST | `/drafts/{id}/rename`, `/drafts/{id}/duplicate` | Rename a matching revision or create an independent copy. |
| DELETE | `/drafts/{id}?revision=…` | Delete a matching revision. The original source and extraction remain available. |
| POST | `/drafts/{id}/export/{format}` | Produce a file for the requested revision and record its export. PNG and JPEG also accept `page`. |

The SQLite migration adds `transformation_drafts` and `workspace_schema_migrations`, along with indexes for history order, target and source. It atomically imports completed Phase 5 transformation snapshots. Source deletion clears the live reference and retains the source name and extracted evidence. No auth or network request is required for local management.

The browser sends email and password operations directly to Supabase Auth. Auth sessions are held in memory. Private cloud copies are listed and downloaded with the signed-in user's token and existing RLS policies. Local files and SQLite records belong to the operating-system workspace.

See the [generated OpenAPI schema](http://127.0.0.1:8000/openapi.json) and [integration report](INTEGRATION_REPORT.md).
