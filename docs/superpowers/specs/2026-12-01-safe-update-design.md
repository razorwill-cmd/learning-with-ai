# Safe update script and browser tests in Docker — short design

Approved 2026-12-01 ("Approve, download it"): the owner approved the design and the ~2 GB Playwright image download.

## Why
Every update so far was done by hand, in the same steps each time:
1. back up and check the backup
2. count rows
3. build the new version
4. rehearse any database change on a copy
5. keep a rollback
6. switch
7. verify

Self-hosters have none of that: the README only says `docker compose up -d --build`. Separately, three browser
tests (Playwright) can't run on a machine without Node and Chrome, which is how this project is developed.

## Goals
- `scripts/update.sh`: one command that deploys the checked-out version safely, and switches back on its own if
  the new version doesn't come up healthy.
- `scripts/rollback.sh`: go back to the previous version on request.
- The browser tests run inside Microsoft's Playwright image, with nothing installed on the host.

Non-goals:
- pulling code (people run `git pull` themselves; the script deploys what is checked out)
- zero-downtime switching
- restoring the database automatically (a restore throws away newer data, so it stays a deliberate manual step)

Anti-goal: an update that leaves the app down or loses rows without saying so loudly.

## Approaches
- **A bash script around `docker build` and `docker compose` (chosen).** It needs only Docker, which the app
  already requires, and it works for both layouts below.
- A Node-based or Makefile updater. Rejected: Node isn't on the host, and make adds nothing here.

## Design
**`scripts/update.sh [--app-dir DIR] [--ref REF] [--yes]`**

- **Layouts.** In the normal one-folder install, the app directory is the checkout itself. In the owner's split
  setup (source in `~/learning-with-ai-src`, running copy in `~/learning-with-ai` with `image:` tags), `--app-dir`
  names the running copy.
- **The version to deploy:** `--ref`, default `HEAD`. It is exported with `git archive`, so uncommitted edits
  and other branches never leak in.

**Steps** (each printed as a plain numbered line):
1. **Check the app.**
   - Its backend and frontend containers must be running. The image each one runs from (name and id) is
     recorded.
   - The app must answer on its published port.
   - Running AI jobs are mentioned, since the switch waits for them for up to about 2 minutes.
2. **Back up the database** to `~/learning-with-ai-backups/db-DATE-before-update.sql.gz` (or `$BACKUP_DIR`), and
   check that the dump is complete.
3. **Count rows** in the main tables.
4. **Build the new version** (the app keeps running): `docker build` for the backend and frontend, tagged
   `<image>:next`. Each image is labelled with the commit it was built from.
5. **Rehearse** when the database code changed since the running version (`backend/services/migrations.ts` or
   `db/`), or when that can't be told (the running image has no commit label):
   - restore the new backup into a throwaway in-memory copy
   - start the new backend on it
   - require that it starts, that no rows are lost, and that a restart repeats no migration
6. **Ask for confirmation** (skipped with `--yes`), then **switch**:
   - tag the running images `:previous`, plus `:before-DATE`
   - tag `:next` as the running tags
   - run `docker compose up -d`
7. **Verify:**
   - the app answers within 3 minutes
   - the backend stays running
   - each row count is at least what it was
   - any database migrations that ran are listed

**Results:**
- If step 7 fails: switch back to `:previous` automatically, check that the old version answers, and say
  plainly what happened, where the backup is, and that the database was left as it is.
- Exit codes:
  - 0: updated
  - 1: stopped before switching (nothing changed)
  - 2: rolled back
  - 3: the rollback also failed (urgent)

**`scripts/rollback.sh [--app-dir DIR] [--yes]`**
- Swaps the running images back to `:previous`, starts them, and checks that the app answers.
- It doesn't touch the database. It prints the backup restore command for anyone who needs it.

**Browser tests in Docker**
- `tests/browser/run.sh` runs `npx playwright test` inside `mcr.microsoft.com/playwright:v1.65.1-noble`, which
  matches `@playwright/test` 1.65.1:
  - with host networking, to reach the test copy on 127.0.0.1
  - as the current user
  - with the bundled Chromium (`PW_CHANNEL=chromium`; `playwright.config.mjs` reads `PW_CHANNEL` and defaults
    to `chrome`)
- With Node and Playwright installed locally, it runs them directly, as before.
- The specs are updated if they no longer match the app.

**Docs:** the README gets "Updating" and "Rolling back" sections, and the test section mentions the Docker runner.

## Left to the builder
Output wording, which tables are counted, and how the test harness fakes a broken release.
