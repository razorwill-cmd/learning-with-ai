# Learning Analytics: how am I doing, and what should I do today?

2026-12-17. Approved by the owner in conversation, as described here.

## Why

The page shows numbers that mislead. Course progress counts only lessons written so far (81% for a course that is 13%
done). "Estimated retention" counts days since a lesson, ignores reviews, and said 25% where 79% of review answers were
right. "At-risk concepts" stops at 12, its "next 7 days" list held only concepts that were already weak, and "Rescue now"
can open an empty review.

## What the learner sees

1. **Today.** How many questions and flashcards are ready, with Start review; the next step in the course studied last,
   with Continue.
2. **Four measured numbers.** Reviews answered right, quiz average, days studied of the last 30, lessons in the last 7 days
   against the 7 before. With nothing to measure yet, it says so instead of showing a number.
3. **Study days** (12 weeks) and **reviews coming up**: ready now, later today, then each of the next 6 days.
4. **Needs work.** Modules with missed questions, with Practice for that module only; and finished lessons over two weeks
   old that have no review questions, with Read again, or Take the quiz once the module's lessons are done (the quiz is
   what brings them into Review). Every one can be shown: no hidden limit.
5. **Last 8 weeks.** Lessons and quizzes as plain bars, and recent quiz scores.
6. **Courses.** The Knowledge Map's percentage, module dots and next step, most recently studied first. One column on a phone.

Export Report stays, with the same corrected numbers.

## Approaches

| | Good | Bad |
|---|---|---|
| **A. Measured results, then actions** (chosen) | True, and says what to do | Says little until some reviews are done |
| B. Keep the page, fix the sums | Small change | Still a guess as the headline, still no next step |
| C. A better forgetting model | Could forecast each concept | Needs far more answers than people have |

## How

- `backend/services/learningStats.ts` holds the sums as pure functions, with unit tests; `analytics.ts` fetches the rows.
- Courses, dots and next steps come from `getKnowledgeGraph`, so the two pages cannot disagree.
- Review counts use Review's own rule (only courses the person is still in, only questions that still exist).
- Days are the learner's own, from the time-zone header the app already sends.
- `/review?weak=1&module=ID` practises one module's weak spots.
- The calendar is Home's `StudyHeatmap`, shortened. No new tables, no AI calls.

## Plan

1. Server: the sums with tests first, then `analytics.ts`, the module filter in Review, the route.
2. Screen: the page, its bars, the short calendar.
3. Checks: a browser test at three sizes, existing tests brought in line, types, lint. Manual and screenshot.
