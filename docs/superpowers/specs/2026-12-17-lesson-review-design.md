# A quick review after every lesson: design and plan

**Why:** today a learner answers nothing between the start of a module and its ten-question quiz, unless they ask for a
knowledge check. Remembering something soon after reading it is what makes it stick, and Review has nothing to bring
back until the quiz is taken.

**Goal:** after "Finish and continue", two or three short questions about the lesson just read. Each is answered with one
press, says at once whether it was right and why, and can be skipped. Answers feed Review and Weak spots.

**Not goals:** no score, pass mark or gate. The lesson counts as finished before the first question appears. The module
quiz, its pass mark and the knowledge check stay as they are.

**What would make this a failure:** making anyone wait, or getting in the way of the next lesson.

## What the learner sees

1. They press "Finish and continue" (or "Finish and take the quiz"). The lesson is saved as finished.
2. If questions are ready, a small window opens: "Quick review · 1 of 3", the question, four answers, and "Skip".
3. An answer shows right or wrong, the right answer and one or two sentences why, then "Next question".
4. After the last one, or on Skip or Escape, they go where they would have gone before. An answer that can't be checked
   can be tried again or skipped.

If no questions are ready (no AI key, daily limit, an error, or a very fast reader), step 2 is left out.

## Approaches

| | Good | Bad |
|---|---|---|
| **A. Questions written when a lesson is opened; answers are ordinary review cards** (chosen) | Works for lessons already written, costs nothing for lessons nobody opens, ready by the end | One small AI call per lesson |
| B. Written together with the lesson | No extra call | Nothing for existing lessons; the lesson is corrected afterwards, so questions could disagree with it |
| C. Reuse the knowledge check | No new questions | It includes free-text answers, is long, and most learners never make one |

## How

- `plan_lessons.quickReview` (JSON, migration 046) holds the questions, shared by everyone on the course.
- Opening an unfinished, written lesson asks the server to prepare them. One call to the small model, from the lesson's
  own text, in the lesson's language; once per lesson, never two at the same time, and within the daily AI limit.
- A review card is (person, module, position). Positions below 1000 are quiz questions, as now. Lesson questions use
  `1000 + lesson position * 10 + number`. So Review, Weak spots, "Explain it", reminders and analytics include them
  without changes of their own, and an older version of the app simply leaves them out of Review.
- A right answer comes back in 3 days, a wrong one tomorrow and counts as a weak spot: the same rule as the quiz. A
  skipped question leaves no card. Answering the same question twice changes nothing.
- Answers are checked on the server; the browser never holds the right one beforehand.
- When a lesson is rewritten or switched to its other version, its questions and their cards are dropped, since they may
  no longer be true. New ones are written the next time someone who hasn't finished it opens it.

## Plan

1. **Server.** `reviewService.ts` (look up either kind of question), `quickReview.ts` (prepare, get, answer),
   `aiService.ts` (write), migration, routes. Tests first: unit tests for cleaning the AI's questions and for card
   positions; `tests/e2e/quick-review.py` for the whole path with real tables, permissions and Review itself.
2. **Screen.** `QuickReview.tsx`, shown from `useLearning.completeLesson`. Browser test at three sizes: answer wrong, answer
   right, skip, Escape, none ready, a failing server.
3. **Docs, every suite, a review of the branch, a pull request.**
