# File reader in Rust: design

Date: 2026-12-07. Status: approach approved ("ok go ahead"); compose question answered ("Update adds it"); awaiting approval of this document.

## Intent

Today the backend reads untrusted files itself, inside its own Node process:
- **PDFs** with unpdf (pdf.js), and **Word (.docx)** with mammoth. Both run when a learner adds their own material to build a course from (`backend/services/materials.ts`).
- **SCORM .zip packages** with a hand-written unzipper (`backend/services/scormZip.ts`). This runs when an admin uploads a course package (`scormPlayer.ts`, `POST /api/admin/scorm/upload`).

The user wants this reading moved into Rust because **Rust is safer and faster**. In this app, "safer" means a hostile or broken file can't take the backend down, eat its memory, or stall everyone else's requests. As far as can be told, unpdf runs pdf.js on the backend's single thread, so reading a big PDF holds up every other request. "Faster" means PDFs read at least as fast as now; Word and SCORM are already quick.

## Goals

- One small Rust service, `reader/`, does all three jobs. The backend sends it the file's bytes and gets back plain results.
- **It is always on.** Unlike voices, depth and the explainer, uploads need it, so it's part of the normal install and isn't a profile or an extra.
- **A bad file only hurts its own read.** Each file is read in its own short-lived child process with a time limit and a memory limit. A crash, hang or blow-up kills that child, and the request gets a clear error. The service and the backend carry on.
- **The text is as good as today's.** PDF text must not get worse than pdf.js on real-world PDFs, and Word text must match mammoth's raw text.
- **The limits and messages are the same as today,** so learners and admins see no change except more steadiness.
- unpdf, mammoth and the zip extractor leave the backend.

## Non-goals

- No change to what happens after reading. Passage matching, course planning, how SCORM files are stored (`scorm_files` rows) and the SCORM player all stay as they are.
- `parseManifest` (finding the SCORM title, version and launch file) stays in the backend. It works on text the reader returns.
- No new file types (no .doc, .pptx, OCR of scanned PDFs). Scanned PDFs keep returning no text, as now.
- URL and YouTube material are untouched.

## Anti-goals

These would make this a failure even if it technically works:
- Lost or garbled text from learners' PDFs compared with today. The AI builds courses from this text.
- Uploads breaking on installs that had been working, for example because the new service isn't running after an update.
- Any file's contents showing up in the logs.

## Approaches considered

- **A. An always-on Rust reader service, with PDFium for PDFs.** This is the one the user picked ("ok go ahead"). The isolation is real: the service is a separate container with no network access, and each read runs in its own process. PDFium is Chrome's PDF engine (BSD/Apache licences); its text quality is on a par with pdf.js. Cost: a third always-running app container. PDFium is C++, linked as a prebuilt library, the way ort links ONNX Runtime.
- **B. The same service, but optional, with today's readers as a fallback.** Rejected: two sets of readers to maintain, and the fallback keeps the risk being removed.
- **C. Rust inside the backend as a Node add-on (napi-rs).** Rejected: a crash in the reader would still take the backend down, losing most of the safety. It also complicates the backend's amd64/arm64 builds.
- Within A, **a pure-Rust PDF reader instead of PDFium** (pdf-extract/lopdf): rejected, because it is noticeably weaker on messy fonts and encodings, which means lost text.

## Design

### The service (`reader/`, Rust, edition 2024)

