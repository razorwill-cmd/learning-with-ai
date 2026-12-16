# Bigger, better imports: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Learners can build a course from files up to 100 MB, scanned books and captioned YouTube videos, and page references in new lessons are checked.

**Architecture:** The browser sends a file in 8 MB pieces to the backend's temporary folder. A background importer reads it through the existing reader service and records progress on the `plan_materials` row, which the picker polls. The reader gains `POST /ocr` (PDFium draws a page, Tesseract reads it). Plain code checks page references after the lesson review.

**Tech Stack:** Express 4 / TypeScript, MySQL 8.4, React 19, Rust (edition 2024) with pdfium-render 0.9.7, Tesseract 5 (Debian trixie), yt-dlp.

**Spec:** `docs/superpowers/specs/2026-12-16-bigger-imports-design.md`

## Global Constraints

- File: **100,000,000 bytes**; piece: **8,000,000 bytes**; PDF: **5,000 pages**; text: **4,000,000 characters**; .docx: **2,000 entries**, **50,000,000 bytes** unpacked, counting only text parts.
- Unfinished upload: one per person, deleted after **1 hour**, at startup, and when replaced.
- Reading: **5 minutes** a file; scans **60 s** a page at **200 dpi**; child memory stays **640 MB**, the reader container **1536m**.
- Reader: 2 jobs at once, of which at most 1 is a scan. Backend: at most 2 imports at once.
- Scan languages: `eng spa fra deu ita por`. A scanned page has fewer than **20** characters of text and at least one picture.
- No change to an installed app's `compose.yaml`, `.env` or nginx files may be needed.
- File contents and extracted text are never logged.
- No AI call in importing or in reference checking.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Backend unit tests run with `cd backend && node --require ts-node/register --test services/NAME.test.ts`.

## Review Focus

1. **The lesson is in another language than the book** (or the scan reads badly): words never match, so every reference would be removed. Expected: only references to pages the lesson was not given are touched. Test in Task 7.
2. **Printed page numbers differ from PDF page numbers** (front matter): references use the PDF's own count, as `[Page N]` does. Expected: the page that opens is the page that was checked. Test in Task 7.
3. **The learner presses Create, Cancel or Remove while the file is still being read.** Expected: Create waits; Cancel stops the reader's work and frees its place. Tests in Tasks 3 and 5.
4. **A password-protected PDF, or an empty or renamed file.** Expected: the reader's own message on the picker, never an endless "Reading". Test in Task 3.
5. **Two tabs upload at once.** Expected: the newer upload wins and the older one gets a clear message, with no mixed file. Test in Task 2.

## Files

| File | Responsibility |
|---|---|
| `backend/services/uploads.ts` (new) | Pieces on disk: start, append, finish, clean up |
| `backend/services/imports.ts` (new) | The background importer and its state |
| `backend/services/youtube.ts` (new) | Captions through yt-dlp, and their messages |
| `backend/services/citations.ts` (new) | The page-reference checker |
| `backend/services/materials.ts` | Text limits, cutting at a page end, overview, retrieval |
| `backend/services/reader.ts` | Reader calls, with the new time limits and `/ocr` |
| `backend/fetch-ytdlp.sh` (new) | Pinned, checksum-checked yt-dlp, like `reader/fetch-pdfium.sh` |
| `reader/src/ocr.rs` (new) | Finding scanned pages, drawing them, running Tesseract |
| `frontend/src/components/MaterialPicker.tsx`, `MaterialProgress.tsx` (new) | Sending pieces; progress, cancel, read again |

---

### Task 1: The go or no-go checks

Throwaway scripts in the scratchpad; nothing here ships. Results go in `docs/superpowers/plans/2026-12-16-bigger-imports-checks.md`.

- [ ] **Step 1: YouTube.** Fetch captions for `aircAruvnKk`, `jNQXAC9IVRw`, `dQw4w9WgXcQ` and `kCc8FmEb1nY` with yt-dlp (captions only). Pass: at least 3 give non-empty captions. Record whether `--js-runtimes node` is needed. Fail: Task 6 does only its messages.
- [ ] **Step 2: Memory.** Make a 5,000-page PDF with pictures totalling 95 to 100 MB. Read it with a build whose limits are raised, in a container with `--memory 1536m`. Pass: text of all pages, peak child address space under 640 MB, under 5 minutes. Fail: lower the file limit to the largest size that passes, here and in the spec.
- [ ] **Step 3: Scans.** Render 10 clean English pages with known text at 300 dpi into an image-only PDF; read at 200 dpi with `tesseract stdin stdout -l eng`, `OMP_THREAD_LIMIT=1`. Pass: at least 95% of words right and at most 5 s a page.
- [ ] **Step 4: Write down the results and commit.** Check 4 (references) runs in Task 7, against the real checker.

