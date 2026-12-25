# Vertix Presentation Studio

## Try the Studio

Open [the running local preview](http://127.0.0.1:5175/presentations). This preview uses a separate loopback API on port 8015. The original API on port 8000 was running before the changes and was left alone. For the usual local setup, restart the original Vertix services with the updated code and open [Presentation Studio](http://127.0.0.1:5173/presentations).

Choose a PDF, type a topic, or use both. Select **Notes or outline** to treat pasted text as evidence. Short text in the instructions field guides generation. Text longer than 900 characters becomes source material. Review the outline, public search terms and slide layouts before generating. Click a slide heading or explanation to edit it. Use arrow keys to move between slides. Export before leaving the page.

The [synthetic input PDF](Synthetic-source.pdf) is a three-page solar pilot report with an original illustration. The [example PowerPoint](Solar-pilot.pptx) and [example PDF](Solar-pilot.pdf) were generated through the Studio. I edited the proposed headings, explanations and speaker notes to keep them faithful to the input. The [screen recording](Vertix-Presentation-Studio.mp4) speeds up generation and shows the editing and export flow. The [cover](Editor.png), [chart](Chart.png) and [alternate slide theme](Botanical.png) show the editor.

## Environment

No new database, persistent storage, paid service, deployment or environment-file change is required.

- **Local** uses the existing FastAPI service, Ollama and its installed model. Defaults are `VERTIX_MODE=local`, `AI_PROVIDER=ollama`, `VERTIX_MODEL=qwen2.5:1.5b` and `VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1`. Use the installed Tesseract executable for scans. Set `VERTIX_TESSERACT_PATH` if it is outside the search path. The default OCR language is English. Other languages require installed language data and `VERTIX_OCR_LANGUAGE`.
- **Online** reuses the existing Supabase authentication and hosted API setup. See [the backend example](../backend/.env.online.example). Set `VERTIX_MODE=online`, `AI_PROVIDER=groq`, `GROQ_API_KEY`, `GROQ_MODEL`, `VERTIX_ONLINE_PROCESSING_ENABLED=true`, `VERTIX_FRONTEND_ORIGIN`, `VERTIX_PUBLIC_HOST`, `VERTIX_SUPABASE_URL`, `VERTIX_SUPABASE_PUBLISHABLE_KEY`, `VERTIX_SUPABASE_STORAGE_SECRET` and `VERTIX_HOSTED_DATABASE_URL` on the server. The frontend uses `VITE_WORKSPACE_MODE=online`, the HTTPS `VITE_API_BASE_URL` ending in `/api/v1`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. No presentation data is written to the workspace database or bucket. Online AI requests consume the existing metered inference budget.
- **YouTube** is optional. Enable [YouTube Data API v3](https://developers.google.com/youtube/v3/getting-started) in Google Cloud. Restrict a key to that API, put it in the backend environment as `YOUTUBE_API_KEY` and restart FastAPI. Never put it in a Vite variable. The service checks search candidates against video metadata, selects at most one per topic, caches results for 15 minutes and limits searches to 80 per process per rolling day. Quota and access errors pause new lookups for 15 minutes. Actual project quotas still apply.
- **Privacy**. Only enable public searches with non-sensitive topics. The Studio sends the reviewed terms and language to the selected services. Uploaded PDFs go to FastAPI for temporary processing. The local model runs on the machine. Online mode requires explicit consent for non-sensitive inputs before extracted text and instructions reach Groq. [Groq's data policy](https://console.groq.com/docs/your-data) describes usage metadata retention and possible retention for troubleshooting and abuse prevention. The workspace keeps the deck and images in memory during editing. The sample files here are intentional downloads.

## Capacity and checks

| Check | Measured result |
| --- | --- |
| Synthetic PDF extraction | All pages read in the academic chapter, research paper, math example, scanned lecture and business report. The distance formula and solar readings matched their fixtures. |
| Parser boundary | A 12-page synthetic text PDF took 1.47 s. A one-page scan took 2.80 s. Oversize requests, a 13-page PDF and malformed data were rejected. |
| Local memory | Peak sampled working set about 253 MiB for the Windows API test process and parser children during these reads. This excludes the browser and Ollama. Render's 512 MB limit has not been tested in production. |
| Text-only | The live local model generated a 10-slide neural networks deck with a process diagram in 43.3 s. Separate water cycle outline requests returned exactly 15 and 20 headings. Full slide writing was tested through 10 slides. |
| Combined input | The recorded five-slide run took about 58 s from submission to the editor with concurrent tests and recording. Outline review time is included. |
| Export checks | Microsoft PowerPoint opened all five slides with editable text, a source image and five notes pages. PowerPoint reported no text overflowing shape bounds. I compared its rendered slides with all five 960 × 540 pt PDF pages. Parsed test files contained clickable PPTX relationships and PDF link annotations. |
| Storage and cancellation | The temporary input directory was empty after reads, rejection and a cancelled OCR request. The test document list stayed empty. Concurrent work returned a retryable busy response. |
| Browser | Both website experiences were exercised. The new editor checks covered 1440 px desktop and 390 px mobile, all five slide themes, layout changes, duplication, ordering, deletion, undo/redo, regeneration, presenting, leaving with unsaved changes and both downloads. |
| Optional resources | A live Commons lookup returned a licensed Mount Fuji image and credit. YouTube search, metadata, deduplication, key absence, cooldown and links were tested with synthetic responses. Groq structured output and metering used a mock. |

## Automated checks

- TypeScript, ESLint and the Vite production build passed. The main minified bundle measured 577 kB and triggered the 500 kB warning. The Studio and export libraries load separately.
- Vitest passed 15 tests. Playwright passed 46 existing browser checks, two new Studio checks and one mocked online session check. I also followed both navigation links in the local browser preview.
- Pytest passed 49 tests. Five tests require an isolated PostgreSQL instance with `VERTIX_TEST_HOSTED_DSN` and were skipped. The suite also reported a Starlette TestClient deprecation warning.
- The video API integration uses the official [search](https://developers.google.com/youtube/v3/docs/search/list) and [metadata](https://developers.google.com/youtube/v3/docs/videos/list) endpoints. No videos were downloaded. Search availability depends on [API quota](https://developers.google.com/youtube/v3/determine_quota_cost).

## Limits and review

The Studio accepts PDFs through 3 MiB and 12 pages, up to 12,000 combined source characters, 32 sections, 900 instruction characters and 20 slides. More restrictive server limits still apply. Each worker admits one Studio analysis or writing request at a time. Each operation times out after 175 seconds. Generation runs sequentially. Long decks may exhaust hosted minute or daily quotas.

The analyzer processes each supported passage, condenses large section lists and assigns source references across the outline. A slide uses its most relevant evidence. Page coverage is not a factual accuracy guarantee. Small models can repeat points, lose nuance or suggest weak headings. Review the AI explanations, diagrams, OCR and citations before sharing. The English overlap check is a heuristic. Mathematical expressions are preserved as extracted text. Complex typeset equations, arbitrary tables and vector drawings may require manual edits. Automatic charts use short runs of comparable numeric rows. Charts, tables and diagrams use editable PowerPoint text and shapes, without an embedded spreadsheet. PDF typography uses standard fonts and rasterizes unsupported glyph runs. Automatic image choice uses the largest eligible raster figure on a matching text page or a licensed public search result. Check its relevance and usage rights.

Live Groq, authenticated hosted database tests, the live YouTube API and hosted memory limits remain unverified. No credentials were changed or printed.
