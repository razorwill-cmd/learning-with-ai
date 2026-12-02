# Learning with AI

A self-hosted learning app. Name a topic, or upload your own notes, and Claude builds a full course:
modules, in-depth lessons taught the way a teacher would, quizzes, hands-on projects, and a tutor you can ask questions.

![A lesson with Python code that runs in the browser, and its output](docs/screenshots/lesson-code.png)

| | |
|---|---|
| ![Dashboard with the course map](docs/screenshots/dashboard.png) | ![A lesson with an embedded video](docs/screenshots/lesson-video.png) |
| **Dashboard.** Your courses, progress, streak and review queue, with the course drawn as a route of modules. | **Lessons with media.** Diagrams, pictures and videos appear only where a lesson calls for them. |
| ![End-of-lesson quiz](docs/screenshots/lesson-quiz.png) | ![Course outline](docs/screenshots/course-outline.png) |
| **Quizzes.** Each lesson ends with a check of what you learned; questions you miss come back later. | **Course outline.** Modules and lessons, with what's done and what's next. |

<details>
<summary>More screens</summary>

![A lesson's text, with key concepts and an outline of the page](docs/screenshots/lesson-text.png)
![The landing page](docs/screenshots/landing.png)

</details>

## What it does

- **Courses on any topic.** Each course has an outline of modules and lessons. Lessons are long and in depth, and are checked for mistakes before you see them.
- **Courses from your own material.** Upload a PDF, Word file or text, or paste notes, and the course is built from that material.
- **Diagrams, pictures and videos, but only where a lesson calls for them.** Pictures come from Wikipedia and videos from YouTube. Each video is checked to exist and to allow embedding.
- **Code you can run in the lesson.** Python (with NumPy, pandas, Matplotlib and scikit-learn) and JavaScript run in the browser, with nothing to install.
- **Adaptive teaching.**
  - *Explain it differently* rewrites a section: simpler, with an example, or with another analogy.
  - Quiz questions you miss come back in later lessons.
  - Spaced review keeps older material fresh.
- **Projects with feedback.** Each module has a hands-on brief. Hand in your work and get teacher-style feedback as often as you like.
- **Course book.** The whole course as a printable book or PDF, with a contents page and the quiz answer key. For example, a 12-module course on building and training AI models came out as a 139-page book.
- **Certificates you can share.** Pass every quiz in a course to earn one, then share its public link (anyone can open it to check it's real) or save it as a PDF.
- **Transcripts.** An official, printable record of your chosen courses and quiz scores, with a link anyone can open to check it.
- **Streaks and reminders.** A daily learning streak, plus an optional browser reminder on days you haven't studied.
- **Study together.** Invite other users to your course and learn it side by side, sharing progress.
- **Active learning tools.** *Teach it back*: explain a lesson's main idea in your own words, and Claude says what you got right and what's missing. *Highlights*: mark passages and add notes, collected in Notes. *Listen*: your device reads the lesson aloud, free. *Weak spots*: the questions you keep missing, to practise until they stick.
- **Tutor chat, notes and a forum.**
- **A sample course for new accounts:** "Learn How to Learn", six short lessons on how memory works that also show you around the app. It costs no AI credit. Older accounts can add it from **Help → Sample course**.
- **Invite-only sign-up** and daily spending limits, so a public copy can't run up your Claude bill.

## What you need

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose.
- A Claude API key from [console.anthropic.com](https://console.anthropic.com). Claude usage is billed to that account. As a rough guide:
  - A full lesson costs a few cents.
  - Smaller AI features, such as explanations and project feedback, cost about a cent each.

## Run it

```bash
git clone <this repository> learning-with-ai
cd learning-with-ai
cp .env.example .env
```

Then fill in `.env`:
- `DB_PASSWORD` and `JWT_SECRET`: make each one with `openssl rand -hex 32`.
- `ANTHROPIC_API_KEY`: optional, because the app asks for the key when you set it up.

Start the app:

```bash
docker compose up -d --build --wait
```

Open http://localhost:8095.

### First account and admin

A new copy has no admin yet. Until it has one, the server prints a one-time **setup code** in its log, so only the person running the server can claim the site, even if someone else reaches it first.

1. Read the code:

   ```bash
   docker compose logs backend | grep "Setup code" | tail -n 1
   ```

   If nothing shows yet, the app is still starting: wait a few seconds and run it again.

2. Open the app, choose **Create account**, and enter the code with your details. Your account becomes the admin, and the code stops working.
3. Sign in. A screen walks you through adding your Claude API key. You can also press **Do this later** and add it on the Admin page.

Each restart prints a new code while the site still has no admin; the command above shows the newest. Already have an account on a copy that has no admin yet (an upgrade from an older version)? Skip the code and run `scripts/make-admin.sh you@example.com` instead, then sign out and back in. The code also stands in for an invite, so it works on an invite-only site.

The **Admin** page lets you:
- set the Claude API key (stored encrypted)
- make invite links
- remove users, plans and posts

### Inviting people

Sign-up is invite-only by default:
1. On the Admin page, press **Make invite link**. You can choose how long it lasts: 1, 7 or 30 days.
2. Send the link to the person. Each link works once.

To let anyone sign up, choose **Anyone** under **Who can sign up** on the Admin page. It asks first, because every account can use your Claude key, up to the daily limits. Switch back to **Invite only** at any time; invite links keep working either way. (`SIGNUP` in `.env` only sets the starting value, before an admin picks one.)

## Putting it online

The app listens only on `127.0.0.1:8095`. To serve it on a domain, put a reverse proxy with HTTPS in front of it. For example, a Caddyfile:

```
learn.example.com {
    reverse_proxy 127.0.0.1:8095
}
```

Then set `APP_URL=https://learn.example.com` in `.env`.

HTTPS is required for:
- browser reminders
- running Python in lessons

## Updating

```bash
git pull
scripts/update.sh
```

`scripts/update.sh` moves the running app to the version you just pulled, carefully:
1. Backs up the database to `~/learning-with-ai-backups` (or `BACKUP_DIR`) and checks the backup is complete.
2. Counts the rows in the main tables.
3. Builds the new version while the app keeps running.
4. If the update changes the database, rehearses it first on a throwaway copy of your data.
5. Asks before switching, and keeps the running version as `:previous`.
6. Checks the new version: it answers, its back end stays up, and no rows are missing.

If the new version isn't healthy, it switches back to the one that was running on its own and says so.
- Add `--yes` to skip the question.
- If the app runs from another folder than this checkout, add `--app-dir /path/to/that/folder`.
- The first update after installing always rehearses, and so does any update after a manual `docker compose up --build`, because only this script records which version an image is.
- Add `--ref BRANCH_OR_TAG` to deploy something other than what is checked out, and set `UPDATE_WAIT=SECONDS` to give a slow server longer than 180 seconds to come up.
- It stops at once without `--yes` when it can't ask you (no terminal), and only one update or rollback runs at a time.
- It switches only the app's own services (backend and frontend), never the database. If `compose.yaml` or `.env.example` changed in the new version, it says so: copy those changes into your own files yourself.
- Its backups go to `~/learning-with-ai-backups/before-update/`, apart from `scripts/backup.sh`'s, and it keeps the newest 3 rollback images (`:before-DATE`).
- Exit codes: 0 updated, 1 stopped before switching (nothing changed), 2 the new version failed and the old one runs again, 3 switching back failed too (look at the backend log).

### Rolling back

`scripts/rollback.sh` goes back to the version that ran before the last update. Run it again to go forward.

It doesn't change the database: database changes are kept, and older versions work with them. To put the data back exactly as it was, restore the backup the update made (see [Backups](#backups)).

## Options

### When you create a course

| Option | Choices |
|---|---|
| Topic | Anything you want to learn |
| Goal | Optional: what you want to be able to do by the end |
| Your level | New to it · I know some basics · Experienced |
| Lesson length | 10, 20 or 40 minutes |
| Depth | Quick overview · Full course · In depth |
| Your own material | Optional: upload a PDF, Word file or text, or paste notes, and the course is built from it |
| Check lessons against the web | Adds sources to each lesson; costs a few cents more per lesson |

### For each course

On the course page (owner only):

- **Check new lessons against the web:** turn sources on or off for lessons not written yet.
- **Write one step ahead:** prepares the next lesson, quiz or module while you study, so it's ready when you get there.
- **Invite someone to study with you:** click *Invite someone* and enter the email of a person who already has an account on the app. The invite appears on their *Invitations* page to accept or decline; once they accept, you both see the course and share progress on it. (On an invite-only copy, send them a sign-up invite link from the Admin page first.)

### While you learn

- **Explain it differently:** rewrite any section simpler, with an example, or with another analogy.
- **Run and edit code:** Python (with NumPy, pandas, Matplotlib and scikit-learn) and JavaScript run in the browser.
- **Ask the tutor** about the lesson you're on.
- **Save a lesson** as PDF or Markdown.
- **Course book:** the whole course as one printable book with a contents page and the quiz answer key. Print it or save it as a PDF from the course's book page. A 12-module course on building and training AI models came out as a 139-page book; lessons not written yet are listed as such.
- **Review:** spaced review of questions you missed, with a count on the dashboard.
- **Weak spots:** questions you got wrong, until you've answered them right twice in a row in Review, with *Practice these* and *Explain it*.
- **Teach it back:** at the end of a lesson, explain its main idea in your own words for Claude to check (one call, never needed to finish).
- **Highlights and notes:** select lesson text to highlight it or add a note; find them all under Notes → Highlights.
- **Listen:** reads the lesson aloud with your device's voices, with pause, skip and speed.

### Certificates

- **Earn one** by passing every module's quiz in a course, then choosing *Get my certificate*.
- It shows **your name, the course, the number of modules, your quiz average and the date**.
- **Share it:** *Copy link* gives a public link anyone can open, no account needed, to check the certificate is real. The public page shows only those details. Or *Print or save as PDF*.
- **Remove it** at any time: the certificate and its link stop working. You can earn it again later, with a new link.

### Settings page (every user)

- **Appearance:** light or dark, and an accent color (blue, purple, pink, orange, green or graphite).
- **Reminders:** an optional daily browser reminder on days you haven't studied.
- **AI models:** shows which Claude model does what.
- **Backup:** save your plans and profile to a file, or bring them back (importing replaces your current plans).
- **Transcript:** issue an official, printable record of chosen courses and scores with a verify link anyone can open; withdraw it any time. It's a snapshot: later progress needs a new one.
- **Your plans:** delete all your plans.
- **Reset the app** (admins only): deletes every user, plan and post on the server, for everyone.

### Admin page

- **Claude API key:** save or replace it (stored encrypted); it takes the place of the one in `.env`.
- **Invites:** make single-use invite links with a note for who they're for, valid for 1, 7 or 30 days; see which were used and by whom; cancel unused ones.
- **Users, plans and posts:** see and remove them across the app.

To make someone else an admin, run `scripts/make-admin.sh their@email` on the server (`--remove` takes it away). They sign out and back in to see the change.

### Server settings (`.env`)

All in `.env`. [`.env.example`](.env.example) explains each one.

| Setting | Default | What it does |
|---|---|---|
| `DB_PASSWORD` | — | Database password (any long random value) |
| `JWT_SECRET` | — | Signs sign-ins and encrypts the saved API key; changing it signs everyone out |
| `ANTHROPIC_API_KEY` | — | Optional; an admin can save one on the Admin page instead |
| `APP_URL` | `http://localhost` | The address people use to reach the app |
| `SIGNUP` | `invite` | Who can sign up at first. `invite`: new accounts need an invite link (or, on a new site, the setup code). `open`: anyone can sign up. The Admin page can switch it later, and then its choice wins |
| `SAMPLE_COURSE` | `on` | `off`: new accounts don't get the sample course |
| `AI_DAILY_LIMIT_PER_USER_USD` | `1` | Daily Claude spending limit per user, in US dollars |
| `AI_DAILY_LIMIT_TOTAL_USD` | `3` | Daily Claude spending limit for the whole app |
| `CLAUDE_MODEL_MAIN` | `claude-sonnet-5-5` | Writes lessons, quizzes, projects and the tutor's replies |
| `CLAUDE_MODEL_FAST` | `claude-haiku-5-5` | Research, video search, answer checks and the topic of the day |

## Backups

`scripts/backup.sh` saves the database to `~/learning-with-ai-backups`. Set `BACKUP_DIR` to save it somewhere else. It keeps the newest 14 copies.

To restore one:

```bash
gunzip -c BACKUP.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db'
```

`scripts/backup-to-drive.sh` makes a weekly copy to an external drive: the database, code and Docker images. The drive is set with `BACKUP_DRIVE`.

`.env` is never included in backups, so keep a copy of it somewhere safe.

## How it is built

| Part | Built with |
|---|---|
| Front end | React, TypeScript, Vite and Tailwind, served by nginx |
| Back end | Node.js, Express and TypeScript |
| Database | MySQL 8.4. Database changes are applied automatically at startup (`backend/services/migrations.ts`). |
| AI | The Anthropic SDK. Lessons, quizzes, projects and the tutor use Claude Sonnet. Research and quick checks use Claude Haiku. |
| Code runner | Pyodide and a JavaScript sandbox, each in a Web Worker |

### Checks and tests

```bash
npm install          # development tools only
npm run check        # type checks, lint, shell script checks
tests/e2e/run.sh     # full app test in a separate copy with a fake AI (no cost); CHROME=brave-browser to use Brave
tests/browser/run.sh # browser tests at desktop, laptop and phone sizes (no cost)
tests/update/run.sh  # the update and rollback scripts, on a throwaway copy of the app (port 8094)
```

The tests run in their own copy of the app on port 8091. They never touch your data or spend Claude credit.

The browser tests need only Docker. If Playwright isn't installed, they run inside Microsoft's Playwright image, which is about 3.7 GB and downloaded once.

## License

Copyright © 2026 William McFarland.

Learning with AI is free software under the [GNU Affero General Public License v3.0 or later](LICENSE). You may use, change and share it. If you run a changed version for other people over a network, you must offer them its source code under the same license.
