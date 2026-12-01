# Dashboard Greeting and Up Next Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The dashboard greets the learner by name and time of day, and lists the steps around the next one in their course.

**Architecture:**
- A pure helper in `lib/progress.ts` turns a plan into its step sequence.
- A small `UpNext` component renders the rows.
- `WelcomeScreen` places the greeting and the card.
- `MainView` passes `learning.startQuiz` down for the quiz row.

**Tech Stack:** React/TypeScript/Tailwind. Tests: `tests/e2e/driver.js`, run with `.superpowers/sdd/<plan>/e2e.sh`.

**Spec:** `docs/superpowers/specs/2026-11-30-dashboard-up-next-design.md`

## Global Constraints
- Greeting hours: 5–11 morning, 12–17 afternoon, otherwise evening. The greeting uses the first word of `user.name`.
- Lengths: `LESSON_MINUTES[plan.preferences.minutes]` + ` min`. There is no time label without preferences.
- Studio rules:
  - one accent-filled action per screen (Up next adds no filled button)
  - nothing under 12px
  - no sideways scroll at 390px
- **CHECK:** `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22 bash -c 'npm run types && npm run lint && (cd frontend && npx vite build)'`
- **E2E:** the workspace `e2e.sh`. It passes with `DONE` and no `FAIL`/`ERRORS`/`CRASH`.

## Review Focus
1. **The current step is the quiz of a module whose quiz isn't written yet.** The row must still show, and clicking it writes the quiz, as on the course page. It must not crash on `module.quiz` being undefined.
2. **A later module's lessons aren't written yet.** The list stops before it; it doesn't show an empty module.
3. **A course whose first module has no lessons yet.** The card is hidden.
4. **Long lesson titles on a 390px phone.** The title truncates and the right label stays visible.
5. **A collaborator's plan** (a shared course with separate progress). The rows use this learner's own `completed` flags, which the plan data already carries per viewer.

Tests: 1, 2 and 3 are pinned in the click-through step. 4 is covered by the sweep at 390px with the seeded long-title course.

---

### Task 1: Greeting and Up next

**Files:**
- Modify:
  - `frontend/src/lib/progress.ts`: `courseSteps`, `upNext`
  - `frontend/src/components/WelcomeScreen.tsx`
  - `frontend/src/views/MainView.tsx`: pass `onStartQuiz`
- Create: `frontend/src/components/UpNext.tsx`
- Test: `tests/e2e/driver.js`

**Interfaces:**
- `export interface CourseStep { kind: 'lesson' | 'quiz'; module: Module; lesson?: Lesson; done: boolean }`
- `export const courseSteps = (plan: LearningPlan): CourseStep[]`
- `export const upNext = (plan: LearningPlan): { steps: CourseStep[]; current: number } | null`. Here `current` is the current step's index within `steps`; the result is null when there is no current step.
- `UpNext` props: `{ plan; onOpenLesson(lesson, plan); onStartQuiz(module, plan); onShowAll(plan) }`.

- [ ] **Step 1: Write the failing tests** in `driver.js`.
  - In `dashboard says what to do next`, the main `h1` equals `Good <part>, Tester`, where `<part>` is worked out from the iframe's `Date` with the same hours.
  - In `dashboard at the end of a module points to its quiz`, Quinn first imports only "Empty Start", a plan whose first module has no lessons. On `/` the continue card says "Write the lessons" and there is no Up next card (Review Focus 3).
  - Then Quinn imports "Empty Start" again plus "Quiz Plan". Importing replaces the account's plans, and the dashboard focuses Quiz Plan because it has lessons left. Before that, Quinn imports "Half Written" (module Start: lesson X; module Later: no lessons). Its rows read `X 20 min`, `Quiz: Start` and stop there (Review Focus 2). Quiz Plan gains `preferences: { level: 'new', minutes: 10, depth: 'standard', goal: '' }`.

  **Before** the lessons are completed:
  - the rows read `A · 20 min` (current, `aria-current="step"`), `B · 20 min`, `Quiz: First`
  - there is no "Done" row
  - clicking the current row opens lesson A

  **After** completing A and B:
  - the rows read `B · Done`, `Quiz: First` (current), `C · 20 min`, `Quiz: Second`
  - clicking the quiz row starts writing the quiz, since it isn't written yet, so the page shows "Building your quiz" (Review Focus 1)
  - **Show all** opens `/plans/<id>`
- [ ] **Step 2:** Run the E2E. Expected: FAIL on the greeting and the missing Up next card.
- [ ] **Step 3:** Implement the helpers, `UpNext` and the WelcomeScreen layout (left column: `ContinueCard`, then `UpNext`), plus `onStartQuiz` from `MainView`.
- [ ] **Step 4:** Run CHECK, then the E2E. Expected: PASS, with all steps passing.
- [ ] **Step 5:** Commit: `feat: dashboard greeting and Up next list`

### Task 2: Sweep
- [ ] Seed a learner part-way through a long-titled course, using `seed.py` (open sign-up viewing copy). Sweep `/` at 390, 1366 and 2000 px, light and dark, plus the other accents. Expected: no findings.
