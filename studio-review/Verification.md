# Vertix Presentation Studio verification

Local review on 21–22 December 2026. [Launch Studio](http://127.0.0.1:5173/presentations) while the preview is running. This instance points to the local API on port 8025. Other running servers were left alone.

## What changed

Studio accepts a PDF, text, or both. The source limit is 35 pages, 140,000 characters and 190 sections. Instructions have an independent 400-word limit and a 16,000-character safety cap. Processing runs page by page, with selective OCR, section summaries, outline review, writing, resource lookup and layout checks. You can edit page assignments, objectives, search terms, content and sequence.

YouTube and public image searches are optional. Online AI requires consent to send material to Groq. The app processes uploads in temporary storage and keeps Studio content out of persistent browser storage.

## Download review

| Check | Original Vertix (2).pdf | New reviewed presentation |
| --- | --- | --- |
| Scope | 5 slides, thin treatment of learning types | 11 slides with three forms of feedback, evaluation, applications, limitations and practice |
| Composition | Four similar heading and paragraph pages, one simple process diagram | Classification boundary, comparison, process, branching hierarchy, table, clusters, worked vote, risk map and recap |
| Teaching example | No step-by-step classification | A mail filter uses three neighbors. Two vote spam. The guide asks how a corrected label changes the outcome. |
| Links | No hyperlink annotations | Three distinct verified YouTube targets in both PDF and PowerPoint |
| Formatting | Visible Markdown emphasis | No exposed Markdown emphasis in reviewed exports |

The [deck](Introduction-to-Machine-Learning.pdf) started with “Introduction to Machine Learning for undergraduate computer science students.” I reviewed the outline, assigned topics and layouts, and edited the generated text and notes in Studio using browser automation. The [guide](Machine-Learning-Study-Guide.pdf) used [six pages of teaching notes](Example-Teaching-Notes.pdf) I wrote for the test, with one chapter per page. Its page citations refer to those notes. The 35-page academic test is separate. The [recording](Vertix-Studio-Workflow.mp4) shows the presentation workflow, with processing time compressed. The [draft with the edited outline](drafts/Unreviewed-Introduction-to-Machine-Learning.pdf) uses the reviewed outline but precedes copy edits and subsequent validation changes. It contains incomplete and generic points, particularly on slides 8 and 9.

I checked the teaching content against Google's [introduction to machine learning](https://developers.google.com/machine-learning/intro-to-ml/what-is-ml) and [guidance on training, validation and test sets](https://developers.google.com/machine-learning/crash-course/overfitting/dividing-datasets). The scatter points and voting scenario are illustrative.

For an unedited comparison, open the [automatic 11-slide PDF](drafts/Automatic-outline-and-content.pdf). I accepted the proposed outline unchanged and disabled video searches. The model covered all three learning paradigms but repeated parts of the definition. Slide 9 also exposed an unfinished sentence ending in “like”. The final validator now drops this type of dangling clause, covered by a regression test. The PDF preserves what that run actually produced. The [study guide draft](drafts/Unreviewed-Machine-Learning-Study-Guide.pdf) also demonstrates why its definitions and recall answers needed editing.

## YouTube

The old PDF alone cannot establish where the recommendations disappeared. The previous UI defaulted to off, empty or over-filtered topics could yield no result, and a process launched before the local environment changed could have stale settings. The freshly launched backend loaded the configured key. Local mode allowed video lookup. Both [search.list](https://developers.google.com/youtube/v3/docs/search/list) and [videos.list](https://developers.google.com/youtube/v3/docs/videos/list) returned usable live results. The same three distinct targets survived the editor and both export paths.

| Public topic | Verified resource | Runtime |
| --- | --- | --- |
| Machine learning | [MIT OpenCourseWare](https://www.youtube.com/watch?v=h0e2HAPTGF4) | 51:31 |
| Supervised and unsupervised learning | [Gate Smashers](https://www.youtube.com/watch?v=fM8XdC1EweU) | 07:31 |
| Reinforcement learning | [Neso Academy](https://www.youtube.com/watch?v=oXxAufa6EEQ) | 10:25 |

The service checks public, processed video metadata, scores relevance, and selects up to one video per distinct topic. Thumbnails are shown in the editor when available. The final guide reuses the verified results from the live run. Tests simulated missing credentials, access denied, a server error and quota exhaustion. I did not exhaust the real quota. The application deduplicates a generation's searches, caches public results for 15 minutes and pauses on provider rejection. Its per-process search cap is a safeguard. Remaining project-wide [YouTube quota](https://developers.google.com/youtube/v3/determine_quota_cost) was not measured. Availability can change after export.


## Measurements

Windows reported 15.44 GiB usable RAM and Intel graphics on this test host. The local model was Ollama qwen2.5:1.5b. Results are wall-clock observations on this host. Other browser and development work ran during some tests.

| Local run | Result |
| --- | --- |
| Text-only, reviewed 11-slide outline | 14.6 s from submit to outline, 126.1 s from approved outline to editor, 142.9 s from submit through outline review to editor. Both downloads finished within 169.1 s from submit, including scripted edits and playback. |
| Untouched outline and automatic text, YouTube off | The final full browser check reached the 11-slide editor in 205.0 s from submit. PDF export completed after 205.6 s. Three slides required automatic repair. |
| Six-page PDF plus instructions | Final guide reached the outline in 26.4 s and the editor in 141.2 s from submit. Both downloads finished in 156.9 s. This run reused verified video metadata. |
| PDF alone, without any text instructions | Two-page synthetic academic fixture. Both pages assigned in the outline by 13.2 s. Both source-excerpt slides completed by 71.6 s. |
| Academic PDF with revision instructions | 35 pages from pp. 11–45 of Brown et al., [Language Models are Few-Shot Learners](https://arxiv.org/abs/2005.14165). 2,304,458 bytes, 122,260 characters. Read in 2.13 s. All 65 sections assigned by 228.7 s. Six chapters composed by 352.8 s. All six used source excerpts after validation. This was a coverage and processing test. It did not demonstrate reliable synthesis of every numerical result. |
| Scanned lecture with 400 words of test instructions, YouTube off | OCR 2.67 s, outline by 12.8 s, three pages by 34.0 s. Two summaries and one source excerpt. The prompt used repeated instructions to exercise the length boundary. |
| 35-page synthetic image-only scan | 7,547,951 bytes. All 35 pages recognized with OCR in 53.68 s. Peak sampled working set 223.5 MiB. Extraction only. |
| Mixed 35-page stress document | 7,551,557 bytes with a scan and 34 pages with text layers. Extracted in 3.10 s. Highest sampled working set across the academic, single-scan and mixed extraction batch was 385.3 MiB. |

Memory was sampled on Windows across the local test process and its Python and Tesseract descendants, including in-process fixture construction. It is an approximate peak working set. The browser and Ollama were separate. During generation I observed about 85.5 MiB for the API and 1,269 MiB for the model server in a separate sampling window. These figures have different scopes and cannot be added to infer a deployment memory limit.

The 8 MiB local limit is a conservative bound near the tested files. The existing 3 MiB online limit remains. Compressed file size alone cannot predict the cost of decoding. Page images are processed sequentially, and OCR rendering is bounded. All measured intake runs left the scratch directory empty. A particularly complex or low-quality scan can exceed the timeout. The 8 GB Victus and 512 MB hosted environment were not directly benchmarked. No live Groq inference, hosted load test, or cloud configuration change was performed.

## Validation

| Check | Result |
| --- | --- |
| TypeScript, ESLint and production build | Passed. Vite reported a 577.26 kB minified main chunk. |
| Vitest | 15 passed in 5 files |
| Playwright Chromium | 49 passed across both themes, mobile, motion preferences, workspace and Studio. The online-mode browser test also passed using fixtures. |
| Live local browser suite | 16 passed. Five document types retained unsaved edits across themes. Four tests covered persistence and conflicts. Three exercised document generation and downloads. Four covered extraction, OCR, duplicates and error handling. |
| Backend pytest | 55 passed, 5 skipped. The skipped tests require VERTIX_TEST_HOSTED_DSN pointing at a disposable migrated PostgreSQL database. FastAPI TestClient emitted one deprecation warning. |
| Reviewed presentation | 11 PDF pages and 11 slides in desktop PowerPoint. 302 native slide objects including editable text, 11 notes pages, six clickable PDF annotations for three distinct videos. |
| Reviewed study guide | 6 portrait pages in each format. 172 native slide objects including editable text, 6 notes pages, six clickable PDF annotations for three distinct videos. |

I visually inspected every reviewed page in PDF and in PowerPoint's own render. PowerPoint text bounds checks flagged no overflow. Both exports had matching YouTube hyperlink targets. A separate export check used a synthetic business PDF. Its embedded illustration and three chart values survived PDF and PowerPoint export, with editable chart shapes. Text is editable in PowerPoint. Unavailable PDF glyphs may be rendered as image runs. The app checks size, text-box collisions and page bounds before download. A warning can require shorter wording or a new layout.

Screenshots show the [cover](Slide-1.png), [learning hierarchy](Slide-4.png), [clusters](Slide-6.png), [worked example](Slide-9.png), [editing interface](Editor-4.png) and [study guide](Guide-4.png).

## Remaining limitations

The local 1.5B model can repeat ideas, omit key nuances or produce weak examples. The automatic checks detect a subset of those problems. Source overlap and numerical checks do not establish factual accuracy, entailment or completeness. Read the source excerpts, labels and notes before using a deck in class. Topic-only content is marked as generated, with user changes labeled separately. I verified video metadata. I did not review every statement in the videos. No paid services, account changes, migrations, commits, pushes or deployments were made for this upgrade.
