# Safe and clear for new learners Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- costs shown only to admins
- locks that explain themselves
- one styled confirmation dialog instead of the browser's
- the Studio leftovers
- an Admin page check

**Architecture:**
- Small edits in the owning components.
- A `ConfirmProvider` (React context) around the app, exposing `useConfirm()`, which returns a promise.
- The click-through (`tests/e2e/driver.js`) proves each change.

**Tech Stack:** React 18, Tailwind 3, the e2e click-through, and the headless sweep script.

**Spec:** `docs/superpowers/specs/2026-11-30-safe-and-clear-design.md`

## Global Constraints

- **Where to work:** worktree `~/learning-with-ai-studio`, branch `safe-and-clear`, from `main` at 96724fb.
- **CHECK:** `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22 bash -c 'npm run types && npm run lint && (cd frontend && npx vite build)'`
- **E2E:** `LWA_TEST_PROJECT=lwa-studio LWA_TEST_PORT=8097 CHROME=brave-browser tests/e2e/run.sh`. It passes on `DONE` with no `FAIL` lines.
- **Studio rules still hold:**
  - 4.5:1 text contrast
  - one accent button per screen
  - focus styles at 3:1
  - printed documents (`.paper`) unchanged
- **Exact wording** (quoted verbatim):
  - "Opens when you pass Module N's quiz"
  - "Opens after the lesson before"
  - "Takes a little longer"
  - "Export a backup first"

## Review Focus

1. **The confirmation dialog must never trap the user or confirm by accident.**
   - Expected: focus starts on Cancel; Enter on Cancel cancels; Escape and an outside click cancel; focus returns to the button that opened it.
   - Pinned in Task 3.
2. **No browser `confirm()` left anywhere.** Pinned in Task 3: the click-through records any call as an error.
3. **An admin must still see costs.** Pinned in Task 1 by a code path check, plus the Task 5 sweep as an admin.

---

### Task 1: Costs only for admins
**Files:** `frontend/src/views/MainView.tsx`, `frontend/src/components/StartPlan.tsx` (new prop `showCosts: boolean`), `frontend/src/components/LearningPlanView.tsx`, `tests/e2e/driver.js`
- [ ] **Step 1: failing test.** After "dashboard says what to do next", add step "learners see no talk of costs":
  - On the plan page, open Plan settings, then on `/start?topic=Costs`, assert `!/\b(cents?|costs?)\b/i.test(text())`.
  - Return to the plan.
- [ ] **Step 2:** Run E2E. Expected: FAIL.
- [ ] **Step 3:**
  - Pass `showCosts={user.isAdmin}` to StartPlan.
  - In LearningPlanView use `user.isAdmin`.
  - Non-admin wording: "Lessons show their sources and stay current. Each one takes a little longer." and "Adds sources. Takes a little longer."
- [ ] **Step 4:** Run E2E and CHECK. Expected: pass. **Step 5:** commit.

### Task 2: Locks explain themselves
**Files:** `LearningPlanView.tsx` (ModuleStep, lesson rows), `RouteMap.tsx`, `tests/e2e/driver.js`
- [ ] **Step 1: failing test.** In "dashboard at the end of a module points to its quiz", sign the fresh learner in before completing lessons. Then:
  - Visit the plan and expect "Opens after the lesson before" and "Opens when you pass Module 1's quiz".
  - Click Map and expect the Module 2 stop's `title` to include the same module text, then click Outline.
  - Then complete the lessons and continue as before.
- [ ] **Step 2:** Run E2E. Expected: FAIL.
- [ ] **Step 3: implement.**
  - **Locked module:** a muted line under its description.
  - **Locked lesson row:** right-side text "Opens after the lesson before".
  - **Map stop:** `title` and `aria-label` gain the reason.
- [ ] **Step 4:** Run E2E and CHECK. **Step 5:** commit.

### Task 3: One confirmation dialog
**Files:**
- **Create:** `frontend/src/components/Confirm.tsx`. It exports `ConfirmProvider` and `useConfirm(): (o: { title: string; body: string; action: string; danger?: boolean; backup?: () => void }) => Promise<boolean>`.
- **Modify:**
  - `index.tsx` wraps `<App/>` in the provider
  - `useLearning.ts`, `SettingsView.tsx`, `AdminView.tsx`, `Transcript.tsx`, `Certificate.tsx`, `InvitesPanel.tsx`, `AiKeyPanel.tsx`
  - `tests/e2e/driver.js`
- [ ] **Step 1: failing test.**
  - **Record any `confirm()`:** in `visit()` and at start, set `F.contentWindow.confirm = () => { errors.push('browser confirm() used'); return true; }`, so any browser pop-up fails "no page errors".
  - **Delete a plan:** in "settings: theme, delete a plan", after `click('Delete T')`, expect `[role=alertdialog]` with focus on its Cancel button, then `click('Delete plan')`.
  - **Delete all is offered safely:** before deleting T, `click('Delete all plans')`, expect "Export a backup first", then `click('Cancel')`; the dialog closes and nothing is deleted.
  - **Withdraw a transcript:** in "transcript withdraw", after `click('Withdraw')`, `click('Withdraw transcript')`.
- [ ] **Step 2:** Run E2E. Expected: FAIL. The old pop-ups are recorded and no dialog appears.
- [ ] **Step 3: implement.**
  - **Dialog behavior:** a portal; `role="alertdialog"` and `aria-modal`; `aria-labelledby` and `aria-describedby`; `#root` gets `inert` while it's open; Escape and an outside click cancel.
  - **Buttons:**
    - focus starts on Cancel
    - the action is `btn-danger` when `danger`, otherwise `btn-primary`
    - an optional "Export a backup first" (`btn-quiet`) calls `backup()` and leaves the dialog open
  - **Replace all nine `window.confirm` uses** with clear titles and bodies.
- [ ] **Step 4:** Run E2E and CHECK. **Step 5:** commit.

### Task 4: Studio leftovers
**Files:** `Appearance.tsx`, `public/theme.js`, `lib/theme.ts`, `index.html` (meta stays as the default), `styles.css`, the h1–h3 `font-medium` → `font-semibold` changes (not in CourseBook, Certificate or Transcript), `README.md`, `icons/SunIcon.tsx` and `icons/MoonIcon.tsx` (delete), `LessonView.tsx` (drawer: portal plus `#root` inert), `tests/e2e/driver.js`
- [ ] **Step 1: failing tests.**
  - **"the look survives a reload":** `meta[name=color-scheme]` content equals the mode.
  - **"appearance pop-up":**
    - the button has `aria-haspopup="dialog"`
    - with `root.dataset.accent='green'` and no storage, a reopened pop-up marks Green as checked
  - **"menus stay on screen on a phone":** at 390px the Appearance sheet is the full window width.
  - **`looks()`:** any visible h1 outside `.paper` has font-weight ≥ 600.
  - **"lesson reads cleanly":** while the drawer is open, `#root` is inert.
- [ ] **Step 2:** Run E2E. Expected: FAIL.
- [ ] **Step 3:** Implement as listed in the spec.
- [ ] **Step 4:** Run E2E and CHECK. **Step 5:** commit.

### Task 5: Admin page check and the full sweep
- [ ] Start a viewing copy. Make a demo admin with an SQL update in the test copy's database, sign in again, and add `/admin` to the sweep's pages.
- [ ] Run the full sweep: every page, 3 widths, 2 modes, the accents, 360/375 phones. Look at the Admin page by eye. Fix any findings at their cause.
- [ ] Run CHECK and E2E. Commit fixes. Stop the viewing copy.