### Task 2: Uploading in pieces

**Files:** Create `backend/services/uploads.ts`, `backend/services/uploads.test.ts`. Modify `backend/routes/learning.ts` (beside `POST /api/materials`), `backend/server.ts` (startup).

**Interfaces, produces:**
```ts
export const MAX_FILE_BYTES = 100_000_000, PIECE_BYTES = 8_000_000;
export class UploadError extends Error { status: number }
export const startUpload: (userId: string, name: unknown, size: unknown) => Promise<{ id: string; pieceBytes: number }>;
export const addPiece: (userId: string, id: string, index: number, bytes: Buffer) => Promise<{ received: number }>;
export const finishUpload: (userId: string, id: string) => Promise<{ path: string; name: string }>; // the caller now owns the file
export const cleanUploads: (all?: boolean) => Promise<void>; // older than an hour, or every one at startup
```
Routes: `POST /api/materials/uploads {name,size}`, `PUT /api/materials/uploads/:id/:index` with `express.raw({ type: '*/*', limit: '9mb' })`, `POST /api/materials/uploads/:id/finish` (wired in Task 3). Files live in `os.tmpdir()/lwa-uploads/<uuid>`, mode 0600.

- [ ] **Step 1: Write failing tests** in `uploads.test.ts`, each using real temporary files:
  - pieces 0, 1, 2 finish as the same bytes;
  - piece 0 sent again after piece 1 is accepted and changes nothing; piece 2 before piece 1 is refused with 409;
  - size 100,000,001 is refused with 413 and `That file is too large. The limit is 100 MB.`; size 0 with 400 and `That file is empty.`;
  - pieces adding up to more than the stated size are refused with 413; finishing short is refused with 400 and `The upload did not finish. Please try again.`;
  - another user's id gives 404;
  - a second `startUpload` by the same user removes the first; its next piece gives 404 and `That upload was replaced by a newer one.`;
  - `cleanUploads()` removes a file more than an hour old and keeps a newer one.
- [ ] **Step 2: Run them; expect** failure, module not found.
- [ ] **Step 3: Implement.** Writes for one upload are serialised through a promise chain. The start route is limited as `limited('mat:' + userId, 30, MIN15)`; pieces are not.
- [ ] **Step 4: Run them; expect** all pass. Run `npm run types`.
- [ ] **Step 5: Commit** `Uploads: files arrive in pieces, up to 100 MB`.

### Task 3: Importing in the background

**Files:** Create `backend/services/imports.ts`, `imports.test.ts`. Modify `migrations.ts`, `materials.ts`, `materials.test.ts`, `reader.ts`, `reader.test.ts`, `routes/learning.ts`, `server.ts`.

**Interfaces, consumes:** Task 2's `finishUpload`. **Produces:**
```ts
// materials.ts
export const MAX_CHARS = 4_000_000;
export const fitText: (text: string) => { text: string; keptPages?: number }; // keptPages only when it was cut
// imports.ts
export interface ImportState { id: string; name: string; status: 'reading' | 'ready' | 'failed'; chars: number; pages?: number;
  pagesDone?: number; pagesTotal?: number; waiting?: boolean; keptPages?: number; scanned?: number; unread?: number; language?: string; message?: string }
export const startImport: (userId: string, file: { path: string; name: string }, language: string) => Promise<ImportState>;
export const getImport: (userId: string, id: string) => Promise<ImportState | null>;
export const currentImport: (userId: string) => Promise<ImportState | null>; // newest unused upload under a day old
export const removeImport: (userId: string, id: string) => Promise<void>; // also stops the reading
export const recoverImports: () => Promise<void>;
// reader.ts
export const readPdf: (bytes: Buffer, signal?: AbortSignal) => Promise<{ pages: string[]; scanned: number[] }>; // scanned: 1-based; [] from an older reader
```
Routes: `GET /api/materials/current`, `GET /api/materials/:id`, `DELETE /api/materials/:id`.

