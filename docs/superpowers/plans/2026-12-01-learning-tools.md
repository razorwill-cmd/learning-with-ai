# Learning Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Teach it back, Highlights and notes, Listen to a lesson, and Weak spots.

**Architecture:** Two server-side Claude tasks (teach-back grading, explaining a missed question) follow the existing `askJson` + `assertBudget` pattern, and look the lesson or question up on the server. Highlights get their own table (migration 017), service and routes. They are shown by wrapping `<mark>` elements into the rendered lesson text and are found again by quote and context. Listen is browser speech only. Weak spots read Review's `review_cards`.

**Tech Stack:** Express + MySQL backend (TypeScript), React + Tailwind front end, click-through tests in `tests/e2e/driver.js` against a fake AI (`tests/e2e/fake-ai.js`).

**Spec:** `docs/superpowers/specs/2026-12-01-learning-tools-design.md`

## Rulings
- Old misses aren't counted. Cards created before this change from a wrong quiz answer have `lapses = 0`, so they don't appear until they're missed again; cards made by migration 005 for old quizzes are stage 0 without a known miss. Weak spots therefore start from misses recorded after this update. Cost if wrong: a few old misses are missing from the list at first.

- Highlights' "changed" is decided in the browser, from the course text as the lesson page renders it, not on the server as the plan first said. The server would need its own Markdown-to-text conversion, which could disagree with the page. Cost if wrong: a highlight on a course that isn't loaded in the app shows no "changed" note.
- Review fixes (fresh review: 0 Critical, 3 Important, all fixed test-first):
  - **Listen:** speech now starts inside the tap, which iPhones and iPads need, and stops with "No voice is available…" on a failing voice. The current utterance is held, overlong sentences are cut between words, and the device's own voice and language are used.
  - **Keyboard:** a highlight that starts where bold text or a link starts can be reached by keyboard.
  - **Same words elsewhere:** a rewritten passage is never marked again on those words. At least 12 characters of the saved surrounding text (all of it, if less was saved) must still match, on the lesson page and in Notes.
- Minor fixes made:
  - A damaged date in a backup is ignored.
  - The note box closes on a tap outside and is sized for its wrapped buttons.
  - A triple-click on a part's last paragraph works.
  - Highlights repaint only when they or the text change.
  - Notes works out each part's text once.
  - There's a limit of 5000 highlights per person.
  - A highlight inside a link lets the link work.
  - The Listen button closes the player again.
  - Practice copy no longer says "tomorrow".
  - Words are counted the same way in every language.
  - The Explain prompt has the "not instructions" line.
  - Practice headings without a colon ("Try it now") keep their words in the contents. This was a glitch from the sidebar change, seen while checking.
- Minor findings left as they are, with the cost if wrong:
  - **Highlighter colour:** it is a fixed yellow rather than a theme token. A highlighter is the same colour everywhere, and it was checked against text in light and dark. Cost: none expected.
  - **Pause:** it restarts the paragraph rather than the sentence. Browsers' pause and resume are unreliable, and cancel-and-restart is not. Cost: up to one paragraph is heard again.
  - **Practice size:** a practice session holds at most 20 questions, the same as Review's sessions. Cost: a very long list needs two practice rounds.
  - **"Missed N times":** it counts every wrong answer, quizzes included. That is what "missed" means here. Cost: none expected.
  - **Focus after Save, Remove, Try again and Stop:** it returns to the page and not a particular control. Cost: keyboard users press Tab once more.
  - **PDF export:** highlights are not in it. Cost: a learner who wants them on paper can't have them yet.

## Global Constraints
- Studio rules: one accent-filled action per screen; no text under 12px; no sideways scroll at 390px; overlays modal via `holdInert`; smooth scroll through `scrollBehavior()`; colours only from the theme tokens (Light, Dark and Mixed).
- Claude is called only after a click, and every call goes through `assertBudget` (the daily limits).
- A lesson can always be finished without using any of these features.
- Highlights are private to their owner, even on a shared course.
- New copy is plain and sentence case, with no "please" or exclamation marks.

