# File reader in Rust: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move PDF, Word and SCORM zip reading out of the backend into an always-on, isolated Rust service, `reader/`.

**Architecture:**
- A std-only HTTP server, the same approach as `tts/src/http.rs`. Each read runs in a child process of the same binary (`--one pdf|docx|zip`) with time, memory and OOM limits.
- PDFium via `pdfium-render`; `zip` and `quick-xml` for Word and SCORM.
- The backend posts the bytes and gets back text or a framed file list. `update.sh` adds the service to existing installs.

**Tech stack:**
- Rust (edition 2024): pdfium-render, zip, quick-xml, serde_json, libc.
- Node/TypeScript backend; Docker Compose; bash update scripts.

**Spec:** `docs/superpowers/specs/2026-12-07-rust-reader-design.md`

## Global Constraints

- Port **8882**; internal network **`files`** (backend only); uid **10003**; read-only; `cap_drop: ALL`; `no-new-privileges`; `mem_limit: 1536m`.
- Limits:
  - **PDF and .docx:** 7 MB in, at most **1000 pages** (PDF).
  - **.docx:** at most **2000 entries** and **25 MB** unpacked.
  - **zip:** 25 MB in, at most **500 entries** and **60 MB** unpacked, enforced while unpacking.
- **Child processes:** a **30 s** time limit, `RLIMIT_AS` **640 MB**, and `oom_score_adj` 1000. At most **2** at once (`READER_JOBS`); **8** may wait (`READER_QUEUE`); a request that waits more than **10 s** gets a 503.
- The backend's `READER_URL` defaults to `http://reader:8882`, with a **45 s** timeout.
- **Messages,** verbatim:
  - `"That PDF has too many pages (limit is 1000)."`
  - `"That PDF could not be read. It may be protected or damaged."`
  - `"That Word file could not be read."`
  - `"That Word file is too large or damaged."`
  - `"That Word file is too large."`
  - `"That Word file expands to too much data. Try a smaller document."`
  - `"That file took too long to read."`
  - `"Busy: try again in a moment."`
  - `"Reading files is unavailable right now. Try again in a minute."`
  - Zip messages copied from `backend/services/scormZip.ts`.
- **Logs:** no file contents and no extracted text, ever.
- **Start line:** `Reader ready on 8882 (pdf, docx, zip; 2 at once, 8 may wait)`.
- **Zip framing:** one line of JSON, `{"files":[{"path":"…","size":N},…]}\n`, then each file's bytes in that order.
- **PDFium:** `bblanchon/pdfium-binaries` tag `chromium/8193`, linux-x64 and linux-arm64, with sha256 recorded in `reader/fetch-pdfium.sh`.
- **Rules carried over:**
  - Rust is the default; commit as `razorwill-cmd <razorwill@icloud.com>` with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never commit `tests/e2e/driver.js`.
  - Use `TMPDIR=/home/william/.cache/learning-with-ai-tests`.
  - Run update.sh on the running copy only with `env -u DB_PASSWORD -u JWT_SECRET -u LWA_TEST_PORT -u COMPOSE_PROFILES -u EXPLAINER_URL -u LWA_TEST_KEY`.
  - Don't touch the podcast-delete session's files: the podcast view and podcast routes.

## Review Focus

1. **A PDF where PDFium returns pages in a different order or merges columns differently from pdf.js.** Expected: course text still reads in order, because the quality corpus includes multi-column pages (Task 1).
2. **A SCORM zip whose stored paths the backend's TypeScript `normalizeZipPath` would map differently from Rust's.** Expected: every file still loads. Both languages run `reader/tests/zip-paths.json` (Task 2 and Task 5).
3. **A child that dies by signal or OOM mid-write, leaving partial output.** Expected: the parent treats a short or invalid result as "could not be read", never a 200 with truncated text or files (Task 3).
4. **An app folder whose compose.yaml has been customised (renamed services, extra networks, comments).** Expected: update.sh adds only the reader block, or stops with nothing changed (Task 6).
5. **The backend starting before the reader is ready, or the reader restarting mid-upload.** Expected: a 503 with the "unavailable" message, not a 500 (Task 5).

