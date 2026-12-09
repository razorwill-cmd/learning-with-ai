<div align="center">

<img src="docs/logo.svg" width="84" alt="Learning with AI logo">

<h1>Learning with AI</h1>

<p>
  <strong>Name anything you want to learn. AI builds the course, teaches it like a real mentor,<br>quizzes you, and brings concepts back right before you forget.</strong>
</p>

<p>
  A fast, calm, self-hosted learning platform for individuals, families, classrooms, and teams.<br>
  Your server. Your data. Your choice of AI (<strong>Claude</strong>, <strong>OpenAI</strong>, <strong>Gemini</strong>, or local <strong>Ollama</strong>).
</p>

<p>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-40c8e0?style=flat-square&logo=docker&logoColor=white" alt="Runs with Docker"></a>
  <a href="#ai-providers"><img src="https://img.shields.io/badge/AI-Claude%20%7C%20OpenAI%20%7C%20Gemini%20%7C%20Ollama-40c8e0?style=flat-square" alt="AI Providers"></a>
  <a href="#natural-voices--talking-teacher"><img src="https://img.shields.io/badge/Voices-Kokoro--82M%20Offline-40c8e0?style=flat-square" alt="Offline Kokoro Voices"></a>
  <a href="https://github.com/razorwill-cmd/learning-with-ai/releases"><img src="https://img.shields.io/github/v/release/razorwill-cmd/learning-with-ai?style=flat-square&color=40c8e0" alt="Latest Release"></a>
  <a href=".github/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/razorwill-cmd/learning-with-ai/ci.yml?label=CI&style=flat-square" alt="CI Status"></a>
  <a href="#license"><img src="https://img.shields.io/badge/License-Free%20Personal%20%7C%20Paid%20Business-40c8e0?style=flat-square" alt="License"></a>
</p>

<p>
  <a href="#quick-start"><strong>Quick Start</strong></a> ·
  <a href="#visual-tour"><strong>Visual Tour</strong></a> ·
  <a href="#whats-inside"><strong>Features</strong></a> ·
  <a href="#how-learning-with-ai-compares"><strong>Compare</strong></a> ·
  <a href="#ai-providers"><strong>AI Providers</strong></a> ·
  <a href="#natural-voices--talking-teacher"><strong>Natural Voices</strong></a> ·
  <a href="#architecture--development"><strong>Architecture</strong></a> ·
  <a href="docs/MANUAL.md"><strong>Complete Manual</strong></a>
</p>

</div>

<br>

<p align="center">
  <img src="docs/screenshots/dashboard.webp" alt="Learning with AI Dashboard in Dark Teal theme showing active course progress, module quiz score trend, Review queue, Weak spots, and 52-week Study activity heatmap">
  <br>
  <sub><b>Your calm command center.</b> Resume your active lesson, track quiz mastery, clear spaced reviews, drill weak spots, and build momentum on a 52-week study heatmap.</sub>
</p>

---

## Why Learning with AI?

Generic chatbots hand you a wall of text and forget what you missed tomorrow. Static course platforms can't adapt to what you already know or turn your own textbooks, PDFs, and notes into guided practice.

**Learning with AI** turns any subject — or any **PDF (up to 1,000 pages), Word doc, Markdown note, web article, or YouTube video** — into a structured, interactive course with a **photorealistic talking teacher**, live code execution, spaced repetition, and team LMS tools, all running privately on your own hardware.

<table>
<tr>
<td width="50%" valign="top">

### Learn Deeper, Faster
- **4-Step Course Builder & PDF Remixer** — Generate structured courses in **11 languages**, upload textbooks/syllabi with inline page citations `(p. 14)`, or take a 5-question **Test Out** diagnostic to skip what you already know.
- **Photorealistic Talking Teacher & Offline Voices** — Listen to any lesson with real studio human instructors (**Marcus**, **Elena**, **Dr. Lin**) featuring real-time Web Audio lip-sync, natural blinking, and 13 offline **Kokoro-82M** voices (CPU or NVIDIA GPU).
- **Interactive Lessons, Labs & Code Runner** — Web-checked lessons with Shiki syntax highlighting, on-demand Mermaid diagrams, **3D Depth Explorer**, narrated **Explainer videos**, and sandboxed browser **Python (NumPy/pandas/Matplotlib/scikit-learn), JS & Simulation Labs**.
- **2-Host Podcast Studio** — Produce on-demand episodes (*Deep Dive, Debate, Rapid Cram, ELI5*) with live **Interrupt & Ask** voice call-in, customizable hosts, and one-click MP3/WAV export.