- [ ] **Step 1: Migration `045-material-imports`.** On `plan_materials`: `status VARCHAR(10) NOT NULL DEFAULT 'ready'`, `message VARCHAR(300) NULL`, `language VARCHAR(8) NULL`, and nullable `INT` `pages`, `pagesDone`, `pagesTotal`, `keptPages`, `scanned`, `unread`. On `plan_lessons`: `referencesChecked TINYINT(1) NOT NULL DEFAULT 0` (Task 7). Each column is added only if missing, as `011-projects` does.
- [ ] **Step 2: Write failing tests.**
  - `fitText`: 4,000,000 characters are untouched, with no `keptPages`; a longer paged text ends at the last whole page that fits and reports its number; a longer text without pages is cut at 4,000,000 at a paragraph break.
  - `overview`: for a 2,000,000-character book the result starts with the first 15,000 characters, holds a passage from the last tenth, and is at most 125,000 characters.
  - Importer, against a stand-in HTTP reader (as in `reader.test.ts`) and a stubbed store: `reading` then `ready`; an encrypted PDF ends `failed` with the reader's message; a renamed `.exe` ends `failed` with `Use a PDF, Word (.docx), text or Markdown file.`; `removeImport` aborts the reader call; a third import reports `waiting` until one of two finishes; the uploaded file is gone afterwards in every case; a 503 `Busy` answer is tried again every 5 s.
- [ ] **Step 3: Run them; expect** failures for the missing names.
- [ ] **Step 4: Implement.** `materials.ts` keeps reading for the old single-request route, with its 7 MB limit and no scans. `ownMaterial` also requires `status = 'ready'`, and answers 409 `Your file is still being read. Please wait for it to finish.` while `reading`. Reader calls time out after 5 minutes 15 seconds. The learner is told when text is cut: `Kept pages 1 to N of M. The rest is too long for one course.`
- [ ] **Step 5: Restart.** `recoverImports` marks `reading` rows `failed` with `The app restarted while reading this. Please add it again.` Call it and `cleanUploads(true)` beside `recoverJobs()` in `server.ts`; run `cleanUploads()` every 15 minutes (`unref`).
- [ ] **Step 6: Run tests and types; expect** pass. **Commit** `Imports run in the background and say what was kept`.

### Task 4: The reader's new limits, and scans

**Files:** Create `reader/src/ocr.rs`. Modify `reader/src/{pdf,zipread,docx,http,child,main,queue,lib}.rs`, `reader/Dockerfile`, `reader/tests/{child,server}.rs`, `tests/reader/run.sh`, `.github/workflows/ci.yml`.

**Interfaces, produces:**
- `POST /pdf` answers `{"pages":["…"],"scanned":[2,5]}`.
- `POST /ocr`: body is one line `{"pages":[2,5],"lang":"eng"}`, a newline, then the PDF. The answer has no `Content-Length`: lines of `{"page":2,"text":"…"}` or `{"page":5,"failed":true}`, then `{"done":true}`. Without the last line it was cut short.

- [ ] **Step 1: Write failing Rust tests.**
  - `pdf`: 5,001 pages gives `That PDF has too many pages (limit is 5000).`; an image-only page is in `scanned`; a blank page and a text page are not.
  - `http`: `/pdf` and `/docx` take 100,000,000 bytes, `/ocr` 100,065,536, `/zip` still 25 MB.
  - `docx`: a file with 60 MB of pictures and a small document reads; 51 MB of `word/document.xml` is refused with the existing message.
  - `server`: an unknown `lang` or a page outside the file gives 400; a page that hangs is `failed` and the next page still comes; while a scan runs a `/pdf` read succeeds and a second `/ocr` gets 503; when the asker hangs up, the child is gone within 5 s.
