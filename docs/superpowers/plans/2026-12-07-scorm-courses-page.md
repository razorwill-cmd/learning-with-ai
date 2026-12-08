# SCORM Courses page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** SCORM courses get a page of their own (`/scorm-courses`) with a sidebar link, and the dashboard keeps only a due-soon line.

**Architecture:** One shared, per-user list of SCORM courses (a small hook over `GET /api/scorm`) feeds the new page, the
sidebar link and the dashboard line. The dashboard's card markup moves into its own component, reused by the page.
Ordering and counting are plain functions in `frontend/src/lib/scormCourses.ts`. No backend change.

**Tech Stack:** React + TypeScript (Vite), Tailwind classes as used today; Playwright for the browser checks.

**Spec:** docs/superpowers/specs/2026-12-07-scorm-courses-page-design.md

## Global Constraints

- Address `/scorm-courses`; browser title "SCORM Courses · Learning with AI" (via `usePageTitle`).
- Visible words, exactly: sidebar "SCORM Courses"; page heading "SCORM Courses"; page line "Interactive SCORM 1.2 &
  2004 modules assigned by your admin"; empty "No SCORM courses yet."; admin link in the empty page "Upload one in
  Admin"; dashboard line "`N` SCORM course(s) due soon", plus " · `O` overdue" when O > 0, and the link "Open SCORM
  Courses".
- Done = status `passed` or `completed`. Assigned = `pkg.cohort` is set. Due soon = assigned, not done, `cohort.dueAt`
  set and ≤ now + 7 days (overdue: `dueAt` < now).
- Order on the page: not done with a due date (soonest first, so overdue lead), then not done without one, then
  done; ties keep the server's order.
- Sidebar number = assigned and not done; its accessible name "SCORM Courses, N to do". The link shows only when
  there is at least one SCORM course.
- Every learner still sees every package; admin pages and classes are unchanged. No backend change.
- Never commit `tests/e2e/driver.js`. Commit as razorwill-cmd <razorwill@icloud.com>.

## Review Focus