---

### Task 1: PDF reading with PDFium, and the quality go/no-go

**Files:**
- Create: `reader/Cargo.toml` (package `lwa-reader`, bin `reader`), `reader/.gitignore`, `reader/src/lib.rs`, `reader/src/pdf.rs`, `reader/fetch-pdfium.sh`.
- Create: `reader/tests/corpus/` (at least 20 PDFs, under 15 MB in total, each openly licensed), `reader/tests/corpus/SOURCES.md` (file, source URL, licence), and `reader/tests/corpus/expected/<name>.pdf.json` (unpdf's pages).
- Create: `reader/tests/make-expected.mjs`, run once in `node:22-bookworm-slim` with `unpdf@2.1.0` and `mammoth@1.13.0`. It writes `expected/*.pdf.json` as `{"pages":[…]}`, using unpdf's `extractText(pdf,{mergePages:false})`, and `expected/*.docx.txt` (used in Task 2).
- Create: `reader/tests/quality.rs`.

**Interfaces:**
- Produces: `pdf::pages(bytes: &[u8]) -> Result<Vec<String>, ReadError>`.
- Produces: `pub enum ReadError { Bad(&'static str), TooBig(&'static str) }` in `lib.rs`. It maps to HTTP 400 and 413, and `message()` returns the exact copy.
- Produces: `pdfium()`, which loads `libpdfium.so` from `PDFIUM_DIR` (default: the binary's own folder).
- Corpus contents: at least one multi-column page, one slide deck, one scanned page with no text, one non-Latin text, and one form. Include an encrypted PDF and a 1001-page PDF made with a script, if under the size cap; otherwise generate them in the test.

- [ ] **Step 1: Gather the corpus and expected text.** Record each file's source and licence in SOURCES.md. Run `make-expected.mjs`.
- [ ] **Step 2: Write `tests/quality.rs`.** For each corpus PDF it compares `pages()` with the expected pages:
  - the page count is equal;
  - word recall (words lower-cased and split on non-alphanumerics, as a multiset) is at least **0.98** across the corpus;
  - no page has recall under **0.9**, unless it is listed in `tests/corpus/KNOWN.md` with a reason.

  It prints a table of per-file recall. Also add unit tests:
  - `too_many_pages` (1001 pages) gives `Bad("That PDF has too many pages (limit is 1000).")`;
  - `encrypted` and `garbage` give `Bad("That PDF could not be read. It may be protected or damaged.")`;
  - `scanned_page_is_empty_text`.
- [ ] **Step 3: Run them.** Expected: FAIL (pdf.rs not written).
- [ ] **Step 4: Implement `pdf::pages`** with pdfium-render: load from bytes, check the page count first, then each page's `text().all()`. Write `fetch-pdfium.sh ARCH DIR` (curl plus a sha256 check) and a cargo helper script in the plan workspace, like the voices' `cargo.sh`, with PDFium fetched into a volume.
- [ ] **Step 5: Run them.** Expected: PASS. Record the recall table and the time for the largest PDF next to unpdf's time (measured with `make-expected.mjs --time`) in the ledger.
- [ ] **GO/NO-GO:** if recall is below 0.98, or any unexplained page is below 0.9, **stop and report the table to the user.** Don't continue to Task 2.
- [ ] **Step 6: Commit:** "File reader: PDF text with PDFium, checked against today's reader".

### Task 2: Word text and SCORM zip reading

**Files:**
- Create: `reader/src/zipread.rs`, `reader/src/docx.rs`, `reader/src/paths.rs`, `reader/src/frame.rs`.
- Create: `reader/tests/zip-paths.json`, a table of `{"raw": "...", "out": "..." | null}`. It holds every case from `backend/services/scormZip.test.ts` plus backslashes, `./`, `..`, NUL, `__MACOSX/x`, `.DS_Store`, 600-character names and leading `/`.
- Create: `reader/tests/corpus/*.docx` (at least 10, openly licensed or made for the test), with `expected/*.docx.txt` from Task 1's script.
- Test: unit tests in each file, plus `reader/tests/docx_quality.rs`.

**Interfaces:**
- Produces: `paths::normalize(raw: &str) -> Option<String>`, identical in result to TypeScript `normalizeZipPath`.
- Produces: `zipread::entries(bytes: &[u8], limits: Limits) -> Result<Vec<(String, Vec<u8>)>, ReadError>`, where `Limits { max_entries: usize, max_unpacked: u64 }`. It applies the size limit while inflating, never trusting header sizes. Stored and deflate only; other methods are skipped.
- Produces: `docx::text(bytes: &[u8]) -> Result<String, ReadError>`: `zipread` with 2000 entries and 25 MB, then `word/document.xml` read in order. Each `w:t` is text, `w:tab` a tab, `w:br` and `w:cr` a newline; each `w:p` ends with `\n\n`, matching mammoth's raw text.
- Produces: `zipread::scorm(bytes) -> Result<Vec<(String, Vec<u8>)>, ReadError>`, with 500 entries and 60 MB, paths through `normalize`, and dropped entries skipped.
- Produces: `frame::write(files: &[(String, Vec<u8>)], out: &mut impl Write)` and `frame::read(bytes: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String>` (used by tests and the parent's checks).

- [ ] **Step 1: Write the failing tests:**
  - `paths_match_table` reads `zip-paths.json`;
  - `zip_bomb_413` uses a 10 MB-of-zeros entry whose header claims 100 bytes, under a 1 MB limit, and expects `TooBig`;
  - `entries_over_limit` (501);
  - `stored_and_deflate`;
  - `unknown_method_skipped`;
  - `docx_quality`: text equal to `expected/*.docx.txt` after collapsing whitespace, or listed in KNOWN.md;
  - `docx_too_many_entries`, `docx_expands_too_much`, and `docx_not_a_zip` (`Bad("That Word file could not be read.")`);
  - `frame_round_trip`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** with the `zip` crate (reading each entry through `take(left + 1)`) and `quick-xml`.
- [ ] **Step 4: Run them.** Expected: PASS. Clippy `-D warnings` is clean.
- [ ] **Step 5: Commit:** "File reader: Word text and SCORM zip reading".

### Task 3: One child process per read

**Files:**
- Create: `reader/src/child.rs`.
- Test: `reader/tests/child.rs`.

**Interfaces:**
- Produces: `child::run(kind: Kind, bytes: &[u8], limit: Duration) -> Result<Vec<u8>, ReadError>`, where `enum Kind { Pdf, Docx, Zip }`. It spawns `current_exe()` with `--one <kind>`, and in `pre_exec` sets `RLIMIT_AS` to 640 MB, writes `1000` to `/proc/self/oom_score_adj`, and calls `setsid`. It writes the bytes on a thread and reads stdout. When the limit passes it kills the process group with `"That file took too long to read."`.
- **Child protocol:** exit 0 with a result on stdout means success. Exit 3 means stdout is `400 <message>` or `413 <message>`. Any other exit, signal, empty or invalid output gives that kind's "could not be read" message. For zip, the output must pass `frame::read`; for pdf and docx it must be valid JSON. Never trust a partial result.
- Produces: `main --one <kind>`, which reads stdin to the end, runs `pdf::pages`, `docx::text` or `zipread::scorm`, and writes JSON (`{"pages":[…]}` or `{"text":"…"}`) or a frame.
- A test-only hook: the env var `READER_TEST_MISBEHAVE=hang|crash|oom|partial`, honoured only by debug builds (`cfg(debug_assertions)`), so `tests/child.rs` runs with plain `cargo test`, not `--release`.

- [ ] **Step 1: Write the failing tests:**
  - `hang_is_killed_at_limit` (limit 1 s; returns the too-long error within 3 s, and no child is left over);
  - `crash_is_could_not_read`;
  - `oom_is_refused` (allocates 1 GB and is refused);
  - `partial_output_is_rejected`;
  - `good_pdf_round_trip`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit:** "File reader: each read in its own limited process".

### Task 4: HTTP server, queue, image, service test, CI and publishing

**Files:**
- Create: `reader/src/http.rs`. Adapted from `tts/src/http.rs`, with `MAX_BODY` set per path: 7 MB for `/pdf` and `/docx`, 25 MB for `/zip`.
- Create: `reader/src/main.rs`, `reader/Dockerfile`, `reader/.dockerignore`, `tests/reader/run.sh`.
- Modify: `.github/workflows/ci.yml` (a `reader` job: cargo test with PDFium fetched, plus `docker build ./reader`) and `.github/workflows/publish.yml` (`service: [backend, frontend, reader]`; if the arm64 build under QEMU takes over 30 min, cross-compile in the Dockerfile with `--platform=$BUILDPLATFORM` and record a ruling).

**Interfaces:**
- **Routes:**
  - `POST /pdf` → 200 `application/json` `{"pages":[…]}`;
  - `POST /docx` → 200 `{"text":"…"}`;
  - `POST /zip` → 200 `application/octet-stream` frame;
  - `GET /health` → `{"ok":true}`.
  - Errors are `{"message":…}` with status 400, 413 or 503; 404 is `"Not found."`.
- **Queue:**
  - an admission counter with an RAII guard;
  - a semaphore of `READER_JOBS` (2) for running children;
  - a request waiting more than 10 s gets 503 `"Busy: try again in a moment."`;
  - the `gone` check before starting the child.
- `reader --smoke` reads three small files built in with `include_bytes!` (a 2-page PDF, a .docx and a zip from the corpus) and exits 0.
- **Image:**
  - build stage `rust:1-trixie`, running `cargo test --release --locked` with PDFium fetched for `TARGETARCH`;
  - runtime `debian:trixie-slim`, with `/opt/reader/{reader,libpdfium.so}`;
  - user 10003; `RUN /opt/reader/reader --smoke`; `EXPOSE 8882`; `CMD ["/opt/reader/reader"]`.

- [ ] **Step 1: Write `tests/reader/run.sh`,** in the style of `tests/tts/run.sh`, with requests from a `python:3.12-slim` helper on `--network container:`. It checks:
  - the image builds;
  - it runs with no network, read-only and non-root;
  - each endpoint works on a corpus file;
  - hostile files get their exact messages: a zip bomb (413), a 1001-page PDF, an encrypted PDF, garbage, a truncated body, and a missing Content-Length;
  - with `READER_JOBS=1 READER_QUEUE=1` and a slow 1000-page PDF running, a third request is refused with 503 and `/health` still answers;
  - the logs contain no corpus text (grep for a known phrase).

  Also unit tests in `http.rs`, reusing the voices tests for content length, too long and slow client.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** `main.rs`, `http.rs` and the Dockerfile.
- [ ] **Step 4: Run them.** Expected: all PASS. Shellcheck is clean. Record the image size.
- [ ] **Step 5: Commit:** "File reader: the service, its image and checks".

### Task 5: The backend uses the reader

**Files:**
- Create: `backend/services/reader.ts`.
- Modify: `backend/services/materials.ts` (PDF and .docx go through the reader; delete `checkDocxZip`, the unpdf and mammoth imports, and the page tagging stays) and `backend/services/scormPlayer.ts` (`uploadScormPackage` uses `readZip`).
- Modify: `backend/services/scormZip.ts` (keep only `normalizeZipPath`) and `backend/package.json` / `package-lock.json` (remove unpdf and mammoth).
- Delete: `backend/unpdf.d.ts`.
- Modify: `backend/services/scormZip.test.ts` (run `reader/tests/zip-paths.json` against TypeScript `normalizeZipPath`).
- Modify: `compose.yaml` (add the `reader` service, the `files` network, and `files` plus `READER_URL` on the backend, with `depends_on: [db, reader]`), README (stack table about 60 MB and a line on the reader), and `.env.example` if it lists backend URLs.

**Interfaces:**
- Produces, in `reader.ts`:
  - `readPdf(bytes: Buffer): Promise<string[]>`;
  - `readDocx(bytes: Buffer): Promise<string>`;
  - `readZip(bytes: Buffer): Promise<{ filePath: string; data: Buffer }[]>`;
  - `class ReaderError extends Error { status: number }`. The reader's 400, 413 and 503 pass through with its message; fetch failure, timeout or any other status becomes `503 "Reading files is unavailable right now. Try again in a minute."`.
- `materials.ts` converts `ReaderError` to `MaterialError(status, message)`. The SCORM route already passes `e.status` and `e.message` through.

- [ ] **Step 1: Write the failing tests:**
  - `backend/services/reader.test.ts`, against a stub HTTP server started in the test: success shapes, a 400 passing through, a closed port giving 503 unavailable, and a stub that sleeps past a 200 ms test timeout giving 503;
  - the zip-paths table in `scormZip.test.ts`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Then run types and lint, the backend tests, and the browser suite (`bash tests/browser/run.sh`) with the reader in its compose.
- [ ] **Step 4: Run all of it.** Expected: PASS. Upload a corpus PDF, a .docx and the sample SCORM package through a local test copy and check the course text and SCORM launch.
- [ ] **Step 5: Measure.** On a test copy: time a 300+ page PDF upload, and during it time `GET /api` repeatedly. Record both before (main) and after in the ledger.
- [ ] **Step 6: Commit:** "Backend: PDF, Word and SCORM reading go through the reader".

### Task 6: update.sh adds the reader to existing installs

**Files:**
- Modify: `scripts/update-lib.sh`. Make `SERVICES=(backend frontend reader)`. Have `read_images` treat a missing `reader` container as "new" rather than "not running", by recording `NEW_reader=1`. Add `add_reader_to_compose`.
- Modify: `scripts/update.sh` (call it before the switch, and print what it added), `scripts/rollback.sh` (when the version being left added the reader, restore the backed-up compose.yaml and `dca rm -sf reader`), and `tests/update/run.sh` (new sections).

**Interfaces:**
- Produces: `add_reader_to_compose FILE BACKUP_DIR`. It returns 0 having added, 0 with "already there" when a `reader:` service exists, or 1 with nothing changed. It works with `docker compose config` and a YAML-aware edit inside a throwaway `mikefarah/yq` container (pinned by digest):
  - adds `services.reader` with image `<project base>-reader:latest`, using the same naming as the folder's backend image;
  - adds `networks.files` with `internal: true`;
  - appends `files` to `services.backend.networks`;
  - sets `services.backend.environment.READER_URL`.

  It validates with `docker compose -f TMP config -q`, then moves the result into place, keeping the backup as `$BACKUP_DIR/compose.yaml.before-reader-<stamp>`. Any failure leaves the file as it was and prints the lines to add by hand.

- [ ] **Step 1: Write the failing tests** in `tests/update/run.sh`:
  - (f) an app folder from before the reader: the update adds it, the app works (a PDF upload succeeds through `/api/materials`), the backup exists, and rollback restores the old compose.yaml and leaves no reader running;
  - (f2) a folder that already has a reader: the file is byte-for-byte unchanged;
  - (f3) a compose.yaml with the backend service renamed: it stops before switching, nothing has changed, and it prints the manual lines;
  - (f4) a compose.yaml with comments and an extra network: the comments outside the edited keys survive and the extra network is untouched.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the whole update suite and shellcheck.** Expected: all PASS.
- [ ] **Step 5: Commit:** "update.sh adds the file reader to existing installs".

### Task 7: Review, merge, live switch

- [ ] **Step 1: Final whole-branch review** by a fresh reviewer, then one fix pass.
- [ ] **Step 2: Merge and push,** and check CI and the publish workflow are green, including the arm64 reader image.
- [ ] **Step 3: Update the running copy** with the env isolation:
  - update.sh adds the reader to `~/learning-with-ai/compose.yaml`, with a backup;
  - check `/health` on the reader through the backend, upload a PDF and a .docx as a test user on a test copy, and check SCORM packages still launch on live;
  - check the backend's memory before and after.