## Review Focus
- A highlight across two paragraphs, or inside a list, link or bold text: it must be saved and shown again exactly. Test in Task 2 (a selection spanning bold text).
- A lesson rewritten after highlighting ("Check again", "Switch to the other version"): the highlight is kept and marked changed, never attached to the wrong text. Test in Task 2.
- Teach it back with a too-short answer, an empty answer, or no AI key: a clear inline message, and no Claude call for the short one. Test in Task 1.
- Listen in a browser with no speech, and leaving the lesson while speaking: no button, or the speech stops. Test in Task 3.
- Weak spots when the course was deleted or the quiz regenerated (the position no longer exists): the card disappears, with no error. Covered by Review's existing `position < JSON_LENGTH(m.quiz)` filter, which Task 4 reuses.

---

### Task 1: Teach it back

**Files:**
- Modify: `backend/services/aiPrompts.ts` (add `TEACH_BACK_PROMPT`), `backend/services/aiService.ts` (schema `teach` and `export const teachBack`), `backend/server.ts` (route), `tests/e2e/fake-ai.js` (answer fields)
- Create: `frontend/src/components/TeachBack.tsx`
- Modify: `frontend/src/components/LessonView.tsx` (render it after the content, before Sources), `frontend/src/services/db.ts` (`teachBack`)
- Test: `tests/e2e/driver.js` (new step 'learning tools', shared by Tasks 1–4)

**Interfaces:**
- Produces: `POST /api/plans/:planId/lessons/:lessonId/teach-back` with body `{ explanation: string }` returns `{ verdict: 'spot-on' | 'mostly' | 'not-yet', right: string[], missing: string[], tip: string }`. It answers 400 "Write at least 15 words." when there are fewer than 15 words, before any Claude call. Access is the owner or a collaborator (`getPlanMeta`), and the lesson text comes from `getTutorContext(planId, lessonId).lesson.text`.
- Produces: `db.teachBack(planId: string, lessonId: string, explanation: string): Promise<TeachBackResult>`.
- Fake AI: add `verdict: 'mostly', right: ['You named the main idea'], missing: ['How forgetting slows over time'], tip: 'Add one example.'` to `J`.

- [ ] **Step 1: Write the failing test (step 'learning tools: teach it back').** Register "Lee" and import a course with one written lesson (several headed parts) and a module quiz of 4 questions. Open the lesson. The page has a section named "Teach it back" with a textbox.
  - Fill in 5 words and press "Check my explanation": the text "Write at least 15 words" appears, and the fake AI's request count (`/count`) doesn't change.
  - Fill in 20 words and press it: "Mostly there", "You named the main idea", "How forgetting slows over time" and "Add one example." appear in a `role=status` region, and the text box still holds the words. "Try again" clears the result but keeps the text.
  - "Finish" is still on the bar.