</td>
<td width="50%" valign="top">

### Remember, Practice & Host
- **Spaced Retention Engine** — Keyboard-driven **Today's Review**, perspective-flipping **3D Flashcards** (Anki CSV + TTS), **5-Min Sprint**, **Weak Spots** adaptive mini-lessons, and **2 weekly Streak Freezes**.
- **Knowledge Map, Analytics & AI Study Planner** — Explore cross-course concept constellations colored by live memory strength, inspect forgetting-curve forecasts, and auto-rebalance deadlines with `.ics` export.
- **Socratic AI Tutor & Roleplay Simulator** — Context-aware shadcn chat drawer with **Mock Interview ("Grill me")**, realistic voice/text **Roleplay Scenarios** with 4-dimension rubric debriefs, and **Teach It Back** feedback.
- **Teams, Classrooms & White-Label Hosting** — Self-hosted **WebRTC Live Meet** (Green Room, screen share, recording, side chat), **Cohorts & AI Quizzes**, **SCORM 1.2/2004 + xAPI LRS**, **Verifiable Transcripts**, **OIDC/SSO**, and live **White-Label Logo & Branding** upload.

</td>
</tr>
</table>

---

## Visual Tour

> All screenshots below use the **Dark + Teal** theme — one of 30 built-in look combinations (`Light`, `Dark`, or `Mixed` × 10 accent colors).

### Spotlight: Photorealistic Talking Teacher Studio

<p align="center">
  <img src="docs/screenshots/teacher-avatar.webp" alt="Lesson view with Listen player and photorealistic Talking Teacher Studio card showing Marcus speaking with live audio equalizer, playback controls, and caption">
  <br>
  <sub><b>A real-person presence while you listen.</b> Switch between <b>Marcus</b>, <b>Elena</b>, and <b>Dr. Lin</b> (auto-matched to your Kokoro voice), drag or expand the studio card, control playback directly on-screen, and follow crisp unclipped live captions.</sub>
</p>

### Desktop Experience

<table>
<tr>
<td width="50%" valign="top">
  <img src="docs/screenshots/setup-wizard.webp" alt="4-step course setup wizard with PDF, Word, Markdown, text, and URL or YouTube import">
  <br><b>Set up any course in four steps.</b> Name a topic or drop in a textbook PDF, Word document, Markdown notes, web article, or YouTube link — then choose your starting level and lesson pace.
</td>
<td width="50%" valign="top">
  <img src="docs/screenshots/course-map.webp" alt="Interactive Course Route Map showing module stops, progress, and quick actions">
  <br><b>Every course is a route.</b> Navigate modules as an interactive map or outline, jump into <b>Test Out</b>, <b>Roleplay Simulator</b>, <b>Course Podcast</b>, <b>Course Book</b>, or one-click <b>SCORM 1.2</b> export.
</td>
</tr>
<tr>
<td valign="top">
  <img src="docs/screenshots/lesson-code.webp" alt="Lesson reading view with syntax-highlighted Rust code block and right-hand On this page progress rail">
  <br><b>Lessons built for comprehension.</b> Crisp Shiki syntax highlighting, web-verified sources, inline interactive Python/JS runners, <i>Explain differently</i>, and an interactive <b>On this page</b> progress rail.
</td>
<td valign="top">
  <img src="docs/screenshots/tutor-chat.webp" alt="Rebuilt shadcn AI Tutor floating drawer with Tutor and Grill me modes alongside a lesson">
  <br><b>Context-aware AI Tutor &amp; Grill Me mode.</b> Ask questions with full awareness of your current lesson, switch into Socratic <b>Grill me</b> interview mode, change languages mid-chat, or speak by voice.
