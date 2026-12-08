<div align="center">

<img src="docs/logo.svg" width="80" alt="Learning with AI logo">

# Learning with AI

**Name anything you want to learn. AI builds the course, teaches it like a great teacher,<br>quizzes you, and brings it back just before you forget.**

A calm, self-hosted learning platform for you, your family, your class, or your team.<br>
Your server. Your data. Your choice of AI (Claude, OpenAI, Gemini, or local Ollama).

[![Live Demo](https://img.shields.io/badge/Live_Demo-Try_Now-40c8e0?style=flat-square)](https://careful-robin-champagne-fixed.trycloudflare.com)
[![Free personal use / Paid business use](https://img.shields.io/badge/license-Free_personal_%7C_Paid_business-40c8e0?style=flat-square)](#license)
[![Release](https://img.shields.io/github/v/release/razorwill-cmd/learning-with-ai?style=flat-square&color=40c8e0)](https://github.com/razorwill-cmd/learning-with-ai/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/razorwill-cmd/learning-with-ai/ci.yml?label=CI&style=flat-square)](.github/workflows/ci.yml)
[![Runs with Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-40c8e0?style=flat-square)](#quick-start)
[![AI Providers](https://img.shields.io/badge/AI-Claude%20%7C%20OpenAI%20%7C%20Gemini%20%7C%20Ollama-40c8e0?style=flat-square)](#ai-providers)

**[Try the Live Demo](https://careful-robin-champagne-fixed.trycloudflare.com)** *(one-click, no sign-up)* · **[Complete Manual](docs/MANUAL.md)** · [Why it's different](#why-learning-with-ai) · [Quick start](#quick-start) · [Visual tour](#a-quick-tour) · [Features](#features) · [Compare](#how-learning-with-ai-compares) · [Natural voices](#natural-voices-optional) · [Updating](#updating--backups) · [Options](#options)

</div>

<br>

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Learning with AI Dashboard with organized collapsible sidebar, active course progress, review queue, weak spots, and 52-week study heatmap">
</p>

---

## Why Learning with AI?

Chatbots give you a wall of text and forget you tomorrow. Static courses can't adapt to what you already know or what's in your own notes.

**Learning with AI** turns any topic, **PDF, Word doc, Markdown note, web article, or YouTube video** into a full, structured course — then helps you actually keep it:

- **Start at your real edge:** Take a 5-question **Test Out** diagnostic to skip modules you already know, and generate courses in **11 languages** (*English, Spanish, French, German, Portuguese, Italian, Japanese, Korean, Chinese, Hindi, Arabic*).
- **Real-World Roleplay Simulator & Socratic Tutor:** Practice realistic **Mock Job Interviews, Live Troubleshooting Calls, Stakeholder Pitches, or Custom Scenarios** (by text or voice) with an executive 4-dimension rubric debrief and 1-click `+ Flashcard` gap capture — or switch the Tutor into **Mock Interview ("Grill me")** mode or another language mid-chat.
- **3D Flashcards Studio, 5-Min Sprint & Streak Freezes:** Study with perspective-flipping **3D Flashcards** (Cram mode, shuffle, reverse, **Kokoro Neural TTS read-aloud**, CSV import/export), launch a curated **5-Minute Study Sprint** from your Dashboard anytime, and stay motivated without burnout using **2 weekly Streak Freezes**.
- **Adaptive AI Teacher & Interactive Labs:** Miss a quiz question or hit a weak spot? The AI diagnoses the misconception with a fresh analogy and check question — and every lesson can launch sandboxed, CSP-hardened **Interactive Simulation Labs** alongside live browser Python & JavaScript.
- **2-Host Podcast Studio:** Produce any course or module on demand into a 2-host **Audio Overview** with real-time audio-reactive **Studio Cams**, clickable progress scrubber, live **Interrupt & Ask** voice call-in, 4 episode styles (*Deep Dive, Debate, Rapid Cram, ELI5 Story*), customizable Kokoro voices (**Puck & Bella**), and **one-click MP3/WAV download**.
- **Self-Hosted Live Meet & Session-Gated Live Chat:** Run 100% self-hosted **WebRTC video conferences** with zero third-party embeds — featuring a **Pre-Join Green Room** (device pickers & live mic meter), site-themed video stage, **Active Speaker Glow**, click-to-pin **Spotlight**, screen sharing, **Host Moderation** (*Mute / Mute all / Remove*), **Raised Hand Queue**, **Floating Live Reactions**, **one-click local recording**, **collapsible side chat** with 25 MB image/video/file attachments, private invite-only rooms, session-gated chat, and Admin-only DMs.
- **Team & Classroom Cohorts + AI Quiz & Admin Cheat Sheets:** Assign installed courses with deadlines (shown right on learners' Dashboard and Plan pages with live due-date countdowns), generate **AI Cohort Quizzes** strictly from installed courses with instant downloadable **Admin Cheat Sheets / Answer Keys**, track live **% completion and A–F letter grades**, send instant **🔔 Nudge** reminders linking straight to the course, launch private **Cohort Live Meets**, and export CSV gradebooks.
- **Knowledge Map, Analytics, Study Planner & Next Skill Paths:** Explore your fullscreen **Knowledge Map** with spotlight dimming, cross-course **Bridges**, and SVG export; track **estimated retention vs. measured quiz mastery** on a **52-week Study Heatmap**; auto-rebalance deadlines in the **AI Study Planner** (with `.ics` calendar export); and unlock AI-curated **Next Skill Paths** when you finish a course.
- **Course Books, Printable Cheat Sheets & Verified Portfolios:** Export full **Course Books** or condensed **Quick-Reference Cheat Sheets** (`.md`/PDF), ship rubric-graded **Module Projects** with interactive checklists, and share a **Verified Learner Portfolio** and **Official Transcripts**.
- **Real-Time Notifications, Collapsible Sidebar & Admin Console:** Receive instant **SSE push notifications** for live meetings, cohort assignments, reminders, and DMs; navigate cleanly with a **collapsible categorized sidebar** (`Learn`, `Study tools`, `Insights`, `Community`) and refined **warm-paper light, dark, and mixed themes**; and run classrooms or teams with **White-Label Branding**, **OIDC/SSO**, and a full **Admin Console** (system health, background jobs, role management, CSV exports, and GitHub updates).
- **100% yours:** Self-hosted with Docker (`amd64` & `arm64`), works with **Claude, OpenAI, Gemini, or local Ollama**, plus optional **offline Kokoro natural voices** (CPU or NVIDIA GPU).

---

## Commercial licensing & custom development

Learning with AI is free for personal, noncommercial use. Businesses and organizations need a paid [commercial license](COMMERCIAL-LICENSE.md).

I also take on paid customization projects for companies and schools, including branded deployments, onboarding workflows, and custom integrations. Custom work is quoted separately based on the scope of each project.

**Private live evaluation (commercial inquiries only):** Because the public demo runs with pre-built courses and no live AI calls, I can spin up a temporary private tunnel to a live instance with a dedicated test account so your team can try full AI-powered features—such as generating real courses and lessons, interactive labs, and live AI tutoring. Since live evaluations incur real AI API costs, this is reserved for serious commercial licensing or custom development inquiries. Mention that you'd like a live trial when requesting a quote below.

[Request a quote](https://github.com/razorwill-cmd/learning-with-ai/issues/new?title=Commercial+License+Inquiry) with a brief description of what you need and how many learners you expect. Please keep confidential details out of the public issue.

---

## Quick start

**Requirements:** [Docker](https://docs.docker.com/get-docker/) (with Docker Compose v2) and Git.

Install and start everything in one command:

```bash
curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh
```

The installer checks Git and Docker, asks where to put the app (default `~/learning-with-ai`), offers the optional extras, generates `.env` with fresh secrets (`chmod 600`), starts the stack, and prints your one-time admin setup code.

The optional extras all run on your own computer and need no GPU. The installer offers them together (press Enter to turn them all on) or one by one:

| Extra | What it adds | Download |
|---|---|---|
| Natural voices | [Kokoro voices](#natural-voices-optional) for Listen and the explainer narration | ~850 MB |
| 3D Depth Explorer | Tilt lesson pictures in 3D (Depth Anything V2 Small) | ~200 MB |
| Explainer videos | ▶ Explainer: short narrated animations for each lesson | ~750 MB |

Want an unattended install? `--yes` takes the defaults with every extra off; add `--all` for all of them, or name the ones you want (`--tts`, `--depth`, `--explainer`):

```bash
curl -fsSL https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh | sh -s -- --yes --all
```

<details>
<summary><strong>Or install manually</strong></summary>

```bash
git clone https://github.com/razorwill-cmd/learning-with-ai.git
cd learning-with-ai
cp .env.example .env
```

Fill in `.env`:
- `DB_PASSWORD` and `JWT_SECRET`: generate each with `openssl rand -hex 32`.
- `ANTHROPIC_API_KEY`: optional — you can add your Claude key (or configure OpenAI / Gemini / Ollama) right in the web UI on first sign-in.

Start the app:

```bash
docker compose up -d --build --wait
```

</details>

### Claim your admin account (first run)

A fresh install has no admin yet. Until one is created, the server prints a one-time **setup code** in its log so only the person running the server can claim it:

1. Open **http://localhost:8095** (if you didn't use `install.sh`, read your code with `docker compose logs backend | grep "Setup code" | tail -n 1`).
2. Click **Create account**, enter the setup code with your details, and sign in.
3. Follow the guided screen to add your **Claude API key** — or click **Do this later** and configure Claude, OpenAI, Gemini, or local Ollama on the **Admin** page.

> [!TIP]
> Pre-built multi-architecture Docker images (`linux/amd64` and `linux/arm64` for Raspberry Pi / Apple Silicon) are also published automatically to GitHub Container Registry (`ghcr.io/razorwill-cmd/learning-with-ai-backend` and `ghcr.io/razorwill-cmd/learning-with-ai-frontend`).

---

## A quick tour

<table>
<tr>
<td width="50%" valign="top"><img src="docs/screenshots/dashboard.png" alt="Dashboard with continue learning, review, weak spots, study heatmap, and organized sidebar"><br><b>Pick up where you left off.</b> Your current lesson, your best quiz scores, due reviews, weak spots, 52-week study heatmap, and daily streak — all on one calm dashboard.</td>
<td width="50%" valign="top"><img src="docs/screenshots/setup-wizard.webp" alt="4-step course setup wizard with visual step map and file, text, or URL/YouTube import"><br><b>Set up a course in four steps.</b> Start from any topic, or import a PDF, Word doc, Markdown note, web article, or YouTube link — then pick your level and pace.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/course-map.webp" alt="A course shown as a route map of modules"><br><b>Every course is a route.</b> See the whole journey at a glance as a map or outline. Unlock modules via quizzes — or use <b>Test Out</b> to skip what you already know.</td>
<td valign="top"><img src="docs/screenshots/knowledge-map.webp" alt="Personal Knowledge Map showing courses and concepts colored by live memory strength with cross-course links"><br><b>Your personal Knowledge Map.</b> Every concept across all your courses in one interactive constellation — colored by live memory strength (strong, fading, weak) with cross-course links.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/lesson-code.webp" alt="In-browser Python code runner with output"><br><b>Run code right in the lesson.</b> Python (NumPy, pandas, Matplotlib, scikit-learn) and JavaScript run safely inside a sandboxed browser iframe. Nothing to install.</td>
<td valign="top"><img src="docs/screenshots/lesson-diagram.webp" alt="Lesson with Mermaid diagram and pause-and-think exercise"><br><b>Lessons that actually teach.</b> Checked against web sources, with on-demand Mermaid diagrams (in lessons, <i>Explain visually</i>, and Tutor replies), Wikipedia figures, and verified videos.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/teach-back.webp" alt="Teach it back feedback"><br><b>Teach it back.</b> Explain the main idea in your own words; AI tells you what you nailed, what's missing, and one thing to try next.</td>
<td valign="top"><img src="docs/screenshots/highlight-note.webp" alt="Highlighted passage with a note"><br><b>Highlights, notes &amp; flashcards.</b> Highlight any passage, click any key concept to turn it into a flashcard, and find everything in Notes &amp; Review.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/weak-spots.webp" alt="Weak spots practice list"><br><b>Weak spots.</b> Questions you keep missing stay here until you get them right twice in a row, with Self-Test mode, <i>+ Flashcard</i>, and adaptive mini-lessons.</td>
<td valign="top"><img src="docs/screenshots/review.webp" alt="Spaced review of quiz questions"><br><b>Today's Review &amp; 3D flashcards.</b> One keyboard-driven queue interleaves due quiz questions and 3D flip flashcards right before you forget them, with streaks &amp; Streak Freezes.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/podcasts.webp" alt="Podcast Studio with on-demand episode producer and show formats"><br><b>2-Host Podcast Studio.</b> Produce episodes on demand for any course or module in Deep Dive, Debate, Rapid Cram, or ELI5 format — with live audio-reactive Studio Cams and voice call-in.</td>
<td valign="top"><img src="docs/screenshots/planner.webp" alt="AI Study Planner with live pace preview and 7-day agenda"><br><b>AI Study Planner.</b> Set a target finish date and daily time budget — your 7-day roadmap auto-rebalances as you learn and exports straight to `.ics` calendar.</td>
</tr>
<tr>
<td valign="top"><img src="docs/screenshots/live-meet.jpg" alt="Self-hosted WebRTC Live Meet video conference room with side chat"><br><b>Self-Hosted Live Meet &amp; Chat.</b> Built-in WebRTC video rooms with Pre-Join Green Room, active speaker glow, screen sharing, host moderation, floating reactions, local recording, and collapsible side chat.</td>
<td valign="top"><img src="docs/screenshots/cohorts.png" alt="Admin Console Team and Classroom Cohorts tracker with progress, quizzes, and CSV export"><br><b>Team &amp; Classroom Cohorts + AI Quizzes.</b> Assign installed courses with deadlines, generate AI Cohort Quizzes with downloadable Admin Cheat Sheets, track A–F grades, send instant nudges, and export compliance CSVs.</td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top"><img src="docs/screenshots/phone-contents.webp" alt="Phone lesson contents sheet"><br><b>Installable PWA &amp; offline reading.</b> Install on your phone like a native app and read opened lessons offline.</td>
<td width="33%" valign="top"><img src="docs/screenshots/phone-quiz.webp" alt="Phone quiz view"><br><b>Quizzes that keep score</b> as you go, with explanations for every question.</td>
<td width="33%" valign="top"><img src="docs/screenshots/phone-listen.webp" alt="Phone Listen audio player"><br><b>Listen aloud.</b> Natural local Kokoro voices (or your device's own) with page &amp; contents following along.</td>
</tr>
</table>

<p align="center">
  <img src="docs/screenshots/transcript.png" width="760" alt="Verifiable Official Transcript with public verification link and PDF export"><br>
  <sub><b>Verifiable Official Transcripts &amp; Certificates.</b> Share a live verification link or save as a clean PDF.</sub>
</p>

<p align="center">
  <img src="docs/screenshots/appearance.webp" width="760" alt="Appearance popover: Light, Dark or Mixed, and ten accent colors"><br>
  <sub>Light, Dark, or Mixed, with ten accent colors. Shown above: Dark + Teal.</sub>
</p>

---

## Features

| Learn | Practise & Remember | Keep, Share & Host |
|---|---|---|
| **Guided 4-step course wizard** tailored to your topic, level, lesson length, and depth | **Adaptive "Test Out" placement** — 5-question diagnostic skips modules you already know | **One-click Shareable Course Links** — public read-only preview + zero-AI-cost **Clone to my library** |
| **Textbook &amp; Syllabus PDF Remixer** — upload PDFs (up to 1,000 pages with **inline page citations `(p. 14)`**), Word (`.docx`), Markdown, notes, **any web URL, or YouTube video** | **Personal Knowledge Map** — interactive memory constellation across all courses (`strong`, `fading`, `weak`) | **Team &amp; Classroom Cohorts + AI Quizzes** — assign installed courses with due dates, generate **AI Cohort Quizzes** with downloadable **Admin Cheat Sheets**, live **A–F Gradebook**, instant **Nudge** reminders &amp; **Compliance CSV export** |
| **2-Host Podcast Studio** — module &amp; full-course episodes in 4 styles (*Deep Dive*, *Debate*, *Rapid Cram*, *ELI5*), **live Interrupt &amp; Ask call-in**, custom Kokoro voices (**Puck &amp; Bella**), speed controls, lock-screen media controls, chime stingers &amp; **MP3/WAV download** | **52-Week Study Heatmap &amp; Daily Goal Ring** — GitHub-style activity tracker with customizable daily goals (`1/3/5`) + streaks &amp; push reminders | **Self-Hosted WebRTC Live Meet &amp; Chat** — Pre-Join Green Room, active speaker glow, pin/spotlight, screen sharing, host moderation, floating reactions, local recording, collapsible side chat (25 MB attachments), private invites &amp; **real-time SSE push notifications** |
| **Visual learning &amp; live code** — web-checked sources, live Mermaid diagrams, Wikipedia figures, YouTube embeds &amp; **sandboxed Python/JS runner** | **Socratic Mock Interview ("Grill me")** + **Two-Way Voice Tutor**, **Exam-mode module tests**, and **Spoken Teach it back** | **Public Proof-of-Work Portfolio**, verifiable **Official Transcripts**, **Printable Course Books** (PDF) &amp; course export/import |
| **Listen aloud** with 13 offline Kokoro voices (CPU or NVIDIA GPU) or device speech | **Unified Today's Review, Flashcards &amp; Anki CSV** — keyboard-driven queue + highlights &amp; notes | **OIDC / SSO Login** (Authentik, Authelia, Pocket ID, Google), **Installable PWA &amp; Offline Study Mode** (courses, flashcards &amp; notes), encrypted keys &amp; AI spend charts |

---

## How Learning with AI compares

<p align="center">
  <img src="docs/screenshots/comparison-chart.png" alt="Feature Comparison Matrix: Learning with AI vs Moodle, Canvas LMS, NotebookLM, Quizlet Plus, TalentLMS, Teachable, and Khanmigo">
</p>

| Capability | **Learning with AI** | **Moodle** | **Canvas LMS** | **NotebookLM** | **Quizlet Plus** | **TalentLMS** | **Teachable** | **Khanmigo** |
|---|---|---|---|---|---|---|---|---|
| **Self-hosted &amp; data ownership** | ✅ 1-command Docker (amd64/arm64) | ✅ Self-hosted (heavier) | ⚠️ Mostly SaaS / complex self-host | ❌ Cloud only | ❌ Cloud only | ❌ Cloud SaaS | ❌ Cloud SaaS | ❌ Cloud only |
| **Pricing** | Free personal / commercial license | Free OSS (+ hosting cost) | Free OSS / expensive SaaS | Free / Google One AI | ~$36/yr | $119–$579+/mo | $59–$249+/mo | $4/mo per learner |
| **AI models + Local Ollama** | ✅ Claude, OpenAI, Gemini, Ollama | ⚠️ Paid plugins | ⚠️ Vendor add-on | ❌ Gemini only | ❌ Locked | ❌ Locked | ❌ Locked | ❌ OpenAI only |
| **PDF / Doc / YouTube / URL → Full Course** | ✅ Up to 1,000-page PDFs + citations | ❌ Manual authoring | ❌ Manual authoring | ⚠️ Study guides only | ⚠️ Flashcards / outlines | ⚠️ Basic AI draft | ⚠️ Basic outline | ❌ Fixed curriculum |
| **In-browser Code &amp; Sim Labs** | ✅ Sandboxed Python + JS + Sim Labs | ⚠️ External plugins | ⚠️ External LTI | ❌ None | ❌ None | ❌ None | ❌ None | ⚠️ Limited |
| **2-Host AI Podcast Studio** | ✅ Offline Kokoro TTS + live call-in + MP3 | ❌ None | ❌ None | ✅ Cloud Audio Overviews | ❌ None | ❌ None | ❌ None | ❌ None |
| **Native Live Video Meetings** | ✅ Built-in WebRTC (optional TURN) | ❌ Needs BBB / Zoom | ❌ Needs Zoom / Teams | ❌ None | ❌ None | ❌ Needs Zoom / Teams | ❌ Needs Zoom | ❌ None |
| **Chat + Private Admin DMs** | ✅ Session-gated chat + Admin↔Learner DMs | ⚠️ Basic forum | ✅ Inbox + discussions | ❌ None | ❌ None | ⚠️ Basic messaging | ⚠️ Comments | ❌ None |
| **Cohorts, Deadlines &amp; Gradebook** | ✅ Weighted grading, nudges, CSV | ✅ Full enterprise | ✅ Full enterprise | ❌ None | ❌ None | ✅ Full corporate LMS | ⚠️ Basic completion | ⚠️ Teacher dashboard |
| **AI Quiz Generator + Cheat Sheets** | ✅ Grounded on course + downloadable keys | ⚠️ Manual / plugins | ⚠️ Manual / plugins | ⚠️ Practice Qs only | ✅ Practice tests | ⚠️ Basic AI quiz | ⚠️ Basic quiz | ⚠️ Guided practice |
| **3D Flashcards + Spaced Rep + Weak Spots** | ✅ 3D + TTS + Anki CSV + Weak Spots | ⚠️ Plugin | ❌ None | ⚠️ Basic cards | ✅ Best-in-class flashcards | ❌ None | ❌ None | ❌ None |
| **Knowledge Map &amp; Study Heatmap** | ✅ Interactive memory map + 52-week heatmap | ❌ None | ❌ None | ⚠️ Single-notebook map | ❌ None | ⚠️ Reports | ❌ None | ⚠️ Mastery bars |
| **Roleplay &amp; Voice Tutor** | ✅ Rubric-scored roleplay + voice | ❌ None | ❌ None | ❌ None | ❌ None | ❌ None | ❌ None | ✅ Socratic text tutor |
| **Verifiable Transcripts &amp; Course Books** | ✅ Public verification + PDF Course Books | ⚠️ Certificates / badges | ⚠️ External credentials | ❌ None | ❌ None | ✅ Certificates | ✅ Certificates | ❌ None |
| **Offline PWA + White-label + OIDC** | ✅ Installable PWA + live branding + OIDC | ✅ Mobile app + themes | ✅ Mobile app + themes | ❌ Online only | ✅ Paid offline | ✅ Higher tiers | ⚠️ Higher tiers | ❌ Online only |
| **SCORM / xAPI** | ✅ SCORM 1.2/2004 + xAPI LRS (LTI planned) | ✅ Full support | ✅ Full support | ❌ None | ❌ None | ✅ Full support | ❌ None | ❌ None |

---

## AI providers

By default, Learning with AI uses **Claude** (Anthropic): Sonnet for lessons, quizzes, projects, and the tutor; Haiku for web research, answer checks, and quick tasks. A full lesson typically costs a few cents.

You can also use **any OpenAI-compatible provider** — OpenAI, Google Gemini, or a free local **Ollama** server — either from the **Admin → AI provider** panel or via `.env`:

```env
AI_PROVIDER=openai-compatible
OPENAI_BASE_URL=http://host.docker.internal:11434/v1
OPENAI_API_KEY=
OPENAI_MODEL_MAIN=qwen2.5:7b
OPENAI_MODEL_FAST=qwen2.5:3b
```

### Recommended local models (Ollama)

| Hardware | `OPENAI_MODEL_MAIN` | `OPENAI_MODEL_FAST` | Best for |
|---|---|---|---|
| **4 GB VRAM** (or 8 GB RAM CPU) | `qwen2.5:3b` (~2.0 GB) | `qwen2.5:3b` | Absolute minimum — reliable JSON for short lessons &amp; quizzes |
| **6–8 GB VRAM** (or 16 GB Apple Silicon) | **`qwen2.5:7b`** (~4.7 GB) | `qwen2.5:3b` | **Best minimal pick** — solid lessons, code examples, Mermaid diagrams &amp; exams |
| **12–16 GB VRAM** (or 24 GB+ unified RAM) | `qwen2.5:14b` or `gemma3:12b` | `qwen2.5:7b` | Deep explanations, strong exam distractors &amp; PDF/YouTube synthesis |
| **24 GB+ VRAM** (or 32 GB+ unified RAM) | `qwen2.5:32b` or `mistral-small:24b` | `qwen2.5:7b` | Closest to cloud models (Claude/GPT) completely offline |

*(Tip: set Ollama's context length to at least `8192` when importing long PDFs or YouTube transcripts.)*

---

## Putting it online

The app binds only to `127.0.0.1:8095`. Put a reverse proxy with HTTPS in front of it — for example, a Caddyfile:

```caddyfile
learn.example.com {
    reverse_proxy 127.0.0.1:8095
}
```

Then set `APP_URL=https://learn.example.com` in `.env` and restart. HTTPS enables browser push reminders, PWA installation, WebRTC camera/microphone access, and `Secure` `HttpOnly` session cookies.

### Optional TURN server for WebRTC Live Meet (`coturn`)

Direct WebRTC peer-to-peer calls work out of the box on home and office Wi-Fi. If your learners join from behind strict corporate or school NAT firewalls, enable the built-in optional **Coturn** TURN relay profile in `.env`:

```env
COMPOSE_PROFILES=turn        # or COMPOSE_PROFILES=tts,turn
TURN_URL=turn:learn.example.com:3478
TURN_REALM=learn.example.com
TURN_USERNAME=lwa
TURN_PASSWORD=replace-with-a-long-random-secret
TURN_EXTERNAL_IP=your-public-server-ip
```

Then run `docker compose up -d` (and open UDP/TCP port `3478` plus UDP `49152–49200` on your firewall). Live Meet automatically picks up the TURN server via `/api/chat/meetings/ice-config`.

---

## Natural voices (optional)

**Listen**, **Two-Way Voice Tutor**, and **2-Host Audio Overview Podcasts** (defaulting to **Puck & Bella**, with customizable host pickers and MP3/WAV export) are powered by 13 natural English voices (9 American, 4 British) from [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0), running completely offline on your server with no GPU required and zero per-use cost.

Add two lines to `.env` and rebuild:

```env
COMPOSE_PROFILES=tts
TTS_URL=http://tts:8880
```

```bash
docker compose up -d --build
```

- **Image size:** ~850 MB (a small Rust service with ONNX Runtime, the model and the voices, isolated on an internal-only Docker network).
- **Cache:** Read passages are cached on disk (`TTS_CACHE_MB`, default 1 GB) and play instantly for everyone afterwards.
- **NVIDIA GPU acceleration (optional):** With the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) (`sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml`), add a `compose.override.yaml` to build for the card (~6 GB image, ~14× real-time on a GTX 1650 Super; needs NVIDIA driver 580 or newer):

```yaml
services:
  tts:
    build:
      args:
        DEVICE: cuda
    devices: ["nvidia.com/gpu=all"]
```

Then run `docker compose up -d --build tts`.

---

## Updating & backups

### Safe updates with automatic rollback

```bash
git pull
scripts/update.sh
```

`scripts/update.sh` backs up your database, counts rows, builds the new images while the app stays online, rehearses any new database migrations on a throwaway copy of your data, keeps the previous version as `:previous`, and automatically rolls back if the new version fails health checks. The optional extras you run (natural voices, 3D Depth Explorer, explainer videos) are rebuilt with it when their code changed, and voices built for an NVIDIA card stay built for it.

- `--yes` skips the confirmation prompt; `--app-dir /path` updates an app running from a different directory.
- `scripts/rollback.sh` switches back to `:previous` at any time.

### Backups

- `scripts/backup.sh` saves a compressed database dump to `~/learning-with-ai-backups` (keeps the newest 14).
- `scripts/backup-to-drive.sh` makes a weekly copy (DB + git bundle + Docker images) to an external drive (`BACKUP_DRIVE`).
- `.env` is **never** included in backups — keep a safe copy of it separately.

To restore a database backup:

```bash
gunzip -c BACKUP.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db'
```

---

## Options

### Admin & user management
- **AI provider & spending:** Switch between Claude and OpenAI-compatible/Ollama, view daily & 30-day AI spend per user, and set daily spending limits.
- **Invites & password resets:** Generate single-use invite links (1, 7, or 30 days) or one-time 24-hour password reset links — no SMTP server required.
- **Promote/demote admins from CLI:** `scripts/make-admin.sh their@email` (`--remove` revokes admin).

### Server settings (`.env`)

See [`.env.example`](.env.example) for full details.

| Setting | Default | Description |
|---|---|---|
| `DB_PASSWORD` | — | MySQL password (long random string) |
| `JWT_SECRET` | — | Signs `HttpOnly` session cookies and encrypts saved secrets |
| `ANTHROPIC_API_KEY` | — | Optional; can be entered on the Admin page instead |
| `APP_URL` | `http://localhost` | Public URL of your site |
| `SIGNUP` | `invite` | Initial mode (`invite` or `open`); Admin page overrides later |
| `SAMPLE_COURSE` | `on` | Give new accounts the free "Learn How to Learn" sample course |
| `AI_DAILY_LIMIT_PER_USER_USD` | `1` | Daily AI spend limit per user (USD) |
| `AI_DAILY_LIMIT_TOTAL_USD` | `3` | Daily AI spend limit across the whole app (USD) |
| `CLAUDE_MODEL_MAIN` / `FAST` | `claude-sonnet-5-5` / `haiku-5-5` | Models for long-form writing vs. fast checks |
| `AI_PROVIDER` / `OPENAI_*` | `anthropic` | Optional OpenAI / Gemini / Ollama configuration |

---

## Architecture & development

| Layer | Technology |
|---|---|
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, PWA Service Worker — served by `nginx` |
| **Backend** | Node.js 22, Express, TypeScript (modular `routes/`, `services/`, `lib/validate.ts`) |
| **Database** | MySQL 8.4 with automatic idempotent startup migrations (`backend/services/migrations.ts`) |
| **File reader** | Rust service (`reader/`, always on, ~140 MB): text from uploaded PDFs (PDFium) and Word files, and SCORM package files, each read in its own time- and memory-limited process on an internal Docker network |
| **Code runner** | Pyodide + JS inside an opaque-origin `<iframe sandbox="allow-scripts">` |
| **Speech (optional)** | Kokoro-82M Rust service (`tts/`: misaki phonemes + ONNX Runtime) on an offline internal Docker network |

### Checks and tests

```bash
npm install          # development tools only
npm run check        # TypeScript, ESLint, and ShellCheck
tests/e2e/run.sh     # full stack & security test suite with fake AI (port 8091, zero cost)
tests/browser/run.sh # Playwright tests across desktop, laptop, and phone viewports
tests/update/run.sh  # update & rollback script tests on a throwaway copy (port 8094)
tests/tts/run.sh     # real Kokoro speech service test (offline container)
tests/reader/run.sh  # real file reader test: PDFs, Word, SCORM, hostile files, a full queue (offline container)
```

### Front end with live reload

```bash
scripts/dev.sh       # http://127.0.0.1:5173: saved changes show at once, no build
```

The front end runs from `frontend/` in a `node:22` container (no Node needed on your machine) and passes `/api` calls to a copy of the app that is already running: by default a test copy on port 8093 (`tests/e2e/compose.test.yaml` with `LWA_TEST_PORT=8093`), or whichever copy `LWA_DEV_API` names, such as `http://127.0.0.1:8095` (then what you do in the page changes that copy's real data). Style changes update in place; changes to a component reload the page. The production build is unaffected.

---

## License

Copyright © 2026 William McFarland.

- **Personal use is free.** Individuals can self-host for personal study, hobbies, or private household use under the [Personal Use License](LICENSE).
- **Business and organizational use requires a paid license.** This includes internal training and pilots, even when the app is self-hosted or unmodified. [Request a commercial license](COMMERCIAL-LICENSE.md).

Versions previously released under the GNU AGPL remain available under the terms of those releases.
