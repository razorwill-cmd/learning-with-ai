# Verifiable Transcript Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members issue professional, printable transcripts from Settings, each a frozen snapshot with a public verify link they can withdraw.

**Architecture:** A backend service (`transcripts.ts`) builds a snapshot from the same per-user plan data the app shows (`getPlansForUser`) plus quiz attempts, pass dates, projects, review and activity, and stores it as JSON with a random code — the certificates pattern. One React page renders a transcript for both the public link and the owner (owner gets Copy link / Withdraw); Settings gets a Transcript panel and an issue page. Print CSS makes it black-on-white.

**Tech Stack:** Express + mysql2 + zod (backend), React + react-router + Tailwind (frontend), tests in `tests/security.py` (Python, HTTP) and `tests/e2e/driver.js` (browser click-through against the Docker test stack with the fake AI).

**Spec:** `docs/superpowers/specs/2026-11-29-transcript-design.md`

## Global Constraints

- No AI calls anywhere in this feature.
- Public responses contain only snapshot fields: never email, userId, planId, moduleId.
- Code: 12-char `crypto.randomBytes(9).toString('base64url')`; lookup rejects anything not `^[\w-]{8,32}$`. Display as `TR-xxxx-xxxx-xxxx` (code split 4/4/4).
- Quiz average = mean best score over passed modules (as `quizAverage` in `frontend/src/lib/progress.ts`); course "% complete" = `planPercent` (module-weighted, unpassed module capped at 0.9 of its lesson ratio). Backend copies must say "mirrors frontend/src/lib/progress.ts".
- "Date passed" comes only from the new `quiz_progress.passedAt`; never print `updatedAt` as a pass date; NULL ⇒ "Passed" with no date.
- Study habits line (review answered and % correct, study days, best streak, learning since) is labelled "across all learning".
- Issue rate limit: 20 per member per day (use the existing in-memory `limited()` with key `transcript:<userId>`).
- Copy (exact): public banner "Verified record — issued by Learning with AI on {date}"; not found "No transcript has this code. It may have been withdrawn by its owner."; removed certificate "Certificate since removed by its owner"; footer "Scores are each module quiz's best attempt."
- Tests run in Docker (no Node on this machine). Type check: `docker run --rm -v "$PWD":/w -w /w node:22 sh -c "npm ci --silent && (cd frontend && npm ci --silent) && (cd backend && npm ci --silent) && npm run check"`. Full suite: `tests/e2e/run.sh` (with the browser override from Task 1).

## Review Focus

1. **Member with no progress at all** opens Settings → Transcript. Expected: "Issue transcript" explains there's nothing to put on one yet, no empty document. → Task 3 e2e step `transcript needs progress` (fresh account).
2. **Course title or member name with HTML/markdown** (`<img onerror>`, `**x**`). Expected: shown literally on member and public pages. → Task 2 security test `transcript_escapes_html` (API returns raw text) + Task 3 e2e step `transcript shows names literally`.
3. **Collaborator's transcript**: a member who joined someone else's course. Expected: their own scores in that course, not the owner's. → Task 2 security test `collaborator_gets_own_scores`.
4. **Very long course (12+ modules) printed.** Expected: rows never split across pages; header/footer on each page. → Task 3 print CSS (`break-inside: avoid` on rows, `thead` repeat) checked in the e2e step `print styles applied` (computed style on the table rows under `@media print` emulation is not available, so assert the stylesheet contains the rules).
5. **Withdrawn while someone has the page open / cached.** Expected: refreshing shows not found; the API never serves it again. → Task 2 security test `withdrawn_is_gone`.

---

### Task 1: Test harness runs on this machine

**Files:** Modify `tests/e2e/run.sh` (browser command).

- [ ] **Step 1:** Replace the hard-coded `google-chrome-stable` with `"${CHROME:-google-chrome-stable}"`. Document `CHROME=brave-browser` in the script header comment.
- [ ] **Step 2:** Run the existing suite: `CHROME=brave-browser tests/e2e/run.sh`. Expected: exits 0 with `DONE` and no `FAIL`. If headless Brave hangs on the user's session bus, run it as `CHROME="backdesk run -- brave-browser"` (backdesk's isolated session) and record which worked.
- [ ] **Step 3:** Run the type check command from Global Constraints. Expected: exit 0.
- [ ] **Step 4: Commit** `test: allow choosing the browser for the e2e run`.

### Task 2: Backend — pass dates, transcript service and API

