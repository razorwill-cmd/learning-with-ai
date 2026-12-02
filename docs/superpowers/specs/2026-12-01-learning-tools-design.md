# Learning tools: Teach it back, Highlights, Listen, Weak spots — short design

Asked 2026-12-01: "i want to add another feature to my app give me a few to choose from", then "1-4" from the list offered.

## Why
The app writes, quizzes and reviews well, but learners mostly read. These four turn reading into active learning: saying it in your own words, marking what matters, listening away from the screen, and going back to what you keep getting wrong.

## Approaches (my calls)
- Teach it back runs as one Claude call on the server, which reads the lesson itself rather than trusting text sent by the browser. Rejected: grading in the tutor chat (the result can't be shown as a clear checklist there).
- Highlights are shown by wrapping the passage in `<mark>` after the lesson renders, and found again by their quote plus a little surrounding text. Rejected: the CSS Highlight API (clicking a highlight needs DOM elements) and character offsets (they break when a lesson is rewritten).
- Listen uses the browser's built-in speech (free, no AI, works offline). Rejected: Claude or cloud voices (cost, and a key the app doesn't have).
- Weak spots come from Review's existing data (`review_cards`: stage and lapses). No new tracking.

## Design
**1. Teach it back** (on every written lesson, after the last section, before Sources; optional, never blocks finishing)
- A card: "Explain the main idea of this lesson in your own words, as if to a friend." A text box (at least 15 words) and "Check my explanation".
- Claude compares it with the lesson and answers kindly and briefly: a one-line verdict (Spot on / Mostly there / Not yet), what you got right, what's missing or off, and one tip for the next try. No score.
- One Claude call per check, counted against the daily limit like the tutor. Not saved; "Try again" keeps your text to improve.

**2. Highlights and notes** (private to each person)
- Select text in a lesson's explanations: a small bar offers **Highlight** and **Add note**. Click a highlight to edit its note or remove it.
- Saved on the account (new table, migration 017), included in backups, deleted with the course.
- The Notes page gets **Notes | Highlights** tabs. Highlights are grouped by course and lesson, and each opens the lesson at that passage.
- If a lesson is rewritten and the passage is gone, the highlight stays in Notes, marked "This passage changed".

**3. Listen to a lesson**
- **Listen** in the lesson's toolbar starts reading from the section on screen. A small player sits above the bottom bar: play/pause, previous/next paragraph, speed (0.75× to 1.5×), stop.
- The paragraph being read is softly highlighted and kept in view. Headings and text are read; code, diagrams and exercises are skipped with a short spoken note.
- Uses the device's voices. Hidden where the browser has no speech. Stops when you leave the lesson.

**4. Weak spots**
- A **Weak spots** page (in the sidebar under Review, plus a dashboard card when there are any): quiz and review questions you got wrong, grouped by course and module, most-missed first, each with its right answer and how often you missed it in Review.
- A question stays until you answer it right twice in a row (Review stage 2).
- **Practice these**: a Review session of just these questions, scheduled as usual.
- **Explain it**: Claude explains the idea behind a question's right answer (one call, like "Explain it differently").

## Goals and limits
- Every new control works by keyboard and screen reader, fits a 390 px phone, follows the Studio look in Light, Dark and Mixed, and uses one accent-filled action per screen.
- Non-goals: sharing highlights, saving teach-back history, choosing voices per course, AI-made flashcards.
- Anti-goals: anything that blocks finishing a lesson; spending Claude credit without a click.

## Left to the builder
Wording, the exact look of the selection bar, the player and the cards (within the Studio rules), and the order of building (1 to 4).