</td>
</tr>
<tr>
<td valign="top">
  <img src="docs/screenshots/knowledge-map.webp" alt="Personal Knowledge Map constellation displaying 144 concepts across courses colored by live memory strength">
  <br><b>Your personal Knowledge Map.</b> Every concept across all your courses in one interactive constellation — colored by live memory strength (strong, fading, weak) with cross-course bridges and SVG export.
</td>
<td valign="top">
  <img src="docs/screenshots/analytics.webp" alt="Learning Analytics showing retention rate, quiz average, 8-week learning velocity chart, and forgetting-curve forecast">
  <br><b>Learning Analytics &amp; forgetting-curve forecast.</b> Track estimated retention vs. measured quiz mastery, monitor 8-week velocity, rescue at-risk concepts in one click, or export a Markdown report.
</td>
</tr>
<tr>
<td valign="top">
  <img src="docs/screenshots/review.webp" alt="Today's Review keyboard-driven spaced repetition quiz screen">
  <br><b>Today's Review &amp; 3D Flashcards.</b> One keyboard-driven queue (<code>1–4</code>) interleaves due quiz questions and 3D flip flashcards right before you forget them, with TTS read-aloud and streaks.
</td>
<td valign="top">
  <img src="docs/screenshots/weak-spots.webp" alt="Weak spots drill screen with adaptive mini-lessons and flashcard capture">
  <br><b>Weak spots &amp; Adaptive Mini-Lessons.</b> Missed questions stay here until you nail them twice in a row — with Self-Test mode, 1-click <code>+ Flashcard</code>, and AI-diagnosed adaptive re-explanations.
</td>
</tr>
<tr>
<td valign="top">
  <img src="docs/screenshots/podcasts.webp" alt="2-Host Podcast Studio with Deep Dive, Debate, Rapid Cram, and ELI5 Story formats">
  <br><b>2-Host Podcast Studio.</b> Produce full-course or module episodes in <i>Deep Dive</i>, <i>Debate</i>, <i>Rapid Cram</i>, or <i>ELI5 Story</i> format — with live audio-reactive Studio Cams, voice call-in, and MP3/WAV download.
</td>
<td valign="top">
  <img src="docs/screenshots/planner.webp" alt="AI Study Planner with target finish date, daily time budget slider, and live pace preview">
  <br><b>AI Study Planner.</b> Pick a course, target deadline, and daily time budget — see live pace previews, auto-rebalance your 7-day rolling schedule as you learn, and export to <code>.ics</code> calendar.
</td>
</tr>
<tr>
<td valign="top">
  <img src="docs/screenshots/admin-branding.webp" alt="Admin Console White-Label Branding and Logo Upload with live 5-surface preview">
  <br><b>Admin Console &amp; White-Label Branding.</b> Upload custom light/dark logos with live 5-surface previews (sidebar, sign-in, favicon, PWA icon), manage cohorts, gradebooks, AI spend limits, and OIDC/SSO.
</td>
<td valign="top">
  <img src="docs/screenshots/login-card.webp" alt="Clean shadcn base Card Login screen in Dark Teal theme">
  <br><b>Polished shadcn/ui throughout.</b> Fast, distraction-free authentication cards, keyboard command search (<code>Ctrl+K</code>), real-time SSE notifications, and crisp dark/light contrast everywhere.
</td>
</tr>
</table>

### Installable Mobile PWA

<table>
<tr>
<td width="33%" valign="top">
  <img src="docs/screenshots/phone-dashboard.webp" alt="Mobile PWA Home Dashboard in Dark Teal theme">
  <br><b>Study anywhere.</b> Install straight to your home screen like a native app and read opened lessons offline.
</td>
<td width="33%" valign="top">
  <img src="docs/screenshots/phone-lesson.webp" alt="Mobile PWA Lesson screen with Interactive Lab, Explainer, and Listen controls">
  <br><b>Full lesson toolkit on phone.</b> Interactive labs, explainers, reading comfort controls, and section drawer.
