# Study Planner: what do I do today, and when will I finish?

2026-12-17. Approved by the owner in conversation, as described here.

## Why

The planner counts only lessons already written, so a course with about 83 lessons left shows 3. It counts a 60-minute
lesson as 40. Finishing today's lesson adds another, so a day can't be finished. There are no days off, each course has its
own time, and quizzes and reviews are left out. The calendar file spreads lessons differently from the page.

## What the learner sees

1. **Today.** Reviews, then lessons and quizzes that fit today's time. Finished ones stay, ticked. When the time is used, it
   says done for today, and offers the next thing for whoever wants to go on.
2. **My study time.** Minutes for each weekday, or Off, shared by every course. Saved as it is changed.
3. **My courses.** What is left, the date it finishes at this pace, and an optional target date. When a target can't be
   met: how late it would be, with two buttons, more time or a later date.
4. **The plan.** The next 7 days, or all of it week by week. "Add to calendar" downloads the next 4 weeks as shown.

Anything about a module that isn't written yet is marked "about". The title drops "AI": the page uses none.

## Approaches

| | Good | Bad |
|---|---|---|
| **A. Time first, dates follow** (chosen) | True for several courses at once; target dates still work | A new page |
| B. Keep a date per course, fix the sums | Small change | Courses still compete for the same evening |
| C. Let the AI write the plan | Could explain itself | Costs money each time it changes, and can be wrong |

## How

- `backend/services/studyPlan.ts` is the arithmetic, with unit tests; `planner.ts` fetches the rows. The page and the calendar
  file show what the server sends, so they can't disagree.
- Minutes: lessons 20, 40 or 60 (the course's own setting; 40 without one), quizzes 15, reviews 3 a minute and never more than
  half a day's time. A module not written yet counts as many lessons as the course's other modules have on average.
- Courses take turns, one item each. A course whose target is getting tight goes first, nearest target first.
- A long lesson may spread over several days; a new one isn't begun with under 15 minutes left. A day may run over by
  10 minutes to finish one.
- Reviews are known only for the coming days. Later ones are not guessed, so far-off dates are a little early.
- A new table, `study_time`, holds the week. `study_schedules` still lists the planned courses; no target is an empty date, and
  its `minutesPerDay` is no longer used.
- The deadline notification skips courses without a target, and finished ones.

## Plan

1. Server: the arithmetic with tests first, then the table, `planner.ts`, routes and the notification.
2. Screen: the page and the calendar file.
3. Checks: a browser test at three sizes, types, lint, existing tests. Manual and screenshot.
