# Safe Update and Browser Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two things:
- `scripts/update.sh` deploys a checked-out version: backup, rehearsal, a rollback tag, then switch, verify, and switch back automatically on failure.
- `scripts/rollback.sh` reverses it.
- The Playwright browser tests run in Docker.

**Architecture:**
- Bash only, around `docker build`, `docker tag` and `docker compose --project-directory`.
- Image names come from the running containers (`docker inspect .Config.Image`), so both layouts work with one code path.
- The test harness builds an "old" app from an older commit in a throwaway app directory, under its own compose name and port. It then updates it, breaks it, and rolls it back.

**Tech Stack:** bash, Docker Compose, MySQL client inside the db container; Playwright 1.65.1 (image `mcr.microsoft.com/playwright:v1.65.1-noble`).

**Spec:** `docs/superpowers/specs/2026-12-01-safe-update-design.md`

## Global Constraints
- **Never touch the real app.** No `learning-with-ai` project, no port 8095 and no `learning-with-ai-*` images in tests. The test app uses compose name `lwa-uptest`, port 8094 and images `lwa-uptest-backend` and `lwa-uptest-frontend`.
- Exit codes:
  - 0: updated
  - 1: stopped before switching
  - 2: rolled back
  - 3: the rollback failed
- Backups go to `${BACKUP_DIR:-$HOME/learning-with-ai-backups}`, named `db-YYYYmmdd-HHMMSS-before-update.sql.gz`. In tests, `BACKUP_DIR` points into the test cache.
- Scripts must pass shellcheck: `docker run --rm -v "$PWD":/mnt -w /mnt koalaman/shellcheck:stable scripts/*.sh tests/*.sh tests/e2e/*.sh tests/browser/*.sh tests/update/*.sh`.
- Temporary files go in `${TMPDIR:-/tmp}`. Tests run with `TMPDIR=/home/william/.cache/learning-with-ai-tests`.

## Review Focus
1. **A backup that fails or comes back empty** (database not running, disk full): stop before building, with exit code 1.
2. **The new backend crash-loops after the switch:** roll back automatically, the old version answers again, exit code 2.
3. **Two updates in a row, or a rollback straight after an update:** `:previous` always means the version that ran just before.
4. **The app not running when the script starts:** a clear message, exit code 1, nothing built.
5. **Secrets:** nothing from `.env` is printed.

Tests:
- 2 and 3 are pinned in `tests/update/run.sh`.
- 4 is pinned (run with the app stopped).
- 1 and 5 go to review, plus a check that the output never contains the test's `DB_PASSWORD` or `JWT_SECRET`.

---

### Task 1: Browser tests in Docker
**Files:** `tests/browser/run.sh`, `playwright.config.mjs` (`channel: process.env.PW_CHANNEL || 'chrome'`), and the specs if they are out of date.
- [ ] Run `tests/browser/run.sh` (with the pulled image) and read the failures.
- [ ] Make it run in the container (host network, current user, `PW_CHANNEL=chromium`). Fix specs that no longer match the app, keeping what each one checks. Record each spec change as a ruling.
- [ ] Expected: all specs pass in all three projects (desktop, laptop, phone).
- [ ] Commit: `test: run the browser tests in Playwright's Docker image`

### Task 2: update.sh and rollback.sh
**Files:** create `scripts/update.sh`, `scripts/rollback.sh` and `tests/update/run.sh`.

- [ ] **Step 1: write `tests/update/run.sh`.**

  **Setup:**
  - Make a throwaway app directory: the repo's `compose.yaml` with `name: lwa-uptest`, `image:` tags in place of `build:`, and port 8094, plus a `.env` with throwaway secrets and `SIGNUP=open`.
  - Build images from `68b6513` (before migration 016) as `lwa-uptest-*:latest` and start them.
  - Seed one user, one imported course and one note.

  **Checks:**
  - **(a) The app isn't running:** `update.sh` exits 1 and says to start it.
  - **(b) Update to HEAD with `--yes`:**
    - exit 0
    - a complete backup exists
    - the output says the rehearsal passed and that migration 016 was applied
    - the running backend image carries HEAD's commit label
    - `:previous` is the old image id
    - row counts are unchanged
    - the app answers
  - **(c) A broken release:** a throwaway clone whose backend exits at start, updated with `--yes`:
    - exit 2
    - the output says it rolled back
    - the running backend is the image from (b), and the app answers
  - **(d) `rollback.sh --yes`:** the running backend is the old `68b6513` image (`:previous` after b). The app answers.
  - **(e)** Nothing in any output contains the test secrets.
  - **Teardown:** `docker compose down -v` on the test app, then remove the test images and the app directory.
- [ ] **Step 2:** Run it. Expected: FAIL (`scripts/update.sh` doesn't exist).
- [ ] **Step 3:** Implement `update.sh` and `rollback.sh` as in the spec.
- [ ] **Step 4:** Run it. Expected: PASS for every check. Run shellcheck.
- [ ] **Step 5:** Commit: `feat: safe update and rollback scripts`

### Task 3: Docs and the whole suite
- [ ] README: the "Updating" and "Rolling back" sections, and the Docker note for browser tests.
- [ ] Run the click-through suite. Expected: as before.
- [ ] Commit: `docs: updating, rolling back and browser tests`
