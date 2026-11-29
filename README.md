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
- **Certificates.** Pass every quiz in a course to earn one, with a public link anyone can use to check it.
- **Streaks and reminders.** A daily learning streak, plus an optional browser reminder on days you haven't studied.
- **Tutor chat, notes, a forum, and studying a course with others.**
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
- `ANTHROPIC_API_KEY`: optional, because you can add the key later on the Admin page.

Start the app:

```bash
docker compose up -d --build --wait
```

Open http://localhost:8095.

### First account and admin

On a new, empty copy, the first account can be made without an invite. Make yours, then give it admin rights:

```bash
scripts/make-admin.sh you@example.com
```

Sign out and back in. The **Admin** page lets you:
- set the Claude API key (stored encrypted)
- make invite links
- remove users, plans and posts

### Inviting people

Sign-up is invite-only by default:
1. On the Admin page, press **Make invite link**. You can choose how long it lasts: 1, 7 or 30 days.
2. Send the link to the person. Each link works once.

To let anyone sign up, set `SIGNUP=open` in `.env` and run `docker compose up -d` again.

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

## Settings

All settings are in `.env`. [`.env.example`](.env.example) explains each one, including:
- the daily spending limits per user and for the whole app (`AI_DAILY_LIMIT_*`)
- the Claude models used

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
tests/e2e/run.sh     # full app test in a separate copy with a fake AI (no cost)
tests/browser/run.sh # browser tests at desktop, laptop and phone sizes (no cost)
```

The tests run in their own copy of the app on port 8091. They never touch your data or spend Claude credit.

## License

Copyright © 2026 William McFarland.

Learning with AI is free software under the [GNU Affero General Public License v3.0 or later](LICENSE). You may use, change and share it. If you run a changed version for other people over a network, you must offer them its source code under the same license.