</td>
<td width="33%" valign="top">
  <img src="docs/screenshots/phone-listen.webp" alt="Mobile PWA Lesson with Kokoro Listen audio player bar active">
  <br><b>Hands-free listening.</b> Offline Kokoro voices (<b>Puck</b>, <b>Bella</b>, and 11 more) with speed controls and live scrolling.
</td>
</tr>
</table>

### Themes & Accent Colors

<p align="center">
  <img src="docs/screenshots/appearance.webp" width="800" alt="Appearance picker showing Light, Dark, and Mixed themes with ten accent color swatches and Dark Teal selected">
  <br>
  <sub><b>Light, Dark, or Mixed</b> — paired with ten accent colors synced to your account across devices.</sub>
</p>

---

## Quick Start

**Requirements:** [Docker](https://docs.docker.com/get-docker/) (with Docker Compose v2) and Git.

Install and start everything with one command:

```bash
curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
```

The installer checks Git and Docker, asks where to install (default `~/learning-with-ai`), lets you enable optional local AI extras, generates `.env` with fresh random secrets (`chmod 600`), starts the stack, and prints your one-time admin setup code.

### Optional Offline Extras

All extras run privately inside isolated internal Docker networks on your own machine — **no GPU required**:

| Extra | What It Adds | Image Size |
|---|---|---|
| **Natural Voices (`--tts`)** | 13 offline [Kokoro-82M](#natural-voices--talking-teacher) voices for Listen, Talking Teacher, Voice Tutor, Podcasts & Explainers | ~850 MB *(~6 GB w/ NVIDIA CUDA)* |
| **3D Depth Explorer (`--depth`)** | Interactive 3D parallax tilt for lesson illustrations (Depth Anything V2 Small ONNX) | ~210 MB |
| **Explainer Videos (`--explainer`)** | `▶ Explainer` — short narrated visual animations generated per lesson (Rust renderer) | ~750 MB |

Want a completely unattended install with every extra enabled?

```bash
curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh -s -- --yes --all
```

<details>
<summary><strong>Or install manually with Git &amp; Docker Compose</strong></summary>

```bash
git clone https://github.com/razorwill-cmd/learning-with-ai.git
cd learning-with-ai
cp .env.example .env
```

Edit `.env` and fill in:
- `DB_PASSWORD` and `JWT_SECRET` — generate each with `openssl rand -hex 32`.
- `ANTHROPIC_API_KEY` — optional; you can enter your Claude key (or configure OpenAI / Gemini / Ollama) inside the web UI on first sign-in.

Build and start the stack:

```bash
docker compose up -d --build --wait
```

</details>

### First Run: Claim Your Admin Account

1. Open **http://localhost:8095** (if installing manually, fetch your one-time setup code with `docker compose logs backend | grep "Setup code" | tail -n 1`).
2. Click **Sign Up**, enter the setup code along with your details, and sign in.
3. Add your **Claude API key** on the guided setup screen — or click **Do this later** to configure **OpenAI, Gemini, or local Ollama** under **Admin → AI & System**.

> [!TIP]
> Pre-built multi-architecture Docker images (`linux/amd64` and `linux/arm64` for Apple Silicon / Raspberry Pi) are published automatically to GitHub Container Registry (`ghcr.io/razorwill-cmd/learning-with-ai-backend` and `ghcr.io/razorwill-cmd/learning-with-ai-frontend`).

---

## What's Inside

| Learn & Create | Practice & Retain | Host, Teach & Share |
|---|---|---|
| **4-step course wizard** tailored to topic, prior knowledge, depth, and 11 output languages | **Test Out placement** — 5-question diagnostic skips modules you already know | **Team & Classroom Cohorts** — course assignments, due-date countdowns, **AI Cohort Quizzes + downloadable Admin Cheat Sheets**, live A–F gradebook, instant nudges & CSV export |
| **Textbook & Syllabus Remixer** — PDFs up to 1,000 pages with inline page citations, `.docx`, Markdown, web URLs, and YouTube links | **Knowledge Map & Learning Analytics** — live concept constellation, 8-week velocity, forgetting-curve forecast & **52-week Study Heatmap** | **Self-Hosted WebRTC Live Meet & Chat** — Pre-Join Green Room, active speaker glow, spotlight pin, screen sharing, host moderation, reactions, local recording & 25 MB side-chat attachments |
| **Photorealistic Talking Teacher & Offline TTS** — Marcus, Elena, and Dr. Lin animated at 60fps from live Web Audio visemes + 13 Kokoro voices | **Today's Review, 3D Flashcards & Weak Spots** — interleaved queue, Anki CSV import/export, 5-Min Sprint, adaptive mini-lessons & Streak Freezes | **White-Label Branding & OIDC/SSO** — live app name/logo upload (light & dark variants, dynamic favicon & PWA icon) + Authentik, Authelia, Pocket ID, or Google login |
| **2-Host Podcast Studio** — 4 episode formats, live Studio Cams, voice call-in (*Interrupt & Ask*), and MP3/WAV export | **Socratic Tutor & Roleplay Simulator** — *Grill me* mock interviews, rubric-scored voice/text scenarios, Exam mode & spoken *Teach it back* | **SCORM 1.2/2004 + xAPI LRS**, **Verifiable Official Transcripts**, **Public Portfolios**, **Printable Course Books (PDF)**, and zero-AI-cost **Cloneable Share Links** |

---

## How Learning with AI Compares

<p align="center">
  <img src="docs/screenshots/comparison-chart.png" alt="Feature Comparison Matrix comparing Learning with AI against Moodle, Canvas LMS, NotebookLM, Quizlet Plus, TalentLMS, Teachable, and Khanmigo">
</p>

<details>
<summary><strong>View full feature comparison table</strong></summary>

| Capability | **Learning with AI** | **Moodle** | **Canvas LMS** | **NotebookLM** | **Quizlet Plus** | **TalentLMS** | **Teachable** | **Khanmigo** |
|---|---|---|---|---|---|---|---|---|
| **Self-hosted &amp; data ownership** | ✅ 1-command Docker (`amd64`/`arm64`) | ✅ Self-hosted (heavier) | ⚠️ Mostly SaaS | ❌ Cloud only | ❌ Cloud only | ❌ Cloud SaaS | ❌ Cloud SaaS | ❌ Cloud only |
| **Pricing** | Free personal / commercial license | Free OSS (+ hosting) | Free OSS / SaaS | Free / Google One AI | ~$36/yr | $119–$579+/mo | $59–$249+/mo | $4/mo per learner |
| **AI models + Local Ollama** | ✅ Claude, OpenAI, Gemini, Ollama | ⚠️ Paid plugins | ⚠️ Vendor add-on | ❌ Gemini only | ❌ Locked | ❌ Locked | ❌ Locked | ❌ OpenAI only |
| **PDF / Doc / YouTube / URL → Course** | ✅ Up to 1,000-page PDFs + citations | ❌ Manual authoring | ❌ Manual authoring | ⚠️ Study guides only | ⚠️ Flashcards | ⚠️ Basic AI draft | ⚠️ Basic outline | ❌ Fixed curriculum |
| **In-browser Code &amp; Sim Labs** | ✅ Sandboxed Python + JS + Sim Labs | ⚠️ Plugins | ⚠️ External LTI | ❌ None | ❌ None | ❌ None | ❌ None | ⚠️ Limited |
| **Talking Teacher &amp; 2-Host Podcasts** | ✅ Photorealistic studio avatar + offline Kokoro TTS + live call-in | ❌ None | ❌ None | ✅ Cloud Audio Overviews | ❌ None | ❌ None | ❌ None | ❌ None |
| **Native Live Video Meetings** | ✅ Built-in WebRTC (optional TURN) | ❌ Needs BBB / Zoom | ❌ Needs Zoom / Teams | ❌ None | ❌ None | ❌ Needs Zoom / Teams | ❌ Needs Zoom | ❌ None |
| **Cohorts, Deadlines &amp; Gradebook** | ✅ Weighted grading, AI quizzes, nudges, CSV | ✅ Full enterprise | ✅ Full enterprise | ❌ None | ❌ None | ✅ Corporate LMS | ⚠️ Basic completion | ⚠️ Teacher dashboard |
| **3D Flashcards + Spaced Rep + Weak Spots** | ✅ 3D + TTS + Anki CSV + Weak Spots | ⚠️ Plugin | ❌ None | ⚠️ Basic cards | ✅ Best-in-class | ❌ None | ❌ None | ❌ None |
| **Knowledge Map &amp; Analytics** | ✅ Constellation + 52-week heatmap + forgetting forecast | ❌ None | ❌ None | ⚠️ Single-notebook map | ❌ None | ⚠️ Reports | ❌ None | ⚠️ Mastery bars |
| **Roleplay &amp; Voice Tutor** | ✅ Rubric-scored roleplay + voice | ❌ None | ❌ None | ❌ None | ❌ None | ❌ None | ❌ None | ✅ Socratic text tutor |
| **Verifiable Transcripts &amp; Course Books** | ✅ Public verification + PDF Course Books | ⚠️ Certificates | ⚠️ External credentials | ❌ None | ❌ None | ✅ Certificates | ✅ Certificates | ❌ None |
| **Offline PWA + White-Label + OIDC** | ✅ Installable PWA + live logo upload + OIDC | ✅ Mobile app + themes | ✅ Mobile app + themes | ❌ Online only | ✅ Paid offline | ✅ Higher tiers | ⚠️ Higher tiers | ❌ Online only |
| **SCORM / xAPI** | ✅ SCORM 1.2/2004 + xAPI LRS | ✅ Full support | ✅ Full support | ❌ None | ❌ None | ✅ Full support | ❌ None | ❌ None |

</details>

---

## AI Providers

By default, Learning with AI uses **Claude** (Anthropic): Sonnet for lessons, quizzes, projects, and tutoring; Haiku for web verification, grading checks, and quick summaries. A complete lesson typically costs just a few cents.

Switch to **OpenAI**, **Google Gemini**, or a free local **Ollama** instance anytime in **Admin → AI & System** or via `.env`:

```env
AI_PROVIDER=openai-compatible
OPENAI_BASE_URL=http://host.docker.internal:11434/v1
OPENAI_API_KEY=
OPENAI_MODEL_MAIN=qwen2.5:7b
OPENAI_MODEL_FAST=qwen2.5:3b
```

### Recommended Local Models (Ollama)

| Hardware | `OPENAI_MODEL_MAIN` | `OPENAI_MODEL_FAST` | Best For |
|---|---|---|---|
| **4 GB VRAM** *(or 8 GB RAM CPU)* | `qwen2.5:3b` (~2.0 GB) | `qwen2.5:3b` | Lightweight setup — reliable JSON for short lessons &amp; quizzes |
| **6–8 GB VRAM** *(or 16 GB Apple Silicon)* | **`qwen2.5:7b`** (~4.7 GB) | `qwen2.5:3b` | **Best minimal pick** — solid lessons, code examples, Mermaid diagrams &amp; exams |
| **12–16 GB VRAM** *(or 24 GB+ unified RAM)* | `qwen2.5:14b` or `gemma3:12b` | `qwen2.5:7b` | Deep explanations, strong exam distractors &amp; PDF/YouTube synthesis |
| **24 GB+ VRAM** *(or 32 GB+ unified RAM)* | `qwen2.5:32b` or `mistral-small:24b` | `qwen2.5:7b` | Closest to cloud models completely offline |

*(Tip: set Ollama's context window to at least `8192` when importing long PDFs or YouTube transcripts.)*

---

## Natural Voices & Talking Teacher

**Listen**, **Talking Teacher Studio** (**Marcus**, **Elena**, and **Dr. Lin**), **Two-Way Voice Tutor**, **Explainer Videos**, and **2-Host Podcasts** are powered by 32 natural English voices (28 native + 4 curated studio blends; 23 American, 9 British) from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) — running 100% offline in a compact Rust + ONNX Runtime service with zero per-use cost.

Enable in `.env` and start:

```env
COMPOSE_PROFILES=tts
TTS_URL=http://tts:8880
```

```bash
docker compose up -d --build
```

- **Compact & isolated:** ~850 MB Rust service (`tts/`) on an internal-only Docker network; spoken passages cache on disk (`TTS_CACHE_MB`, default 1 GB) for instant replay.
- **Optional NVIDIA GPU acceleration:** With [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) (`sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml`, driver 580+), add a `compose.override.yaml` (~14× real-time on a GTX 1650 Super):

```yaml
services:
  tts:
    build:
      args:
        DEVICE: cuda
    devices: ["nvidia.com/gpu=all"]
```

```bash
docker compose up -d --build tts
```

---

## Putting It Online

The stack binds to `127.0.0.1:8095` by default. Put a reverse proxy with HTTPS in front — for example, with **Caddy**:

```caddyfile
learn.example.com {
    reverse_proxy 127.0.0.1:8095
}
```

Set `APP_URL=https://learn.example.com` in `.env` and restart. HTTPS unlocks browser push reminders, PWA installation, WebRTC camera/mic access, and `Secure` `HttpOnly` session cookies.

<details>
<summary><strong>Optional Coturn TURN relay for WebRTC Live Meet behind strict firewalls</strong></summary>

Peer-to-peer WebRTC works out of the box on home and office networks. For learners behind strict corporate or campus NAT firewalls, enable the built-in `turn` profile in `.env`:

```env
COMPOSE_PROFILES=turn        # or COMPOSE_PROFILES=tts,turn
TURN_URL=turn:learn.example.com:3478
TURN_REALM=learn.example.com
TURN_USERNAME=lwa
TURN_PASSWORD=replace-with-a-long-random-secret
TURN_EXTERNAL_IP=your-public-server-ip
```

Run `docker compose up -d` and open UDP/TCP `3478` plus UDP `49152–49200` on your firewall. Live Meet detects the TURN relay automatically via `/api/chat/meetings/ice-config`.

</details>

---

## Updating, Rollbacks & Backups

### Zero-Guesswork Updates with Automatic Rollback

```bash
git pull
scripts/update.sh
```

`scripts/update.sh` backs up your database, records row counts, builds the new images while your app stays online, rehearses pending DB migrations on a throwaway clone of your data, preserves the prior version as `:previous`, and automatically rolls back if health checks fail. Active extras (`tts` with CUDA, `depth`, `explainer`) rebuild automatically whenever their source changes.

- Pass `--yes` for unattended updates or `--app-dir /path` to target an app directory outside the checkout.
- Run `scripts/rollback.sh` to revert immediately to `:previous`.

### Backups & Restore

- `scripts/backup.sh` — saves a compressed MySQL dump to `~/learning-with-ai-backups` (retains the newest 14).
- `scripts/backup-to-drive.sh` — creates an offline archive (DB + git bundle + Docker images) on `BACKUP_DRIVE`.
- Keep a separate safe copy of `.env` — it is never written into backups.

```bash
# Restore any backup archive
gunzip -c BACKUP.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db'
```

---

## Configuration

Full reference in [`.env.example`](.env.example). Most settings can also be changed live inside the **Admin Console** (including AI provider switching, daily spend caps, invite/password-reset link generation with no SMTP needed, and `scripts/make-admin.sh their@email`).

<details>
<summary><strong>Key <code>.env</code> server settings</strong></summary>

| Setting | Default | Description |
|---|---|---|
| `DB_PASSWORD` | — | MySQL password (generate with `openssl rand -hex 32`) |
| `JWT_SECRET` | — | Signs `HttpOnly` session cookies and encrypts stored secrets |
| `ANTHROPIC_API_KEY` | — | Optional; can also be configured inside the Admin UI |
| `APP_URL` | `http://localhost` | Public URL used for links, OIDC callbacks, and cookies |
| `SIGNUP` | `invite` | Initial mode (`invite` or `open`); Admin UI overrides later |
| `SAMPLE_COURSE` | `on` | Seeds new accounts with the starter *Learn How to Learn* course |
| `AI_DAILY_LIMIT_PER_USER_USD` | `1` | Per-user daily AI spend cap (USD) |
| `AI_DAILY_LIMIT_TOTAL_USD` | `3` | Global daily AI spend cap (USD) |
| `CLAUDE_MODEL_MAIN` / `FAST` | `claude-sonnet-5-5` / `haiku-5-5` | Models for long-form teaching vs. fast checks |
| `AI_PROVIDER` / `OPENAI_*` | `anthropic` | Optional OpenAI, Gemini, or local Ollama configuration |

</details>

---

## Architecture & Development

```mermaid
flowchart LR
  Browser["Web App & PWA<br>(React + shadcn/ui)"] --> Nginx["nginx<br>(gzip + CSP + SSL)"]
  Nginx --> Backend["Node.js 22 API<br>(Express + TypeScript + SSE)"]
  Backend --> DB[("MySQL 8.4")]
  Backend -. "internal: files" .-> Reader["reader (Rust)<br>PDFium / DOCX / SCORM"]
  Backend -. "internal: speech" .-> TTS["tts (Rust, optional)<br>Kokoro-82M ONNX / CUDA"]
  Backend -. "internal: vision" .-> Depth["depth (Rust, optional)<br>Depth Anything V2"]
  Backend -. "internal: render" .-> Explainer["explainer (Rust, optional)<br>Narrated Video Renderer"]
```

| Layer | Stack & Highlights |
|---|---|
| **Frontend** | React, TypeScript, Vite (lazy-split routes & modals), **shadcn/ui** (Radix primitives + Tailwind CSS), Shiki, Mermaid, PWA Service Worker — served via `nginx` with gzip & strict CSP |
| **Backend** | Node.js 22, Express, TypeScript (`routes/`, `services/`, `lib/validate.ts`), async gzip JSON responses, real-time SSE notifications & WebRTC signaling |
| **Database** | MySQL 8.4 with automatic idempotent startup migrations (`backend/services/migrations.ts`) |
| **File Reader** | Always-on Rust service (`reader/`, ~136 MB) isolating PDF (PDFium), `.docx`, and SCORM extraction per process on an internal network |
| **Code Runner** | Sandboxed Pyodide (Python) + JS inside an opaque-origin `<iframe sandbox="allow-scripts">` |
| **Optional Local AI Services** | Isolated Rust microservices on internal-only networks: `tts/` (Kokoro-82M CPU/CUDA), `depth/` (3D Depth Anything V2), `explainer/` (narrated video animations) |

### Checks & Test Suites

```bash
npm install          # local dev & lint tooling only
npm run check        # TypeScript, ESLint, and ShellCheck
tests/e2e/run.sh     # full stack & security suite with fake AI (port 8091, zero API cost)
tests/browser/run.sh # Playwright tests across desktop, laptop, and phone viewports
tests/update/run.sh  # update & rollback script tests on a throwaway stack (port 8094)
tests/tts/run.sh     # offline Kokoro speech service test
tests/reader/run.sh  # offline file reader test (PDF, DOCX, SCORM, hostile files)
```

---

## Commercial Licensing & Custom Development

Learning with AI is **free for personal, noncommercial use**. Businesses, schools, and organizations require a paid [commercial license](COMMERCIAL-LICENSE.md).

Custom engineering projects — branded deployments, onboarding workflows, and tailored integrations — are available and quoted per scope.

**Private live evaluation (commercial inquiries only):** For organizations evaluating a commercial license or custom build, I can spin up a temporary private live instance with a dedicated test account so your team can experience live AI course generation, interactive labs, talking teachers, and real-time tutoring. Mention a live trial when requesting a quote below.

👉 **[Request a commercial quote or private evaluation](https://github.com/razorwill-cmd/learning-with-ai/issues/new?title=Commercial+License+Inquiry)** with a short note on your use case and expected learner count *(please keep confidential details out of public issues)*.

---

## License

Copyright © 2026 William McFarland.

- **Personal use is free.** Self-host for personal learning, hobbies, or private household study under the [Personal Use License](LICENSE).
- **Business and organizational use requires a paid license** — including internal training and pilots, even when self-hosted or unmodified. See [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md).

Versions previously released under the GNU AGPL remain available under the terms of those releases.