**Files:** Modify `backend/services/migrations.ts` (new migration `015-transcripts`), `backend/services/planService.ts` (`gradeQuiz`), `backend/server.ts` (routes); Create `backend/services/transcripts.ts`; Test `tests/security.py`.

**Interfaces (produces):**
- Migration `015-transcripts`: `ALTER TABLE quiz_progress ADD COLUMN passedAt BIGINT NULL`; `CREATE TABLE transcripts (code VARCHAR(32) PRIMARY KEY, userId VARCHAR(255) NOT NULL, issuedAt BIGINT NOT NULL, data JSON NOT NULL, INDEX idx_tr_user (userId, issuedAt), FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE)`.
- `gradeQuiz`: on a passing attempt set `passedAt = COALESCE(passedAt, now)`.
- `transcripts.ts`:
  - `interface TranscriptData { name: string; issuedAt: number; learningSince: number | null; summary: { courses: number; completed: number; lessonsFinished: number; modulesPassed: number; modulesTotal: number; quizAverage: number | null; projects: number }; habits: { reviewAnswered: number; reviewCorrectPct: number | null; studyDays: number; bestStreak: number }; courses: TranscriptCourse[] }`
  - `interface TranscriptCourse { title: string; status: 'completed' | 'in_progress'; percent: number; quizAverage: number | null; certificate: string | null; projects: { count: number; latest: number | null }; modules: { n: number; title: string; started: boolean; bestScore: number | null; attempts: number; passed: boolean; passedAt: number | null; lessonsDone: number; lessonsTotal: number }[] }`
  - `eligibleCourses(userId): Promise<{ id: string; title: string; percent: number }[]>` — member's plans (owner or collaborator) with any finished lesson or quiz attempt.
  - `buildSnapshot(userId, planIds: string[]): Promise<TranscriptData>` — throws 400 "Choose at least one course." if empty; 403 "You can only include your own courses." if any id isn't the member's.
  - `issueTranscript(userId, planIds): Promise<{ code: string; issuedAt: number }>`; `listTranscripts(userId): Promise<{ code: string; issuedAt: number; courses: number }[]>`; `withdrawTranscript(userId, code): Promise<boolean>`; `lookupTranscript(code): Promise<{ code: string; issuedAt: number; data: TranscriptData; certificatesLive: Record<string, boolean> } | null>`.
