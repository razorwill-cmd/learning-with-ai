# Verifiable transcript — design

Date: 2026-11-29 · Status: awaiting approval (builder check done)

## Why

Members want a professional record of their learning — scores and progress — that
they can print or save as PDF from Settings and hand to someone else (an employer, a
school). "Professional" means it reads like an official academic transcript and can
be trusted: whoever holds the paper can check it against the app.

## Approaches

1. **Verifiable transcript** — chosen by the user. Issuing stores a frozen snapshot with
   a public ID and link (like certificates). Anyone can open the link to see the same
   record as issued; the member can withdraw it.
2. Print-only page from live data, no ID — rejected: simpler, but a reader can't tell
   whether a printout was edited, which undercuts "professional".

## Goals

- A **Transcript** panel in Settings: issue a new transcript, see issued ones, open,
  print/save as PDF, copy the verify link, withdraw.
- An **issued transcript page** (member's view) and a **public verify page**
  (`/transcripts/<code>`, works signed in or out) that show the same document.
- The document is a frozen snapshot: later progress does not change an issued
  transcript; issuing again creates a new one.
- Print styling: black on white regardless of the app theme, US Letter/A4, page breaks
  between courses, header and footer on each printed page with the transcript ID and
  verify link.

## Non-goals

- Digital signatures, QR codes, letter grades or GPA.
- Including lesson text, notes, forum posts, chat, or project work/feedback text.
- Emailing transcripts.

## Anti-goals (failure even if it works)

- The public page reveals anything not on the printout (email, user id, plan ids,
  other users).
- An issued transcript changes after issue, or a withdrawn one still verifies.
- Numbers on the transcript disagree with what the app shows (quiz average, modules
  passed) for the same moment.

## What the transcript contains (snapshot at issue time)

Header: "Learning with AI — Official Transcript", member **name** (no email), **issued
date**, **learning since** (earliest study day, from `activity_days`, else earliest
`lesson_progress.completedAt`), **transcript ID** (displayed as `TR-XXXX-XXXX`,
derived from the 12-character random code).

Summary: courses included, courses completed, lessons finished, modules passed / total,
quiz average (see decision 2), projects submitted, review questions answered and % correct, study days and
best streak.

Per course (owner or accepted collaborator): title; status — Completed (all module
quizzes passed) with certificate code and its verify link if one exists, else
In progress with % of lessons finished; a module table: number, title, best quiz score,
attempts, date passed (decision 1), lessons finished / total in that module (decision 3);
projects submitted in the course (decision 5).

Footer: verify URL, "Scores are each module quiz's best attempt", page numbers
("Page n of m" via print CSS counters where supported).

Which courses: by default every course where the member has any progress; on issue the
member can untick courses to leave out (a professional record may be for one subject).
At least one course is required.

## Decisions from the builder check (designer's calls)

1. **Date passed.** `quiz_progress.updatedAt` changes on every attempt, so it isn't a pass
   date. Add a `passedAt` column (new migration), set once in `gradeQuiz` the first time a
   module is passed. Existing passed rows are not backfilled (no reliable date): the
   transcript shows "Passed" with no date for them. Never print `updatedAt` as a pass date.
2. **Quiz average.** Use the dashboard's definition (`quizAverage` in
   `frontend/src/lib/progress.ts`: mean best score over **passed** modules) for the summary,
   and the course page's (passed-only) for each course, so every number matches a screen the
   member already sees. Label it "Quiz average (passed modules)".
3. **Course progress.** Reuse the app's `planPercent` (module-weighted) and label it
   "% complete", matching the course cards. In module rows, locked or not-yet-written
   modules show "Not started" instead of a lesson count.
4. **Leaving courses out.** Course-scoped figures (courses, lessons, modules, quiz average,
   projects) cover only the chosen courses. Review accuracy, study days, best streak and
   "learning since" can't be split by course, so they appear in a separate line labelled
   "Study habits (across all learning)".
5. **Certificates and projects.** The snapshot keeps the certificate code as issued. The
   public verify page checks each certificate live: if it was removed after the transcript
   was issued, it shows "Certificate since removed by its owner" instead of a broken link.
   Projects count each module's project once (distinct modules with a submission), with the
   latest submission date.

## Behaviour

- **Issue:** Settings → Transcript → *Issue transcript* → choose courses → *Issue*.
  Creates a row `transcripts(code, userId, issuedAt, data JSON)` with the snapshot and
  opens the member's view of it. Rate-limited (20 per member per day).
- **List:** Settings shows issued transcripts (date, course count, ID) with *Open*,
  *Copy link* and *Withdraw*.
- **Withdraw:** deletes the row; the public link then shows "No transcript has this
  code. It may have been withdrawn by its owner." (same pattern as certificates).
- **Public verify page:** a banner "Verified record — issued by Learning with AI on
  <date>" above the identical document; `noindex`; no app chrome.
- **Print:** *Print or save as PDF* button (window.print), as on the course book and
  certificate pages.
- Account deletion removes the member's transcripts (FK cascade).

## Constraints / existing patterns to follow

- Mirror `backend/services/certificates.ts` (random base64url code, `lookup` validates
  the code shape, public route returns only snapshot fields) and its migration style
  (new numbered migration in `backend/services/migrations.ts`).
- Frontend: public route matched in `App.tsx` like `/certificates/:code`; member pages
  under `MainView`; paths in `lib/paths.ts`; print styles in `styles.css` like the
  course book.
- No AI calls. Zod validation on inputs as elsewhere.

## Tests

- `tests/security.py`: public lookup returns no email/userId/planId; malformed and
  unknown codes → 404; another user cannot withdraw or list someone's transcripts;
  withdrawn code → 404; course ids the member isn't part of are rejected.
- `tests/e2e/driver.js` steps: after the existing quiz pass, issue a transcript from
  Settings → document shows the course and the quiz score → open the public link
  signed out → same content and verified banner → withdraw → public link says not
  found.
- Snapshot test: progress made after issue does not change the issued transcript.

## Left to the builder

Exact visual styling within "official academic transcript, black on white"; the JSON
shape of the snapshot; how collaborator membership is read (the app stores it in
`learning_plans.collaborators` / migrated tables — use the existing membership helper);
page-count CSS details.