- [ ] **Step 2: Run** `PDFIUM_DIR=… cargo test --manifest-path reader/Cargo.toml`; **expect** failures.
- [ ] **Step 3: Implement the limits.** `READ_LIMIT` becomes 300 s. `docx_entries` inflates and counts only `word/document.xml`, the one part `docx::text` uses.
- [ ] **Step 4: Implement `/ocr`.** The child (`--one ocr`) draws one page at a time at 200 dpi, longest side at most 4,000 pixels, grey, and pipes it as PGM to `tesseract stdin stdout -l LANG`, with `OMP_THREAD_LIMIT=1` and a 60 s limit. The server forwards lines as they come. If none comes for 75 s or the child dies, the server marks that page failed and starts a new child at the next page; after 3 such restarts in a row it ends the answer without `done`. A scan holds a place in its own one-place queue and one ordinary turn.
- [ ] **Step 5: The image.** Tesseract, its libraries and the six `tessdata_fast` languages are unpacked for the target platform in a stage on the build platform (`apt-get download` + `dpkg -x`), so the arm64 image still runs nothing under emulation. Their licences go in the image. `--smoke` gains a one-page scan.
- [ ] **Step 6: Run** the Rust tests, `tests/reader/run.sh` (extended with a 95 MB PDF and a scan, read-only and with no network) and the arm64 cross-build; **expect** pass. **Commit** `Reader: scanned pages, and files up to 100 MB and 5,000 pages`.

### Task 5: Scans in the importer, and the picker

**Files:** Modify `backend/services/{imports,reader,aiService}.ts` and tests, `routes/learning.ts`, `frontend/src/services/db.ts`, `frontend/src/components/{MaterialPicker,StartPlan}.tsx`. Create `frontend/src/components/MaterialProgress.tsx`, `tests/browser/material-import.spec.mjs`.

**Interfaces, consumes:** Tasks 2 to 4. **Produces:**
```ts
// reader.ts
export const readScans: (bytes: Buffer, pages: number[], lang: string, onPage: (page: number, text: string | null) => void, signal?: AbortSignal) => Promise<void>;
// imports.ts
export const readAgain: (userId: string, id: string, language: string) => Promise<ImportState>; // POST /api/materials/:id/read-again
// db.ts
export const uploadFile: (file: File, onSent: (fraction: number) => void, signal: AbortSignal) => Promise<ImportState>;
```

- [ ] **Step 1: Failing backend tests.** A mixed PDF: only scanned pages are asked for, and the text comes out in page order with its `[Page N]` marks. Progress reaches the row. Two failed pages give `unread: 2`. An answer without `done` ends `failed` with `Reading the scanned pages stopped early. Please try again.` A PDF with no readable text at all ends `failed` with `No text could be read from that file.` `readAgain` with a language outside the six gives 400.
- [ ] **Step 2: Implement.** For a scanned PDF the uploaded file is kept for an hour after the import, for **Read again**; it is deleted sooner if the material is removed or used. *(My call: the spec deletes it at once, which would make Read again impossible.)* Page text starting with a line like `[Page 3]` is indented so it can't pass for a page mark. Scanned pages are marked `(Read from a scan)`, and `materialBlock` adds that such text may hold reading errors.
- [ ] **Step 3: Failing browser test** `material-import.spec.mjs`: a 20 MB PDF uploads and becomes ready; a scanned PDF shows `Reading scanned pages · N of M` and ends with its word count; Cancel returns to the empty picker; reloading brings the import back; Create is disabled with `Waiting for your file to be read` until ready; a cut book shows its `Kept pages` message. Run it; expect failure.
- [ ] **Step 4: Implement the screens.** Pieces are retried 3 times. State is asked for every 2 s. The picker's text becomes `PDF, scanned PDF, Word (.docx), text or Markdown, up to 100 MB`. The progress bar uses the existing `ui/progress` component, and changes are announced politely to screen readers.
- [ ] **Step 5: Run** the browser test at all three sizes, the unit tests and `npm run check`; **expect** pass. **Commit** `Scanned books, with progress, cancel and read again`.

### Task 6: YouTube captions

**Files:** Create `backend/services/youtube.ts`, `youtube.test.ts`, `backend/fetch-ytdlp.sh`. Modify `materials.ts`, `backend/Dockerfile`.

**Interfaces, produces:** `fetchCaptions: (videoId: string, language: string) => Promise<{ title: string; text: string }>`, throwing `MaterialError`.