- **Network and user.** Plain HTTP on port **8882**, on a new internal Docker network `files` that only the backend joins. It has no outside network access, runs read-only as a non-root user (uid 10003), with `cap_drop: ALL`, `no-new-privileges` and a container memory limit of 1.5 GB. *(My call: room for 2 children at 640 MB each plus the server.)*
- **Endpoints.** Every body is the raw file bytes, with `Content-Length` required.
  - `POST /pdf`: at most 7 MB. Returns `{"pages": ["text of page 1", …]}`, one string per page, empty for pages with no text. The backend keeps adding the `[Page N]` tags and the page count, as now. More than **1000 pages** gives `400 "That PDF has too many pages (limit is 1000)."`. Encrypted or unreadable gives `400 "That PDF could not be read. It may be protected or damaged."`.
  - `POST /docx`: at most 7 MB. Returns `{"text": "…"}`, raw text in reading order like mammoth's `extractRawText`. Paragraphs end with a blank line, table cells and rows are separated, and tabs and line breaks are kept. The zip limits are the same as today: at most **2000 entries** and **25 MB** unpacked, with each size enforced while unpacking (not trusted from headers). Messages are copied from `materials.ts`.
  - `POST /zip` (SCORM): at most 25 MB. Today's rules are copied from `scormZip.ts`:
    - at most **500 entries** and **60 MB** unpacked, enforced while unpacking;
    - stored and deflate only, with other methods skipped;
    - paths normalized the same way (no `..`, no absolute paths, no NUL, `__MACOSX/` and `.DS_Store` dropped, at most 500 characters);
    - the same messages and statuses (400, 413).

    It returns the files with **simple framing**: first one line of JSON, `{"files":[{"path":"…","size":N},…]}\n`, then each file's bytes back to back in that order. This avoids inflating 60 MB by a third as base64.
  - `GET /health`: returns `{"ok":true}`.
- **One child process per read.** The server re-runs its own binary as `reader --one pdf|docx|zip`. It pipes in the bytes and reads the result back. The child has:
  - a **30 s** time limit (killed after that: `400 "That file took too long to read."`);
  - an address-space limit (`RLIMIT_AS`, 640 MB) and `oom_score_adj` raised, so if memory runs out the child is killed, never the server. Running out gives the same message as "too large or damaged" for that type.

  A crash (signal) or any other failure in the child gives that type's "could not be read" message. PDFium isn't thread-safe, so a process per read also makes concurrent reads safe.
- **Queue.** At most 2 reads at once (`READER_JOBS`). Up to 8 more wait (`READER_QUEUE`); beyond that, or after waiting **10 s** for a turn, it returns `503 "Busy: try again in a moment."`. *(My call: no request can wait longer than the backend's timeout allows.)* If the asker has gone by the time a read would start, the read is skipped (the same check as the voices service).
- **Logs.** No file contents and no extracted text are ever logged. Errors are logged by kind only.
- **Start line:** `Reader ready on 8882 (pdf, docx, zip; 2 at once, 8 may wait)`.
- **`--smoke`:** reads a small PDF, .docx and zip built into the binary, and exits 0. It runs while the image is built.

### PDFium

- `pdfium-render` (MIT/Apache), loading `libpdfium.so` from **bblanchon/pdfium-binaries**, pinned to a release tag (currently `chromium/8193`) with a recorded sha256 for each of linux-x64 and linux-arm64. It is fetched and checked while the image is built, like the voice model. The library sits beside the binary, which is run by its full path.
- Text comes from each page's text in reading order (PDFium's text page).

### The image

- `rust:1-trixie` build stage (tests run here), a fetch stage for PDFium, and a `debian:trixie-slim` runtime.
- Built for amd64 and arm64, like the rest of the app.
- `RUN reader --smoke` at the end; `CMD ["/opt/reader/reader"]`.

### The backend

- **New setting:** `READER_URL`, default `http://reader:8882`.
- **`materials.ts`:** for PDF and .docx it posts the bytes to the reader and maps errors to `MaterialError` with the reader's message. If the reader can't be reached: `503 "Reading files is unavailable right now. Try again in a minute."`. Text files and pasted text stay in the backend.
- **`scormPlayer.ts`:** `uploadScormPackage` gets the file list from the reader instead of `extractZip`. Everything after that is unchanged.
- **Removed:** unpdf, mammoth, `unpdf.d.ts`, `checkDocxZip` and `extractZip`.
- **`normalizeZipPath` stays in TypeScript as well,** because `getScormFile` uses it to look up stored files. The Rust copy must give identical results: both languages run the same table of test cases (one shared file under `reader/tests/`). *(My call.)*
- **Timeouts:** each call to the reader has a 45 s timeout (10 s waiting plus 30 s reading, plus margin). If it still times out, the learner gets the 503 message above.

### Publishing and CI *(my call: needed, since the published backend can't read files without it)*

