# First-run Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a new install becomes admin by signing up with a one-time setup code from the server log, then adds the Claude key on a guided screen.

**Architecture:**
- A small backend service, `setup.ts`, owns the code: it makes it, prints it, checks it and locks it.
- The register route asks it before the invite check.
- The front end reads `setup` from the sign-up status and the key status from `/api/admin/ai`.
- The key status is held by one hook in App and passed down.

**Tech Stack:** Express/TypeScript, MySQL, React/Vite/Tailwind. Tests: `tests/security.py` (API) and `tests/e2e/driver.js` (click-through), run by `tests/e2e/run.sh`.

**Spec:** `docs/superpowers/specs/2026-11-30-first-run-setup-design.md`

## Global Constraints
- **Code alphabet:** `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. The code has 12 characters, shown as `XXXX-XXXX-XXXX`.
- **Log line:** `Setup code: XXXX-XXXX-XXXX`. `run.sh` reads it with `sed -n 's/.*Setup code: \([A-Z0-9-]*\).*/\1/p' | tail -1`.
- **Messages:**
  - wrong code: `That setup code isn't right. Copy the newest one from the server log.`
  - setup already done: `This site is already set up. Ask its admin for an invite link.`
  - someone else is using the code: `Someone is setting up this site right now. Try again in a moment.` (409)
- **Studio rules:** one accent-filled action per screen; nothing under 12px; no sideways scroll at 390px.
- **No browser `confirm()` or `alert()`.**
- **CHECK (no Node on the host):** `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22 bash -c 'npm run types && npm run lint && (cd frontend && npx vite build)'`
- **E2E:** `.superpowers/sdd/2026-11-30-first-run-setup/e2e.sh`. It wraps `TMPDIR=/home/william/.cache/learning-with-ai-tests LWA_TEST_PROJECT=lwa-studio LWA_TEST_PORT=8097 CHROME=brave-browser tests/e2e/run.sh`, which passes with `DONE` and no `FAIL`/`ERRORS`/`CRASH`.

## Review Focus
1. Two sign-ups with the right code at the same moment: exactly one admin is made, and the other gets a clear refusal.
2. An invite-only site with no users: a sign-up with no invite and no code is refused. Before this change, it was allowed.
3. A failed account creation with the right code (a duplicate email, say) leaves the code usable, so setup can still finish.
4. A non-admin opening `/setup` lands on the dashboard. An admin who pressed "Do this later" isn't sent back to `/setup` on every dashboard visit in that session.
5. An existing install with an admin: no code is printed, no setup field is shown, and nothing changes for its users.

---

### Task 1: Setup code on the server

**Files:**
- Create: `backend/services/setup.ts`
- Modify:
  - `backend/services/invites.ts`: `signupStatus` adds `setup`; remove the `noUsersYet` bypass in `claimInvite` and in `inviteOnly`
  - `backend/services/mysqlService.ts`: `createUserWithEmailAndPassword(name, email, password, isAdmin = false)`
  - `backend/server.ts`: the register route; call `announceSetup()` after `loadApiKey()`
- Test files:
  - `tests/security.py`
  - `tests/e2e/run.sh`
  - `tests/e2e/compose.test.yaml`: drop `ANTHROPIC_API_KEY: fake`
  - `tests/e2e/fake-ai.js`: answer `GET /v1/models`

**Interfaces:**
- Produces:
  - `needsSetup(): Promise<boolean>`
  - `announceSetup(): Promise<void>`
  - `claimSetup(code: unknown): Promise<null | { release(): void; finish(): void }>`. It returns `null` when no code is given. It throws an `Error` with `status` 403 or 409.
  - `signupStatus()` returns `{ inviteOnly, invite, setup }`.

- [ ] **Step 1:** Make the test changes. In `run.sh`:
  - pass `SETUP_CODE` (read from the log) to `security.py`
  - after `security.py`, demote every admin with `dc exec -T db … "UPDATE users SET isAdmin = 0"`
  - after the restart, open `driver.html?setup=<new code>`

  Add `security.py` checks at the very top, for the test copy only (`BASE` set), before any other sign-up:
  - `setup code in the log`: `SETUP_CODE` is not empty
  - `status asks for setup`: `/auth/signup` → `setup is True`
  - `wrong setup code refused`: 403, and that email can't sign in
  - `one admin from parallel setup`: 4 parallel sign-ups with the code (in lower case and without dashes, to prove the code is normalized) → exactly one 201 with `isAdmin`; the others are 403 or 409
  - `setup done`: status `setup is False`, and the code now gets 403
  - `admin saves the AI key`: `PUT /admin/ai/key` with `sk-ant-test-` plus 24 zeros → `configured`