- Routes: `GET /api/transcripts/courses` (auth), `POST /api/transcripts` body `{ planIds: string[] }` (auth, zod, rate limit) → 201 `{code, issuedAt}`, `GET /api/transcripts` (auth), `DELETE /api/transcripts/:code` (auth; 404 if not the caller's) → 204, `GET /api/transcripts/:code` (public) → 200 or 404 with the not-found copy.

- [ ] **Step 1: Failing tests in `tests/security.py`** (use the file's `r`, `ck`, `course` helpers; create users, pass a module quiz via the fake AI flow the file already uses):
  `transcript_requires_auth` (POST/GET list/DELETE without token → 401); `transcript_rejects_foreign_course` (other user's planId → 403); `transcript_rejects_empty` (`[]` → 400); `transcript_public_has_no_ids` (public JSON text contains no email, no userId, no `plan-`/`mod-` ids); `transcript_bad_code_404` (`../x`, `zzz`, 12 random chars → 404); `withdrawn_is_gone` (withdraw → public 404, list no longer shows it); `other_user_cannot_withdraw` (→ 404, still public 200); `snapshot_is_frozen` (issue, pass another module, public data unchanged); `pass_date_set_once` (pass, retake and pass again → `passedAt` in a new transcript equals the first pass); `collaborator_gets_own_scores` (collaborator with no attempts → their transcript shows `bestScore: null`, not the owner's); `transcript_escapes_html` (course title `<img src=x onerror=alert(1)>` round-trips as plain text in JSON); `transcript_rate_limited` (21st issue in a day → 429).
- [ ] **Step 2:** Run `CHROME=… tests/e2e/run.sh` (security part). Expected: the new checks FAIL (404/missing routes).
- [ ] **Step 3:** Implement the migration, `gradeQuiz` change, `transcripts.ts` and routes per Interfaces. Snapshot math mirrors `progress.ts` exactly; projects = distinct modules with a submission + latest `createdAt`; review from `review_log` (count, % correct); habits from `activity_days` (count, best run of consecutive days); learningSince = min(activity day, lesson `completedAt`).
- [ ] **Step 4:** Run the suite and the type check. Expected: all security checks PASS, existing ones still PASS.
- [ ] **Step 5: Commit** `feat: verifiable transcripts — snapshot, API and pass dates`.

### Task 3: Frontend — transcript page, issue flow, Settings panel, print styles

**Files:** Modify `frontend/src/lib/paths.ts`, `frontend/src/App.tsx` (public route like `/certificates/:code`), `frontend/src/views/MainView.tsx` (route `/settings/transcript`), `frontend/src/components/SettingsView.tsx` (panel), `frontend/src/services/db.ts` (API calls), `frontend/src/styles.css` (print); Create `frontend/src/components/Transcript.tsx` (`TranscriptDocument`, `PublicTranscript`), `frontend/src/components/IssueTranscript.tsx`; Test `tests/e2e/driver.js`.

**Interfaces:**
- Paths: `transcript: (code) => '/transcripts/' + code`, `issueTranscript: '/settings/transcript'`.
- `db.ts`: `transcriptCourses()`, `issueTranscript(planIds)`, `myTranscripts()`, `withdrawTranscript(code)`, `getTranscript(code)` (no auth header needed).
- `TranscriptDocument({ t })` renders header (Learning with AI — Official Transcript, name, issued, learning since, `TR-xxxx-xxxx-xxxx`), Summary, "Study habits (across all learning)", one section per course with a module table (n, title, best score or —, attempts, "Passed {date}" / "Passed" / "Not started", lessons done/total), certificate line (live → link to `/certificates/{code}`; not live → "Certificate since removed by its owner"), footer (verify URL `{origin}/transcripts/{code}`, best-attempt note).
- `PublicTranscript({ code })`: loads, shows the verified banner + document + *Print or save as PDF*; if the signed-in user owns it (code appears in `myTranscripts()`), also *Copy link* and *Withdraw* (confirm → back to Settings). Not found → the not-found copy. `<meta name="robots" content="noindex">`.
- Settings panel **Transcript**: intro "An official record of your courses and scores, with a link anyone can use to check it."; list of issued (date, n courses, ID, Open / Copy link / Withdraw); button *Issue transcript* → `/settings/transcript`: checklist of `transcriptCourses()` (all ticked), *Issue* (disabled with none ticked); if no eligible courses: "Finish a lesson or take a quiz first — then there is something to put on a transcript."
- Print CSS (`@media print`): white background, black text, hide app chrome/buttons/banner, `table` rows `break-inside: avoid`, `thead { display: table-header-group }`, `@page { margin: 16mm }`, course sections `break-before: page` except the first.

- [ ] **Step 1: Failing e2e steps** in `driver.js`, after the existing `quiz passes` step: `transcript issue` (Settings → Issue transcript → course listed and ticked → Issue → see "Official Transcript", "Testing", the quiz score and `TR-`); `transcript public signed out` (open the public URL in a fresh visit after signing out → see "Verified record — issued by Learning with AI" and the same score; no "Withdraw"); `transcript shows names literally` (course title with `<b>x</b>` appears as text); `print styles applied` (fetch the built CSS and assert it contains `break-inside:avoid` within a print media rule); `transcript withdraw` (sign in, Withdraw → public URL shows "No transcript has this code"); `transcript needs progress` (fresh account → Settings → Issue transcript shows the "Finish a lesson…" message).
- [ ] **Step 2:** Run the suite. Expected: new steps FAIL.
- [ ] **Step 3:** Implement per Interfaces, following `Certificate.tsx` / `CourseBook.tsx` patterns.
- [ ] **Step 4:** Run suite + type check. Expected: all PASS. Then look at it for real: with backdesk, issue a transcript on the running app (test account) and print-preview to PDF; check one page by eye.
- [ ] **Step 5: Commit** `feat: transcript pages, Settings panel and print styles`.

### Task 4: Docs and deploy

**Files:** Modify `README.md` (Options → Settings page: Transcript; What it does: one line).

- [ ] **Step 1:** README: add "**Transcript:** issue an official, printable record of chosen courses and scores with a verify link anyone can open; withdraw it any time." under Settings page, and a "Transcripts" line in What it does.
- [ ] **Step 2:** Rebuild and restart the running app (`cd ~/learning-with-ai && docker compose up -d --build --wait` from the deployed copy's compose project — confirm with the user before touching the running app).
- [ ] **Step 3: Commit** `docs: transcripts`; push.