- `publish.yml` publishes `learning-with-ai-reader` for amd64 and arm64, like the backend and frontend. The arm64 build should cross-compile rather than build under emulation, if emulation is too slow; how is left to the builder.
- `ci.yml` runs the reader's `cargo test` and builds its image.

### Compose, install, update

- `compose.yaml` gets the `reader` service with no profile, the `files` network, and the backend on `files` with `READER_URL`. The backend `depends_on` the reader.
- install.sh: there's no question to ask, because it is always installed. The size note in the README stack table is about 60 MB.
- **`scripts/update.sh` treats `reader` as a core service.** It builds and switches it alongside the backend, so the backend never runs without it. On the first update, before there is a reader container, it is treated as missing-but-expected, not as "the app is not running".
- **The update adds the reader to the app folder's compose.yaml** *(the user's choice: "Update adds it")*. This is the one exception to update.sh never editing that file. When the app folder's compose.yaml has no `reader` service, update.sh:
  - saves a dated backup beside the other backups;
  - adds the `reader` service (with the image name that folder uses), the `files` network, and `files` plus `READER_URL` on the backend;
  - checks the result with `docker compose config -q`, and stops with nothing changed if the check fails;
  - says what it added.

  It never changes anything else in the file, and a folder that already has a reader is left alone. rollback.sh restores the backed-up compose.yaml when it rolls back past the version that added the reader, and stops the reader. The update tests cover: a folder without a reader (it gets added, the app works, and rollback restores the file), a folder that already has one (untouched), and a compose.yaml the edit can't safely understand (it stops with nothing changed and says what to add by hand).
- **The running copy (~/learning-with-ai)** gets the reader this same way, on its next update.

## Tests (what "done" means)

- **Rust unit tests:**
  - path normalization (today's cases);
  - zip limits: a zip bomb, lying headers, 501 entries, stored and deflate;
  - .docx text from small built-in samples;
  - the framing format;
  - HTTP parsing, reusing the voices service's tested `http.rs` approach.
- **Isolation tests:**
  - a child that is made to hang is killed at the time limit, and the server answers the next request;
  - a child that is made to crash gives the "could not be read" message;
  - a read that allocates past the limit is refused.
- **Text quality comes first, as a go/no-go check before the rest is built** *(my call)*. If PDFium misses the bar, the builder stops and comes back to the user with the numbers rather than shipping or switching readers.
- **The corpus is openly licensed** (public-domain government documents, CC-BY papers and the like), so it can be committed. Its sources and licences are listed in `reader/tests/corpus/SOURCES.md`, and it stays under 15 MB. The user's own PDFs can be run through the same check locally, uncommitted. *(My call.)*
- **Text quality, against today's readers:** a corpus of at least 20 real PDFs (papers, slides exported to PDF, a scanned page, a multi-column page, non-Latin text, a form) and at least 10 .docx files, kept under `reader/tests/corpus/` with recorded expected text made with today's unpdf and mammoth.
  - PDFs: the same page count; per-page word recall against pdf.js of at least 0.98 overall, with no page below 0.9 unless written down as a known difference.
  - .docx: the text is identical to mammoth's raw text after whitespace normalization, or each difference is written down.
- **A service test (`tests/reader/run.sh`)** like `tests/tts/run.sh`:
  - the image builds and runs with no network, read-only and non-root;
  - each endpoint works;
  - hostile files (zip bomb, a 2000-page PDF, an encrypted PDF, garbage bytes, a truncated body) get their messages;
  - a full queue gets a 503;
  - other requests are answered while a slow read runs.
- **Backend:** materials and SCORM upload tests run against a real reader container. The browser suite's material upload still passes.
- **Speed:** time a large PDF (300+ pages) in today's reader and in the new one, and check that other backend requests no longer stall during it. Record the numbers.

## Left to the builder

- The exact Rust crates for zip and XML (`zip` and `quick-xml` are the obvious picks) and for the process limits.
- The .docx text rules in detail (headers, footers, footnotes: match what mammoth's raw text does).
- How the parent and child exchange errors, as long as no text reaches a log.
