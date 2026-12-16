# Bigger, better imports: design

Date: 2026-12-16. Status: approved ("Approve it").

## Intent

A learner should be able to build a course from the book, scan or video they have, without hitting a wall. Today the
README lists the walls: 7 MB, 1,000 pages, 400,000 characters, no scans, YouTube only with captions, and "check the
citations". The user asked for these to be fixed.

Found while reading the code:
- Text past 400,000 characters is cut off **without saying so** (`saveMaterial` in `backend/services/materials.ts`).
- YouTube captions came back empty (HTTP 200, 0 bytes) for 4 of 4 captioned videos, fetched the way
  `fetchUrlMaterial` does it. The learner is then told the video has no captions.
- Page references in lessons can already be clicked to read that page. Nothing checks that they are right.

## Goals

- Files up to **100 MB**, **5,000 pages** and **4,000,000 characters** (about ten long books).
- Nothing is ever left out silently: the learner sees what was kept before making the course.
- Scanned pages are read on the app's own server: free, private, with progress.
- YouTube captions work again, and a failure says what really went wrong.
- Every page reference in a new lesson has been checked against that page.
- An installed app gets all of this from a normal update, with no hand edits to its compose.yaml or nginx files.

## Non-goals

- **Transcribing audio and video files.** It needs a new optional service, which updates can't add to an installed
  app's compose.yaml. It gets its own design after this one.
- Downloading video or audio from YouTube. Only captions are fetched.
- Reliable handwriting, formulas or tables from scans. New file types (.pptx, .epub). Several files in one course.
- Rewriting references in lessons that are already written.

## Anti-goals

- A big import makes the app slow or unavailable for others.
- Worse text than today from files that already work.
- A right page reference is removed more than rarely.
- File contents or extracted text in the logs.

## Approaches

1. **Extend what is there (chosen, approved).** The reader service also reads scans (Tesseract, Apache-2.0); the
   backend takes files in pieces and imports in the background. No new container, so updates just work. Cost: the
   reader image grows, and scans use the server's processor.
2. **Send scans to the AI provider.** Better on handwriting and formulas, but it costs money per page, sends private
   books to a third party, and doesn't work with every provider. Not chosen.
3. **Only raise the numbers.** A few lines, but the upload would fail at the 10 MB request limit and the 26 MB limit in
   installed nginx files, and scans and YouTube would stay broken. Not chosen.

## Design

### Uploading

- The browser sends the raw file in pieces of 8 MB, so no proxy limit (the app's own 26 MB, or Cloudflare's) matters.
- Three calls: start (name, size), one per piece, finish. Pieces go to the backend container's temporary folder, under
  a server-made name. The size is checked at the start and again as pieces arrive.
- One unfinished upload per person; leftovers are deleted after an hour, at startup, and when the import ends. A scanned
  file is kept for up to an hour after its import, so **Read again** can work. *(My call, made while planning.)*
- The old single-request call keeps working for pasted text, addresses and open pages from before an update.

### Importing in the background

- Finishing an upload creates the `plan_materials` row at once, in a new state: `reading`, `ready` or `failed`, with
  pages done, pages in all and a message. This needs one migration; existing rows become `ready`.
- It isn't an `ai_jobs` job: those are refused when the daily AI limit is used up, and importing uses no AI.
- The picker asks for the state every 2 seconds and shows, for example:

      Organic Chemistry.pdf
      Reading scanned pages · 212 of 640
      [=========-------------------]   Cancel

- The learner can fill in the rest of the course set-up meanwhile. Creating the course waits for `ready`. Coming back
  to the page shows the import again.
- Reading a file may take 5 minutes instead of 30 seconds, now that nobody's request is waiting on it. The backend
  works on at most two imports at once; others wait their turn. *(My call.)*
- A restart marks unfinished imports `failed`: "The app restarted while reading this. Please add it again."

### Limits, said out loud

- Over 100 MB or 5,000 pages: refused before reading, with the limit named.
- Over 4,000,000 characters: cut at a page end, and the picker says "Kept pages 1 to 3,210 of 4,800. The rest is too
  long for one course." The learner can go on or choose another file.
