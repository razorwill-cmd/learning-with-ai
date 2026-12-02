<div align="center">

<img src="docs/logo.svg" width="76" alt="">

# Learning with AI

**Name anything you want to learn. Claude builds the course, teaches it the way a good teacher would,<br>quizzes you, and brings it back just before you forget.**

A self-hosted learning app for you, your family, your class or your team.<br>Your server, your data, your Claude key.

[![License: AGPL v3](https://img.shields.io/badge/license-AGPL_v3-40c8e0?style=flat-square)](LICENSE)
[![Runs with Docker](https://img.shields.io/badge/runs_with-Docker-40c8e0?style=flat-square)](#quick-start)
[![Powered by Claude](https://img.shields.io/badge/powered_by-Claude-40c8e0?style=flat-square)](https://www.anthropic.com/claude)

[A quick tour](#a-quick-tour) · [What it does](#what-it-does) · [Quick start](#quick-start) · [Updating](#updating) · [Options](#options)

</div>

<br>

<img src="docs/screenshots/lesson.webp" alt="A lesson in Learning with AI: the course's lesson with its key concepts, a highlighted passage, and the On this page contents with progress on the right">

## A quick tour

<table>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/dashboard.webp" alt="The dashboard: pick up where you left off, what's up next, review and weak spots"><br><b>Your dashboard.</b> Pick up where you left off, see what's next, and what's waiting in Review and Weak spots.</td>
<td width="50%" valign="top"><img src="docs/screenshots/course-map.webp" alt="A course drawn as a route of modules"><br><b>Every course is a route.</b> Twelve modules from first idea to capstone; each unlocks when you pass the one before.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/lesson-code.webp" alt="A lesson's Python example, run in the browser, with its output"><br><b>Code that runs in the lesson.</b> Python, with NumPy, pandas and Matplotlib, and JavaScript run right in the browser. Nothing to install.</td>
<td valign="top"><img src="docs/screenshots/lesson-diagram.webp" alt="A lesson with a diagram and a pause-and-think exercise"><br><b>Lessons that teach.</b> In depth, checked against sources, with diagrams, pictures and videos only where they help, and practice built in.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/teach-back.webp" alt="Teach it back: the learner's explanation and Claude's feedback"><br><b>Teach it back.</b> Explain the main idea in your own words; Claude says what you got right, what's missing, and one thing to try next.</td>
<td valign="top"><img src="docs/screenshots/highlight-note.webp" alt="A highlighted passage with a note"><br><b>Highlights and notes.</b> Mark any passage and add a note. Everything you mark collects in Notes, one tap from the lesson.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/weak-spots.webp" alt="Weak spots: the questions missed, with their right answers"><br><b>Weak spots.</b> The questions you keep missing, until you've answered them right twice in a row, with <i>Practice these</i> and <i>Explain it</i>.</td>
<td valign="top"><img src="docs/screenshots/review.webp" alt="Spaced review of quiz questions"><br><b>Spaced review.</b> Quiz questions come back just before you'd forget them. A few minutes a day keeps a whole course fresh.</td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/screenshots/phone-contents.webp" alt="On a phone: the lesson's contents in a sheet"><br><b>Made for phones too.</b> The lesson's contents, one tap away.</td>
<td width="33%" valign="top"><img src="docs/screenshots/phone-quiz.webp" alt="On a phone: a quiz with right and wrong answers so far"><br><b>Quizzes that keep score</b> as you go, and what you need to pass.</td>
<td width="33%" valign="top"><img src="docs/screenshots/phone-listen.webp" alt="On a phone: a lesson being read aloud, with a highlighted passage"><br><b>Listen.</b> The lesson read aloud in a natural Kokoro voice (or your device's own), with the page and its contents following along.</td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/appearance.webp" width="760" alt="The Appearance pop-up: Light, Dark or Mixed, and ten accent colors"><br><sub>Light, Dark or Mixed, with ten accent colors. Every picture here is Dark with Teal.</sub></p>

## What it does

**Learn**
- **Courses on any topic.** Name it, say how much you know and how long you have, and Claude writes an outline of modules and in-depth lessons, each checked for mistakes before you see it.
- **Courses from your own material.** Upload a PDF, Word file or text, or paste notes, and the course is built from that material.
- **Lessons that teach.** Key concepts up front, worked examples and "pause and think" moments, sources you can check, and diagrams, pictures and videos only where a lesson calls for them. Videos are checked to exist and to allow embedding.
- **Code you can run.** Python (with NumPy, pandas, Matplotlib and scikit-learn) and JavaScript run in the browser.
- **Listen.** A lesson read aloud, with pause, skip and speed: in natural Kokoro voices if your site runs them (see [Natural voices](#natural-voices-optional)), or your device's own voices, free.

**Practise**
- **Quizzes** at the end of each module, with explanations; pass one to unlock the next module.
- **Teach it back.** Explain a lesson's main idea in your own words, and Claude checks it against the lesson.
- **Explain it differently.** Any section again: simpler, with an example, or with another analogy.
- **Ask the tutor** about the lesson you're on.
- **Projects with feedback.** Each module has a hands-on brief; hand in your work and get teacher-style feedback as often as you like.

**Remember**
- **Spaced review** of quiz questions, with a count on the dashboard and in the menu.
- **Weak spots:** the questions you keep missing, until they stick.
- **Highlights and notes,** all in one place under Notes.
- **Streaks and reminders.** A daily learning streak, and an optional browser reminder on days you haven't studied.

**Keep and share**
- **Course book.** The whole course as a printable book or PDF, with a contents page and the quiz answer key. A 12-module course came out as a 139-page book.
- **Certificates** for passing every quiz in a course, with a public link anyone can open to check it's real.
- **Transcripts.** An official, printable record of your courses and scores, with a verify link.
- **Study together.** Invite people to your course and learn it side by side, plus a forum and live chat.

**Run it your way**
- **Self-hosted** with Docker: your data stays on your server.
- **Invite-only or open sign-up,** switchable from the Admin page, with daily spending limits so a public copy can't run up your Claude bill.
- **A sample course for new accounts,** "Learn How to Learn": six short lessons on how memory works that also show you around the app, at no AI cost.
- **Light, Dark or Mixed,** ten accent colors, and a layout that works from a phone to a wide screen.

## What you need

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose.
- A Claude API key from [console.anthropic.com](https://console.anthropic.com). Claude usage is billed to that account. As a rough guide:
  - A full lesson costs a few cents.
  - Smaller AI features, such as explanations and project feedback, cost about a cent each.

## Quick start

```bash
curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
```

The installer checks for Git and Docker, asks where to put the app (default `~/learning-with-ai`) and whether to turn on [natural voices](#natural-voices-optional), creates `.env` with fresh secrets, builds and starts the app, and prints your one-time setup code.

To skip the questions and use defaults, pass `--yes` (and optionally `--tts` for natural voices):

```bash
curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh -s -- --yes
```

<details>
<summary>Or install by hand</summary>

```bash
git clone https://github.com/razorwill-cmd/learning-with-ai.git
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

</details>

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
- **Listen:** reads the lesson aloud with pause, skip and speed, and a choice of voice: Kokoro voices when the site runs them, or your device's own.

### Certificates

- **Earn one** by passing every module's quiz in a course, then choosing *Get my certificate*.
- It shows **your name, the course, the number of modules, your quiz average and the date**.
- **Share it:** *Copy link* gives a public link anyone can open, no account needed, to check the certificate is real. The public page shows only those details. Or *Print or save as PDF*.
- **Remove it** at any time: the certificate and its link stop working. You can earn it again later, with a new link.

### Settings page (every user)

- **Appearance:** Light, Dark or Mixed (a dark sidebar and top bar around light pages), and one of ten accent colors: blue, indigo, purple, pink, red, orange, yellow, green, teal or graphite. It follows your account to every device.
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

### Natural voices (optional)

Listen can read lessons in 13 natural English voices (9 American, 4 British) from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), an open (Apache-2.0) speech model that runs on your own server, with no GPU and no cost per use. Without it, Listen uses each device's own voice.

To turn it on, add these two lines to `.env`, then build and start it:

```
COMPOSE_PROFILES=tts
TTS_URL=http://tts:8880
```

```bash
docker compose up -d --build
```

What to expect:
- **Image:** the speech image is about 2.8 GB. It holds PyTorch for processors, the model and the voices, so it runs offline, on a network of its own with the back end.
- **Speed:** on an ordinary processor, Kokoro makes speech about as fast as it is heard. A 4-core desktop processor makes 15 seconds of speech in 13 to 17 seconds. So Listen reads a sentence or two at a time: the first words take a few seconds, and it keeps up at normal speed. At 1.5× it may pause briefly the first time a lesson is read. It serves one listener at that pace, and more people listening at once hear gaps.
- **Cache:** what has been read once is kept, up to 1 GB and oldest first (`TTS_CACHE_MB` on the `tts` service), and then plays at once for everyone.
- **Threads:** the service uses all processor threads while it speaks. `TTS_THREADS` on the `tts` service limits that.
- **Updates:** `scripts/update.sh` updates the app but not the speech service. When `tts/` changes in a new version, run `docker compose up -d --build tts` as well.

**With an NVIDIA graphics card** Kokoro is much faster: on a GTX 1650 Super it makes speech about 16 times faster than it is heard, against about once on a 4-core processor. It needs two things:
- the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) on the server, with its device description (`sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml`)
- an image built for the card, about 10 GB, because CUDA PyTorch brings NVIDIA's libraries

Put this in a `compose.override.yaml` next to `compose.yaml`:

```yaml
services:
  tts:
    build:
      args:
        TORCH_INDEX: https://download.pytorch.org/whl/cu126
    devices: ["nvidia.com/gpu=all"]
```

Then run `docker compose up -d --build tts`. `GPU=1 IMAGE=… tests/tts/run.sh` checks that it really speaks on the card.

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
| Natural voices (optional) | Kokoro-82M in a small Python service (`tts/`), reached only by the back end |

### Checks and tests

```bash
npm install          # development tools only
npm run check        # type checks, lint, shell script checks
tests/e2e/run.sh     # full app test in a separate copy with a fake AI (no cost); CHROME=brave-browser to use Brave
tests/browser/run.sh # browser tests at desktop, laptop and phone sizes (no cost)
tests/update/run.sh  # the update and rollback scripts, on a throwaway copy of the app (port 8094)
tests/tts/run.sh     # the Kokoro speech service for real (builds its 2.8 GB image; runs it with no network)
```

The tests run in their own copy of the app on port 8091. They never touch your data or spend Claude credit.

The browser tests need only Docker. If Playwright isn't installed, they run inside Microsoft's Playwright image, which is about 3.7 GB and downloaded once.

## License

Copyright © 2026 William McFarland.

Learning with AI is free software under the [GNU Affero General Public License v3.0 or later](LICENSE). You may use, change and share it. If you run a changed version for other people over a network, you must offer them its source code under the same license.