- [ ] **Step 2: Run the click-through.** Expected: FAIL "no Teach it back section".
- [ ] **Step 3: Implement it.** Server: count words with `split(/\s+/)` and cap the input at 3000 characters. Front end: a `card` section with an `h2` "Teach it back", a short intro, a labelled textarea, "Check my explanation" as `btn-quiet` (the lesson's Finish stays the one accent action), and a result block. The verdict labels are "Spot on", "Mostly there" and "Not yet", followed by the lists "What you got right" and "What's missing or off" and a tip line. Errors show inline (`role=alert`).
- [ ] **Step 4: Run the click-through.** Expected: the step passes, and every other step too.
- [ ] **Step 5: Commit** `feat: teach it back on every written lesson`.

### Task 2: Highlights and notes

**Files:**
- Modify: `backend/services/migrations.ts` (`017-highlights`), `backend/server.ts` (routes), `backend/services/planService.ts` (export attaches `highlights` to each lesson; `insertPlan` with progress re-creates them), `backend/types.ts`
- Create: `backend/services/highlights.ts`, `frontend/src/lib/highlights.ts`, `frontend/src/components/HighlightLayer.tsx`
- Modify: `frontend/src/components/FormattedCode.tsx` (a `data-part` attribute on each explanation's prose block), `LessonView.tsx`, `NotesView.tsx` (tabs Notes | Highlights), `services/db.ts`, `types.ts`

**Interfaces:**
- Table `highlights`: `id VARCHAR(64) PK, userId, planId, lessonId, part INT, quote TEXT, prefix VARCHAR(64), suffix VARCHAR(64), note TEXT NULL, createdAt BIGINT, updatedAt BIGINT`, with foreign keys cascading on user and lesson deletion and an index on `(userId, lessonId)`.
- Routes, all for the signed-in user's own highlights:
  - `GET /api/highlights`: all, newest first, each with `planTitle`, `lessonTitle` and `changed: boolean` (true when the quote is no longer in that part's text)
  - `GET /api/plans/:planId/lessons/:lessonId/highlights`
  - `POST /api/plans/:planId/lessons/:lessonId/highlights` with `{ part, quote, prefix, suffix, note? }` returns 201 and the highlight
  - `PUT /api/highlights/:id` with `{ note }`
  - `DELETE /api/highlights/:id`
  - Limits: quote 1–2000 characters, note up to 4000, at most 500 highlights per lesson.
- `lib/highlights.ts`:
  - `describe(range: Range, root: HTMLElement): { part: number; quote: string; prefix: string; suffix: string } | null`. It returns null unless the whole selection is inside one `[data-part]` block.
  - `locate(root: HTMLElement, h: { part; quote; prefix; suffix }): Range | null`. It works on the part's text (the concatenated text nodes), prefers the occurrence whose surrounding text matches the prefix and suffix, and returns null when the quote is absent.
  - `paint(range: Range, id: string)`: wraps every text node in the range in `<mark data-highlight={id}>`.
- `HighlightLayer`:
  - Props: `{ planId; lessonId; root: RefObject<HTMLElement>; contentKey: string }`. `contentKey` changes when the lesson text changes, so the marks are painted again.
  - On a selection inside the lesson text it shows a floating bar with "Highlight" and "Add note". Clicking a mark opens a small modal-free popover with the note (textarea), "Save" and "Remove highlight". Escape closes it, and the bar never covers the selection.
- Notes page:
  - A tablist with "Notes" and "Highlights". The Highlights panel groups by course, then lesson. Each item shows the quote, its note, and "Open in lesson", which goes to `paths.lesson(...)?highlight=ID`. The lesson scrolls to that mark and flashes it once (no flash with reduced motion).
  - A `changed` item reads "This passage changed".

- [ ] **Step 1: Write the failing test (in the same step, after Task 1's checks).**
  - In the lesson, select a passage spanning plain and bold text inside one part, using `doc().createRange()` and the selection API, then fire `mouseup`. A toolbar with "Highlight" and "Add note" appears. Press "Add note", type "remember this", Save. A `mark[data-highlight]` holds exactly the selected text.
  - Reload: the mark is still there.
  - Click the mark: the popover shows "remember this".
  - Notes → Highlights tab: the item shows the quote and "remember this". "Open in lesson" lands on the lesson with that mark in view.
  - Rewrite the lesson through the API: the item reads "This passage changed", and the lesson shows no mark.
  - Remove: no mark, and the Highlights tab is empty.
  - Export the backup and import it again: the highlight comes back.
  - A second account (Sam) gets 404 when it tries to update or delete Lee's highlight.
- [ ] **Step 2: Run.** Expected: FAIL "no highlight toolbar".
- [ ] **Step 3: Implement** in the files above.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: highlights and notes in lessons`.

### Task 3: Listen to a lesson

**Files:**
- Create: `frontend/src/lib/speech.ts`, `frontend/src/components/ListenPlayer.tsx`, `frontend/src/components/icons/SpeakerIcon.tsx`
- Modify: `frontend/src/components/LessonView.tsx` (a "Listen" button in the toolbar beside Lessons and Export; the player above the bottom bar)

**Interfaces:**
- `lib/speech.ts`:
  - `readable(root: HTMLElement): { el: HTMLElement; text: string }[]`: each heading (`h2`), paragraph and list item inside the lesson's parts in order. Code blocks, diagrams, images, videos and exercises become one item each, with the text "Code example, skipped.", "Diagram, skipped." and so on, attached to their element.
  - `chunks(text: string, max = 220): string[]`: splits a long text at sentence ends.
  - `speechAvailable(): boolean` checks `'speechSynthesis' in window`.
- `ListenPlayer`:
  - Props: `{ root: RefObject<HTMLElement>; onClose: () => void }`.
  - Starts at the first item whose element is in view.
  - Controls: Pause or Play, "Previous paragraph", "Next paragraph", a speed select (0.75, 1, 1.25, 1.5; default 1, remembered in localStorage `listen-rate`), and "Stop listening".
  - The element being read gets `data-reading` (styled as a soft tint in `styles.css`) and is kept in view.
  - `speechSynthesis.cancel()` runs on unmount and when the lesson changes.

- [ ] **Step 1: Write the failing test.**
  - Replace `speechSynthesis` in the frame with a fake that records each utterance's text and fires `onend` 50 ms later, using `Object.defineProperty`.
  - "Listen" exists. Press it: a player region named "Listening" appears. The fake receives the first section's heading, then its paragraph. An element with `data-reading` holds the text being read.
  - "Pause" stops new utterances, and "Play" goes on.
  - "Next paragraph" moves on, and code is spoken as "Code example, skipped."
  - The speed select at 1.5 sets `rate` to 1.5 on the next utterance.
  - Leaving the lesson calls `cancel()`.
  - With `speechSynthesis` removed from the frame and the page reloaded, there's no Listen button.
- [ ] **Step 2: Run.** Expected: FAIL "no Listen button".
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: listen to a lesson`.

### Task 4: Weak spots

**Files:**
- Modify: `backend/services/reviewService.ts` (`weakSpotList`; `getReview` gains `weakOnly`), `backend/server.ts` (routes), `backend/services/aiService.ts` and `aiPrompts.ts` (`explainQuestion`), `tests/e2e/fake-ai.js` (uses `explanation`, already in `J`)
- Create: `frontend/src/components/WeakSpotsView.tsx`, `frontend/src/components/WeakSpotsCard.tsx`
- Modify: `frontend/src/lib/paths.ts` (`weakSpots: '/weak-spots'`, `practiceWeak: '/review?weak=1'`), `views/MainView.tsx` (route), `Sidebar.tsx` (an item under Review), `WelcomeScreen.tsx` (the card, only when there are any), `ReviewView.tsx` (reads `weak=1`, title "Practice weak spots"), `services/db.ts`

**Interfaces:**
- `addCards` counts a wrong quiz answer as a miss: `lapses + 1`, in the same way a wrong review answer already does. Without that, a quiz miss answered right once would look like a question never missed.
- `weakSpotList(userId)` returns `{ planId, planTitle, moduleId, moduleTitle, position, question, answer, missed: number }[]`.
  - It includes cards with `lapses > 0 AND stage <= 1` among the person's courses (the existing `MINE` filter). So a missed question leaves after two right answers in a row (stage 2).
  - `missed` is `lapses`.
  - Order: `missed DESC`, then `dueAt`.
- `GET /api/weak-spots` returns `{ items }`. `GET /api/review?weak=1` returns a session of only those cards, with the same shape as today.
- `POST /api/weak-spots/:moduleId/:position/explain` returns `{ explanation: string }`. It uses one Claude call through `assertBudget`, and answers 404 when the card isn't the person's or no longer exists.

- [ ] **Step 1: Write the failing test.**
  - Lee submits the quiz with 2 of 4 answers wrong.
  - The sidebar has "Weak spots". The page lists 2 questions under the course and module, each with its right answer.
  - The dashboard shows a "Weak spots" card with "2 questions".
  - "Explain it" on one shows the fake explanation ("ok").
  - "Practice these" opens Review with exactly 2 questions. Answer both right: still listed, because that's only one right answer in a row. Practice and answer right again: the list is empty, and the page says so with a link to Review.
- [ ] **Step 2: Run.** Expected: FAIL "no Weak spots in the sidebar".
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: weak spots`.

### Task 5: Finish
- [ ] Type-check, lint and build; shellcheck (no script changes expected); the full click-through and the security checks.
- [ ] Get a fresh review on the most capable model. Fix the Critical and Important findings test-first, and ledger the rest.
- [ ] Add a README line about the four features. Merge into main, push, update the running app with `scripts/update.sh` (migration 017 is rehearsed), check it, and update the memory notes.
