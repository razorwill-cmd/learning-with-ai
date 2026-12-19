# Home: start with today

2026-12-17. The owner asked for it after this was proposed: "today's reviews, your next lesson, and how much time is left".

## Why

Home doesn't know about the Study Planner. SCORM courses that are due, and the learner's own courses, come after a 52-week
calendar.

## What the learner sees

- **With a plan:** Today at the top, the planner's own list: what is done, what is left, minutes done of the day's time, then
  "Done for today". The last opened course is offered beside it only when it isn't in the plan.
- **Without one:** Continue and Review as before, and one line that plans the current course in a click.
- Then, in this order: SCORM courses due soon, your plans, study activity, Plan of the week.

## Approaches

| | Good | Bad |
|---|---|---|
| **A. The planner's Today on Home** (chosen) | One answer, the same on both pages | One more request on Home |
| B. Work it out on Home from the courses already loaded | No request | Two sums that can disagree |
| C. Open the planner instead of Home | Nothing to build | Courses, streak and course builder move a click away |

## How

- `StudyToday.tsx` is the list, taken out of the planner page and used by both.
- Home keeps the last answer while it asks for a new one: on opening, when the review count changes, and on coming back to the
  tab, so a new day shows. If the request fails, Home looks as it does without a plan.
- No change to the server or the database.