- [ ] **Step 2:** Run the E2E. Expected: the new checks FAIL (there's no `setup` field and no log line).
- [ ] **Step 3:** Implement `setup.ts`, the invites change, `isAdmin` in `createUser…`, the register route and `fake-ai` `/v1/models`. In the register route:
  1. claim the setup code
  2. if there is none, claim the invite
  3. create the user
  4. if creation fails, release both
- [ ] **Step 4:** Run CHECK, then the E2E. Expected: the security checks PASS. The click-through must still give 67/67 (the AI key now comes from the database).
- [ ] **Step 5:** Commit: `feat: setup code makes the first admin`

### Task 2: Sign-up page and sign-in notice

**Files:**
- Modify:
  - `frontend/src/services/db.ts`: `SignupStatus.setup`; `registerUser(…, invite?, setupCode?)` returns the user
  - `frontend/src/hooks/useAuth.ts`: `register(…, invite?, setupCode?)`; the admin notice
  - `frontend/src/components/Register.tsx`
  - `frontend/src/views/AuthScreens.tsx`
- Test: `tests/e2e/driver.js`, with a new step `first-run setup: sign-up` placed after `transcript withdraw` and run signed out. The code comes from `new URLSearchParams(location.search).get('setup')`.
  - On `/register`, it sees `Setup code (only if you run this site)`.
  - A wrong code shows `isn't right`.
  - The right code, with a new email, shows `Your admin account is ready. Sign in to finish setting up.`
  - Check `looks()` and `fits()` on the sign-up page.

- [ ] **Step 1:** Write the step. **Step 2:** Run the E2E. Expected: FAIL on `Setup code`.
- [ ] **Step 3:** Implement it. While `status.setup`:
  - On an invite-only site with no valid invite, the title is `Set up this site`, the code is required, and the hint is `It's printed in the server log when the app starts. On the server, run: docker compose logs backend | grep "Setup code"`.
  - Otherwise, the field is optional.
  - The field goes first. Its id is `setup-code`, and it uses `autoComplete="off"` and `spellCheck={false}`.
- [ ] **Step 4:** Run CHECK, then the E2E. Expected: PASS. **Step 5:** Commit: `feat: sign up with the setup code`

### Task 3: Add your Claude key screen

**Files:**
- Create:
  - `frontend/src/hooks/useAiSetup.ts`: `useAiSetup(user) → { needsKey: boolean | null; later: boolean; setLater(): void; saved(status): void }`. Only admins fetch the status. `later` is kept in `sessionStorage` under `lwa-setup-later` (wrapped in try/catch).
  - `frontend/src/components/SetupView.tsx`
- Modify:
  - `frontend/src/lib/paths.ts`: `setup: '/setup'`
  - `App.tsx`: pass `setup` to MainView
  - `MainView.tsx`: route `/setup`, admins only; on home, an admin with `needsKey && !later` goes to `/setup`
  - `WelcomeScreen.tsx`: a `Finish setting up` notice for admins while `needsKey`
  - `usePageTitle`: the name for `/setup`
- Test: `driver.js`, continuing the setup step as `first-run setup: add the key`.
  - First, remove the saved key with the admin's token (`fetch` login, then `DELETE /api/admin/ai/key`).
  - Sign in through the form, which lands on `/setup` and shows `Add your Claude key`. Run `looks()` and `fits()`.
  - Press `Do this later`. The dashboard shows `Finish setting up`, and a reload of `/` stays on the dashboard.
  - Open the notice's link to `/setup`, fill `#setup-key` with the test key and press `Save key`. Expect `You're all set`. `Start your first plan` leads to the dashboard, and the notice is gone.
  - Also, in the `unknown addresses are handled` step, `visit('/setup')` as a learner shows `Dashboard`.

- [ ] **Step 1:** Write the step. **Step 2:** Run the E2E. Expected: FAIL on `Add your Claude key`.
- [ ] **Step 3:** Implement it. The page has three numbered steps. Its links open console.anthropic.com in a new tab (`rel="noreferrer"`), and it carries one cost line. `Save key` is the only accent action until the key is saved. After that, `Start your first plan` is the accent action, and `Make an invite link` is quiet and shown only when invite-only. The Admin page remains the place to change the key later.
- [ ] **Step 4:** Run CHECK, then the E2E. Expected: PASS. **Step 5:** Commit: `feat: guided screen to add the Claude key`

### Task 4: README and sweep
- **Files:** `README.md` ("First account and admin", the `.env` table line for `ANTHROPIC_API_KEY`, the `make-admin.sh` lines) and the workspace `sweep.py` (add `/setup` and `/register` signed out).
- [ ] Update the README.
- [ ] Run the headless sweep at 390, 1366 and 2000 px in light and dark. Expected: no findings.
- [ ] Commit: `docs: first-run setup in the README`