- A course a class assigned with no due date: counted in the sidebar, never in the due-soon line, listed after the
  dated ones. (Pinned in Task 1's test: "PW … NoDate".)
- Status `failed` or `incomplete` on an assigned course: still "to do", never sorted with the done ones.
- Signing out and in as someone else in the same tab: the shared list must not show the last person's statuses
  (the store is keyed by user id and reset when it changes).
- `GET /api/scorm` failing (server down, offline): the page must not claim "No SCORM courses yet." while it has
  never loaded; it keeps the last list it had.
- Many courses or long titles at phone width: no sideways scrolling (pinned: the spec's scrollWidth check at three
  sizes).

---

### Task 1: The page, the sidebar link, and the shared list

**Files:**
- Create: `frontend/src/lib/scormCourses.ts`, `frontend/src/hooks/useScormCourses.ts`,
  `frontend/src/components/ScormCourseCard.tsx`, `frontend/src/components/ScormCoursesView.tsx`,
  `tests/browser/scorm-courses.spec.mjs`
- Modify: `frontend/src/lib/paths.ts` (add `scormCourses: '/scorm-courses'`), `frontend/src/hooks/usePageTitle.ts`
  (title), `frontend/src/views/MainView.tsx` (route), `frontend/src/components/Sidebar.tsx` (item after "Current
  plan"; aria wording "to do" for it), `frontend/src/components/WelcomeScreen.tsx` (use `ScormCourseCard` for now),
  `tests/browser/run.sh` (an admin and a learner for the suite)

**Interfaces:**
- Produces, in `frontend/src/lib/scormCourses.ts`:
  `isScormDone(pkg: ScormPackageSummary): boolean`,
  `orderScormCourses(list: ScormPackageSummary[]): ScormPackageSummary[]`,
  `scormToDo(list: ScormPackageSummary[]): number`,
  `scormDueSoon(list: ScormPackageSummary[], now: number): { count: number; overdue: number }`
- Produces, in `frontend/src/hooks/useScormCourses.ts`:
  `useScormCourses(userId: string): { courses: ScormPackageSummary[]; loaded: boolean; reload: () => void }` — one
  module-level store per user id (one fetch in flight; every caller re-renders on change; reset when the user id
  changes), reloaded on the window events `lwa:features-changed` and `lwa:scorm-changed`;
  `notifyScormChanged(): void` dispatches `lwa:scorm-changed`. A failed fetch keeps the last list; `loaded` turns
  true after the first attempt either way.
- Produces: `ScormCourseCard({ pkg, onOpen }: { pkg: ScormPackageSummary; onOpen: (pkg: ScormPackageSummary) => void })`
  — the dashboard's current card button, moved as is; `ScormCoursesView({ user }: { user: AppUser })`.
- `tests/browser/run.sh` exports `LWA_ADMIN_EMAIL`, `LWA_ADMIN_PASSWORD` (the admin, signed up with the copy's
  setup code from the backend log, as `tests/e2e/run.sh`'s `code()` reads it) and `LWA_LEARNER_EMAIL`,
  `LWA_LEARNER_PASSWORD` (a plain sign-up), all throwaway, and passes the four into the Playwright container
  with `-e`. Two sign-ups for the whole suite, not one per screen size (sign-ups are limited to 10 per 15 minutes).

- [ ] **Step 1: Write the failing test** `tests/browser/scorm-courses.spec.mjs`, test `'SCORM courses have a page of
  their own'`, run at all three sizes. Setup: log in both people (`POST /api/auth/login`); as admin upload
  `reader/tests/small.zip` (its manifest has no title, so the file name is the title) six times with
  `X-File-Name` `PW-<run>-Overdue.zip`, `…-Soon.zip`, `…-Later.zip`, `…-NoDate.zip`, `…-Free.zip` and `…-Done.zip`
  (`<run>` = `Date.now()`; titles become "PW <run> Overdue" and so on); create classes with the learner as the only
  member (`POST /api/admin/cohorts` `{ name, scormPackageId, dueAt, memberIds }`): Overdue now − 2 days, Soon
  now + 3 days, Later now + 30 days, Done now + 2 days, NoDate no due date; Free gets no class; the learner saves
  Done as passed (`PUT /api/scorm/<id>/cmi` `{ cmi: { 'cmi.core.lesson_status': 'passed', 'cmi.core.score.raw':
  '90' } }`). Everything after setup runs in `try`, and `finally` deletes this run's packages
  (`DELETE /api/admin/scorm/:id`). As the learner:

```js
await page.goto('/scorm-courses');
await expect(page.getByRole('heading', { name: 'SCORM Courses', level: 1 })).toBeVisible();
await expect(page).toHaveTitle('SCORM Courses · Learning with AI');
await expect(page.getByText('Interactive SCORM 1.2 & 2004 modules assigned by your admin')).toBeVisible();
const titles = await page.locator('[data-scorm-title]').evaluateAll(els => els.map(e => e.dataset.scormTitle).filter(t => t.startsWith(`PW ${run} `)));
expect(titles.slice(0, 3)).toEqual([`PW ${run} Overdue`, `PW ${run} Soon`, `PW ${run} Later`]);
expect(new Set(titles.slice(3, 5))).toEqual(new Set([`PW ${run} NoDate`, `PW ${run} Free`]));
expect(titles[5]).toBe(`PW ${run} Done`);
await expect(page.locator(`[data-scorm-title="PW ${run} Overdue"]`)).toContainText('Overdue (');
await expect(page.locator(`[data-scorm-title="PW ${run} Done"]`)).toContainText('90%');
if (width >= 1024) await expect(page.getByRole('link', { name: 'SCORM Courses, 4 to do' })).toBeVisible();
else { await page.getByRole('button', { name: 'Open menu' }).click(); await expect(page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'SCORM Courses, 4 to do' })).toBeVisible(); await page.getByRole('button', { name: 'Close menu' }).click(); }
await page.locator(`[data-scorm-title="PW ${run} Free"] button`).click();   // opens the player
await page.getByRole('button', { name: /Exit/ }).click();                   // and back to the page
await expect(page.getByRole('heading', { name: 'SCORM Courses', level: 1 })).toBeVisible();
expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
```

  After `finally` has deleted the packages (the suite's copy has no others), on `page.reload()`: the page shows "No SCORM courses yet."
  with no "Upload one in Admin" link for the learner, and the sidebar has no "SCORM Courses" link (desktop sizes);
  as the admin, the empty page has the link "Upload one in Admin" to `/admin`. `pageerror`s collected throughout
  must be `[]`.

- [ ] **Step 2: Run it to see it fail**

  Run: `TMPDIR=/home/william/.cache/learning-with-ai-tests tests/browser/run.sh scorm-courses`
  Expected: FAIL at the first heading check (no page at `/scorm-courses` yet), at all three sizes.

- [ ] **Step 3: Implement** the four Produces above, the path, title, route (inside the signed-in routes, next to
  `paths.podcasts`) and the sidebar item (an existing icon; hidden when `courses.length === 0`; count
  `scormToDo(courses)`, with the same accessible name in the desktop `item()` and the phone menu's `row()`). The page shows the heading with the count, the line, then a grid of `ScormCourseCard`s in
  `orderScormCourses` order, each in an `<li data-scorm-title={pkg.title}>`; nothing but the heading until
  `loaded`; the player (`ScormPlayerModal`) as the dashboard opens it, and on close `notifyScormChanged()`. The
  dashboard keeps its section for now, using `ScormCourseCard`.

- [ ] **Step 4: Run it to see it pass**, then `npx tsc --noEmit -p frontend && npx eslint frontend/src` (in
  `node:22-bookworm-slim`, as before) and shellcheck on `tests/browser/run.sh`.
  Expected: the spec passes at all three sizes; no type errors; no new lint warnings; shellcheck clean.

- [ ] **Step 5: Commit** — "SCORM Courses: a page of its own, with a sidebar link".

### Task 2: The dashboard keeps only a due-soon line

**Files:**
- Modify: `frontend/src/components/WelcomeScreen.tsx` (both layouts), `tests/browser/scorm-courses.spec.mjs`,
  `docs/MANUAL.md` (the dashboard intro line near "assigned **SCORM courses**", section 2.5, and its contents entry)

**Interfaces:**
- Consumes: `useScormCourses`, `scormDueSoon`, `paths.scormCourses` from Task 1.

- [ ] **Step 1: Extend the test** (same spec, before the page checks): as the learner, if they have no plans yet, the
  first-run dashboard (`/`) has the region "SCORM courses due soon" reading "2 SCORM courses due soon · 1 overdue"
  (Overdue and Soon; Later is 30 days out, NoDate has no date, Done is done); then import one plan for them
  (`POST /api/users/<id>/import`, as `plan-map.spec.mjs` does) if they have none, and the everyday dashboard shows
  the same words; in both, no heading "SCORM courses" (the old section); its link "Open SCORM Courses" leads to
  `/scorm-courses`.

- [ ] **Step 2: Run it to see it fail** — `tests/browser/run.sh scorm-courses`. Expected: FAIL, no region "SCORM
  courses due soon".

- [ ] **Step 3: Implement** — `WelcomeScreen` drops its SCORM list, player and fetch, and in both layouts, where the
  list was, shows `<section aria-label="SCORM courses due soon">` only when `scormDueSoon(courses, Date.now()).count
  > 0`, with the words from Global Constraints and the link. Then the manual: the dashboard shows that line, and
  SCORM courses have their page (sidebar "SCORM Courses").

- [ ] **Step 4: Run it to see it pass**, the whole browser suite (`tests/browser/run.sh`), types and lint.
  Expected: every spec passes at all three sizes; no type errors; no new lint warnings.

- [ ] **Step 5: Commit** — "Dashboard: SCORM courses move to their page; a due-soon line stays".