- [ ] **Step 1: Failing tests** with a stand-in program named by `YTDLP_PATH`: the learner's language is preferred, then English, then any; written beats automatic; repeated rolling lines in automatic captions appear once; `../x` as an id is refused before anything runs; the program is killed at 60 s. Messages:
  - `That video has no captions. Paste its transcript instead.`
  - `That video is private, removed or age-limited. Paste its transcript instead.`
  - `YouTube did not let the app read that video's captions. Try again later, or paste the transcript.`
- [ ] **Step 2: Implement** with `execFile` (no shell), `--ignore-config --no-cache-dir --skip-download`, the video's own address built from the id, output in a new temporary folder that is always removed.
- [ ] **Step 3: The image.** `fetch-ytdlp.sh` takes the pinned version for x64 or arm64 and checks its recorded sha256. The backend image must still start as user `node`.
- [ ] **Step 4: Run** the tests; then, from the built image, fetch captions for the four videos in Task 1; **expect** at least 3. **Commit** `YouTube captions work again`.

### Task 7: Checking page references

**Files:** Create `backend/services/citations.ts`, `citations.test.ts`. Modify `jobs.ts` (after `reviewLesson`), `planService.ts` (`saveContent`, `replaceContent`, and the lesson's fields), `routes/learning.ts` (page limit 5,000), `frontend/src/components/{TextbookProse,LessonView}.tsx`, `frontend/src/types.ts`.

**Interfaces, produces:**
```ts
export interface CheckResult { parts: any[]; kept: number; corrected: number; removed: number }
export const checkReferences: (parts: any[], material: string, given: string) => CheckResult; // given: the excerpt the lesson was written from
```
`saveContent` and `replaceContent` gain a last argument `referencesChecked = false`.

The rule, for each `p. N`, `pp. N-M`, `page N` or `pages N-M` in an `explanation` part, outside code and links:
1. Words are 4 or more letters, lower case, weighted by how rare they are across the book's pages. The score of a page is the weight of the sentence's words found on it, divided by the weight of all the sentence's words. With fewer than 3 such words, the paragraph is used.
2. If the whole lesson shares less than 20% of its distinct words with `given`, words say nothing: keep references to pages in `given`, remove the rest.
3. Otherwise keep if the cited page (any page of a range) scores at least `KEEP`; else change it to the best page in `given` if that scores at least `FIX` and at least 1.5 times the cited page; else remove it, with its brackets and any doubled space.

`KEEP` and `FIX` start at 0.25 and 0.4 and are set by Step 3.

- [ ] **Step 1: Failing tests.** A right reference stays; one pointing at the wrong given page is corrected; page 9,999 is removed and `Cells divide (p. 9999).` becomes `Cells divide.`; a Spanish lesson from an English book keeps its references to given pages; with front matter, the number kept is the one `indexedPage` opens; code parts are untouched; material without pages returns the same parts; a thrown error leaves the lesson as written.
- [ ] **Step 2: Implement; run; expect** pass.
- [ ] **Step 3: Check 4.** Build at least 100 right and 100 deliberately wrong references from public-domain books. Set `KEEP` and `FIX` on one half and measure on the other. Pass: at least 90% of the wrong ones caught, at most 5% of the right ones lost. Fail: only rule 2 applies, always. Record it in the checks file.
- [ ] **Step 4: Screens.** Where `referencesChecked` is set, the Sources card says `Page references were checked against your material. AI can still be wrong.` Citation links work up to page 5,000.
- [ ] **Step 5: Run** unit tests, types, and the lesson browser test. **Commit** `Page references are checked against the book`.

### Task 8: Documentation, and the whole thing together

**Files:** Modify `README.md` (line 69's note and the features list), `docs/MANUAL.md` (the Topic & Source row), `tests/e2e/run.sh` or a new `tests/e2e/imports.py`, `tests/update/run.sh`.

- [ ] **Step 1: Rewrite the README note and manual row** with the new limits, what scans can't do, the caption caveat, and that AI can still be wrong.
- [ ] **Step 2: Update test.** A copy with today's `compose.yaml` and nginx file is updated, then takes a 95 MB upload through nginx.
- [ ] **Step 3: Run everything:** `npm run check`, unit tests, `tests/reader/run.sh`, `tests/browser/run.sh`, `tests/e2e/run.sh`, `tests/update/run.sh`. Report failures as they are.
- [ ] **Step 4: Commit** `Docs: the new import limits`, then review the whole branch before opening the pull request.
