# Appearance Follows the Account Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Light/Dark and the accent chosen while signed in are saved to the account and applied wherever it signs in.

**Architecture:**
- Migration 016 adds `users.accent`.
- `updateUser` whitelists it, and `rowToUser` returns it.
- In the front end, `lib/theme.ts` gets:
  - `chooseMode`/`chooseAccent`: apply locally, then call the registered saver
  - `applyAccountLook(user)`
  - `saveLookWith(fn | null)`
- `App.tsx` registers the saver for the signed-in user and applies the account's look whenever the signed-in account changes.

**Tech Stack:** Express/TypeScript, MySQL, React. Tests: `tests/security.py` (API) and `tests/e2e/driver.js`, run with the workspace `e2e.sh`.

**Spec:** `docs/superpowers/specs/2026-11-30-appearance-account-design.md`

## Global Constraints
- Accent values: `blue purple pink orange green graphite`. Modes: `light dark`. `'system'` and `null` mean not chosen.
- No look changes for accounts that never chose.
- Saving is fire-and-forget. The local change never waits for the server.
- **CHECK:** `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22 bash -c 'npm run types && npm run lint && (cd frontend && npx vite build)'`
- **E2E:** the workspace `e2e.sh`. It passes with `DONE` and no `FAIL`/`ERRORS`/`CRASH`.
- **Migration:** rehearse on a copy of the running app's latest backup before deploying. Expected:
  - `016-account-accent` is applied once and not repeated on restart
  - row counts are unchanged
  - every `accent` is NULL

## Review Focus
1. **Signing out and in as a different account in the same tab.** The second account's saved look applies. With nothing saved, the browser's look stays; it is not reset to light and blue.
2. **A saved mode with no saved accent, or the reverse.** Only the saved one is applied.
3. **The pop-up open while the account's look arrives.** Its radios match what the page shows afterwards.
4. **A failed save** (offline, expired session). The look still changes locally, and there's no error pop-up or `alert()`.
5. **An import of an old backup without `accent`.** It leaves the saved accent alone.

Tests: 1 and 2 are pinned in the click-through (the account steps). 4 is covered by the click-through's existing expired-session step, which must still pass. 5 is pinned in `security.py`.

---

### Task 1: Saved on the account (API)

**Files:**
- `backend/services/migrations.ts`: `016-account-accent`
- `backend/services/mysqlService.ts`: `rowToUser.accent`; `updateUser` whitelists `accent`
- `backend/types.ts` and `frontend/src/types.ts`: `accent?: Accent | null`
- `backend/services/planService.ts`: export and import include `accent`
- Test: `tests/security.py`

- [ ] **Step 1:** Add `security.py` checks, after `isAdmin ignored`:
  - `look saved`: `PUT /users/{a}` with `{'defaultTheme': 'dark', 'accent': 'green'}` returns both
  - `bad accent ignored`: `{'accent': 'neon'}` keeps `'green'`
  - `look in export`: the export's `user.accent == 'green'`
  - `old backup keeps the accent`: importing `{'user': {'name': 'New'}, 'plans': [...]}` without `accent` keeps `'green'`
- [ ] **Step 2:** Run the fast setup loop plus `security.py` (or the E2E). Expected: the new checks FAIL (no `accent` field).
- [ ] **Step 3:** Implement the migration, the types, the whitelist, `rowToUser`, and export/import. Import passes `accent` only when present.
- [ ] **Step 4:** Run CHECK, then the E2E. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: the account keeps its light/dark mode and accent`

### Task 2: Applied on every device (front end)

**Files:**
- `frontend/src/lib/theme.ts`
- `frontend/src/components/Appearance.tsx`: use `chooseMode`/`chooseAccent`; follow `themechange` so its radios stay in step
- `frontend/src/App.tsx`
- Test: `tests/e2e/driver.js`, a new step `the look follows the account` placed after `settings: theme, delete a plan`:
  - As Tester, open Appearance, choose Dark and green, then Done. `/api/auth/me` shows `defaultTheme: 'dark'` and `accent: 'green'`.
  - **"Another device":** remove `theme` and `accent` from localStorage and reload. The page shows `data-theme="dark"` and `data-accent="green"`.
  - Choose Light and blue again (`finally`). The account now holds light and blue.
  - A new account, Robin (registered by `fetch`), has nothing saved. With the browser set to dark and pink, signing in as Robin keeps dark and pink. In the same tab, switching back to Tester applies light and blue (Review Focus 1 and 2). Restore Tester's token and the browser look in `finally`.
- [ ] **Step 1:** Write the step. **Step 2:** Run the E2E. Expected: FAIL (nothing is saved to the account).
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run CHECK, then the E2E. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: your look follows your account`

### Task 3: Sweep and migration rehearsal
- [ ] Sweep `/` and `/settings`: 390, 1366 and 2000 px, light and dark. Expected: no findings.
- [ ] Rehearse the migration on the latest backup of the running app (see Global Constraints).