- Text in the database stays in the same MEDIUMTEXT column (4,000,000 characters fit even at 4 bytes each).
- Word files: only the parts that hold text count towards the unpacked limit (50 MB), so pictures no longer do.

### Planning from a long book

- Planning sees at most 120,000 characters, an even sample. For a ten times longer book that gets thin, so the sample
  now starts with the first 15,000 characters (title, contents) and then spreads over the rest.
- Choosing the passages for each lesson stays as it is.

### Scans

- A page with fewer than 20 characters of real text and at least one picture counts as scanned. Mixed PDFs work: only
  those pages are read as pictures.
- New reader call `POST /ocr`: the PDF once, with the list of pages. It answers one line of JSON per page as it goes.
  Each page is drawn by PDFium at 200 dpi and read by Tesseract through pipes, as the container's disk is read-only.
- It runs in a limited child process like every other read: 60 s a page, and a page that fails is skipped and counted
  ("3 pages could not be read").
- One scan at a time. The reader's memory fits two reads at once, so a running scan takes one of the two places and the
  other always stays free for ordinary files. The picker says when a scan is waiting. *(My call.)*
- Languages shipped: English, Spanish, French, German, Italian and Portuguese. The browser's language is used if it is
  one of these, otherwise English; the picker offers the others with **Read again**.
- Text read from scans is marked as such, and the lesson prompt says it may contain reading errors.

### YouTube

- The backend runs a pinned, checksum-checked `yt-dlp` to fetch captions only. The video id must match
  `[A-Za-z0-9_-]{11}`; no shell, fixed options, no user configuration, 60 s limit. If it needs a JavaScript runtime for
  YouTube, it uses the Node already in the backend image. *(To confirm in check 1.)*
- The learner's language first, then English, then any. Written captions win over automatic ones.
- Three honest messages: no captions; private, removed or age-limited; YouTube refused or changed something. Each
  points to pasting the transcript.
- Captions are an unofficial source and can stop working when YouTube changes. A newer version comes with app updates.

### Checking page references

- After the lesson's existing review step, plain code checks each `p. N` / `pp. N-M` against the material. No AI cost.
- It compares the distinctive words of the sentence with that page. A good match stays. If another page the lesson was
  given matches clearly better, the number is corrected. Otherwise the reference is removed and the sentence stays.
- References to pages that don't exist are always removed. The 1,000-page limits in the page viewer become 5,000.
- If the checker itself fails, the lesson is kept as written.
- The lesson's Sources card says: "Page references were checked against your material. AI can still be wrong."

### Documentation

The README's limits note and the manual are rewritten to match.

## Go or no-go checks, before building the rest

1. **YouTube:** yt-dlp gets captions for at least 3 of 4 public captioned videos from this server. *Not tested yet.* If
   it fails, the YouTube part shrinks to honest messages plus pasting a transcript, and the user is told.
2. **Memory:** a 100 MB, 5,000-page PDF is read inside the reader's present limits (640 MB a read, 1.5 GB in all),
   because updates don't change those in an installed app. If not, the file limit comes down to what fits.
3. **Scans:** at least 95% of words right on clean 300 dpi English pages, and no more than 5 s a page on this PC.
4. **References:** on a test set of right and deliberately wrong ones, at least 90% of the wrong ones are caught and at
   most 5% of the right ones are lost. If not, only impossible page numbers are removed.

## Tests

- Reader: scanned, mixed and damaged PDFs; a page that hangs; the new size limits; ordinary reads during a scan.
- Backend: pieces missing, repeated, too large or from someone else; restart during an import; cutting at a page end;
  each YouTube message (with a stand-in for yt-dlp); the reference checker.
- Browser: progress, cancel, coming back, the "kept pages" message.
- Update: an installed app with its old compose.yaml and nginx file gets a working 100 MB upload.

## Order of work

1. The four checks. 2. Bigger files and background imports. 3. Scans. 4. YouTube. 5. References. 6. Documentation.
One pull request.

## Left to the builder

File and function names, the exact word-matching formula (within check 4), and the look of the progress row within the
app's existing components.
