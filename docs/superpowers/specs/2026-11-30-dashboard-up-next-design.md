# Dashboard greeting and "Up next" — short design

Approved 2026-11-30 ("Approve"). Source: the Studio mockup ([2026-11-30-studio-reference.png](2026-11-30-studio-reference.png)),
whose greeting and "Up next" list were left out of the Studio theme as filler.

## Why
The dashboard says what to do now, in its "Pick up where you left off" card, but not what comes after it.
The mockup shows a warmer greeting and a short list of the next steps. Together they make the dashboard read
like a personal plan for today, not a page title.

## Goals
- A greeting in place of the "Dashboard" heading.
- A short "Up next" list under the continue card. Finished and next items open with one click.

Non-goals:
- the mockup's In progress / All plans switch
- its search field (that is project 5)
- any backend change

Anti-goal: a list that offers locked lessons as if they could be opened.

## Approaches
- **A list built from the course outline, on the front end (chosen).** The plan already holds every module,
  lesson, completion and quiz result, so nothing new needs to be fetched.
- A server-side "next steps" endpoint. Rejected: it duplicates what the plan data already says.

## Design
**Greeting**
- The heading reads "Good morning", "Good afternoon" or "Good evening", then a comma and the first word of
  the account name, by the viewer's local hour:
  - 5–11: morning
  - 12–17: afternoon
  - otherwise: evening
- The streak tag stays beside it.
- The top bar still says "Dashboard".
- The first-visit welcome card (no plans yet) is unchanged.

**Up next** (a card under the continue card, in the same column)
- The course is a sequence of steps: each module's lessons in order, then its quiz. The sequence stops at
  the first module whose lessons aren't written yet.
- The current step is the first one not done. The list shows:
  - the step before it, if any
  - the current step, marked as current
  - the next two steps
- **Rows:**

  | Row | Mark | Right side | Opens |
  |---|---|---|---|
  | Finished lesson | ✓ | "Done" | that lesson |
  | Passed quiz | ✓ | "Passed" | nothing |
  | Current lesson | accent ring | its length (see below) | the lesson |
  | Current quiz ("Quiz: Module title") | accent ring | "N questions" if written | the quiz, written first if needed, as on the course page |
  | Later steps | empty circle | their length | nothing (muted; they're locked) |

  The length comes from the course's lesson-time setting: 20, 40 or 60 min. Courses without that setting show
  no time.
- **Show all** opens the course.
- The card is hidden when there is no current step: the course is finished, or the current module's lessons
  aren't written yet. In those cases the continue card already says what to do.

## Left to the builder
Exact spacing and icons, within the Studio rules: one accent-filled action per screen; marks and links in
the accent text color.
