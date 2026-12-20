<div align="center">

<img src="frontend/public/icon.svg" alt="Learning with AI" width="88">

# Learning with AI

Build a course from a topic, PDF, or YouTube video. Listen to lessons, run code, and review the concepts you missed.

**Self-host with Docker Compose. Choose Claude, OpenAI, Gemini, or local Ollama.**

[![CI](https://img.shields.io/github/actions/workflow/status/razorwill-cmd/learning-with-ai/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/razorwill-cmd/learning-with-ai/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED?style=flat-square&logo=docker&logoColor=white)](#quick-start)
[![AI providers](https://img.shields.io/badge/AI-Claude%20%7C%20OpenAI%20%7C%20Gemini%20%7C%20Ollama-0e7490?style=flat-square)](#choose-your-ai)
[![Kokoro](https://img.shields.io/badge/Kokoro-32%20English%20voices-0e7490?style=flat-square)](#natural-voices-and-talking-teacher)
[![License](https://img.shields.io/badge/License-Personal%20%7C%20Commercial-0e7490?style=flat-square)](#licensing)

[Quick start](#quick-start) · [Features](#the-learning-platform) · [Visual tour](#visual-tour) · [Architecture](#system-architecture--deployment) · [Full manual](docs/MANUAL.md) · [Commercial licensing](COMMERCIAL-LICENSE.md)

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/landing-light.webp">
  <img src="docs/screenshots/landing-dark.webp" alt="Learning with AI home page with glass steps rising from an open book, showing video, audio, code, and review" width="100%">
</picture>

<sub><a href="docs/screenshots/landing-dark.webp">Dark with teal</a> · <a href="docs/screenshots/landing-light.webp">Light with blue</a> · <a href="docs/screenshots/phone-landing.webp">Mixed with purple on mobile</a></sub>

</div>

---

## From a first lesson to daily review

Before signing in, scroll to **See how it works** on the home page. Switch between **Podcast**, **Course**, **Interview**, and **Mastery** to explore the interactive preview.

Once you start a course, you can ask the tutor about a lesson, work through exercises, and revisit difficult concepts with spaced review. Personal and licensed organizational deployments can also enable offline services for natural speech, interactive depth effects, and narrated explainers.

| Learn | Practice | Remember | Collaborate |
| :--- | :--- | :--- | :--- |
| AI-generated courses, source imports, talking teachers | Quizzes, projects, code labs, roleplay | Spaced reviews, flashcards, weak spots, knowledge maps | Cohorts, messaging, meetings, gradebooks, course sharing |

## Contents

- [The learning platform](#the-learning-platform)
- [Visual tour](#visual-tour)
- [Quick start](#quick-start)
- [Choose your AI](#choose-your-ai)
- [Natural voices and talking teacher](#natural-voices-and-talking-teacher)
- [System architecture & deployment](#system-architecture--deployment)
- [Configuration](#configuration)
- [Hosting and security](#hosting-and-security)
- [Updates, backups and recovery](#updates-backups-and-recovery)
- [Development and testing](#development-and-testing)
- [Licensing](#licensing)

---

## The learning platform

### 01 · AI Learning Engine

Build a guided course around your goals, starting knowledge, and preferred pace.

- **Course Creator 2.0** lets you preview an AI outline or write your own. Edit, add, remove and reorder up to 40 modules before generating lessons.
- **Tutor memory** keeps goals, teaching preferences and notes across chats and devices. Turn it on in the tutor, optionally include course progress, or delete the memory at any time.
- **Test Out** placement assessment: a five-question diagnostic to help skip material you already know.
- Material-based course creation from PDF textbooks, scanned books, Word documents (`.docx`), Markdown, plain text, web articles, and YouTube captions.
- Page references for extracted PDF material and contextual research citations when supported by the selected provider.
- Context-aware AI tutor, alternate explanations, quizzes, exams, and practical projects.
- **Grill me** mock interviews, rubric-based roleplay practice, and **Teach It Back** feedback.

> [!NOTE]
> Files can be up to 100 MB, and PDFs up to 5,000 pages. Up to 4,000,000 characters of text are kept per file, and the app says so when it leaves something out. Scanned pages are read automatically, a few seconds a page, so a long scanned book can take an hour or more; handwriting, unusual layouts and poor scans can be misread. YouTube imports use the video's captions; if it has none, or YouTube won't hand them over, paste the transcript. Page references are compared with your own material, and wrong ones are corrected or removed where the app can tell. AI can still be wrong, so check what matters.

### 02 · Learning Studio

Explore a subject through reading, listening, conversation, and hands-on work.

- **Talking Teacher Studio** with three photorealistic animated instructor personas: Marcus, Elena, and Dr. Lin.
- GPU-accelerated WebGL portrait morphing, phoneme-aligned lip sync, audio-driven expressions and blinking, with a Canvas2D fallback.
- **32 English Kokoro voices** when the optional speech service is enabled, including four curated studio blends.
- Listen player, voice tutor, two-host Podcast Studio, and narrated explainer videos.
- Podcast formats: Deep Dive, Debate, Rapid Cram, and ELI5 Story; voice call-in and MP3/WAV export.
- Shiki syntax highlighting, Mermaid diagrams, interactive Python and JavaScript runners, simulation labs, and optional 3D Depth Explorer.

Optional local services and browser support determine which media features are available. The talking teachers are animated digital portraits, not live human instructors.

### 03 · Learning Intelligence

Turn completed lessons into an ongoing study routine.

- **Quick review**: two or three skippable questions after each lesson; what you miss comes back in Review and Weak spots.
- **Review**: due questions and flashcards in short rounds, weak spots first, all from the keyboard.
- **Admin → Analytics & health** shows 7-day and 30-day activity charts, CSV export, AI costs, job results and live service checks.
- **Adaptive practice** ranks eligible questions and flashcards by past misses, review stage and time overdue. See why the next item was selected and get a suggested next step after the round.
- Spaced repetition, 3D flashcard flips, Anki CSV import/export, and short practice sprints.
- **Weak spots**: the questions you keep missing, by course and module, with practice and explanations for each.
- Cross-course Knowledge Map, concept memory-strength estimates, and learning analytics.
- Forgetting-curve forecasts, quiz mastery, study velocity, and a 52-week activity heatmap.
- Study Planner with a plan for today, study time per weekday, finish dates, optional targets, and `.ics` calendar export.

Retention forecasts and memory strength are estimates; quiz and activity records provide separate measures of performance.

### 04 · Learning Workspace

Keep the resources for learning together instead of scattering them across different tools.

- Course route maps, course libraries, project libraries, and a dedicated podcasts library.
- Personal notes, highlights, searchable content, and reading-comfort controls.
- Printable course books, public portfolios, and shareable course copies.
- Installable PWA with offline access to previously cached learning materials.
- Choose **Light**, **Dark**, or **Mixed** and one of ten accent colors in **Appearance**. Your preferences sync with your account. The home page banner and default glass staircase logo adapt to all 30 combinations.

### 05 · Learning Community

Bring discussion and collaboration into the learning experience.

- [Community hub](docs/MANUAL.md#74-forum-faq--plan-of-the-week-forum) with trending discussions, unanswered questions, a personal feed, saved posts, Plan of the week and searchable FAQs.
- Follow discussions and open the bell’s **Community** tab for replies, @mentions and feature request updates. Each alert links to the relevant discussion or request.
- Open **Help & resources** → **Share a plan** to browse the Plan gallery. Preview and copy courses, recommend a topic without publishing lessons, or vote on community favorites.
- Open **Help & resources** → **Request a feature** to suggest AI modules and app improvements, vote on ideas, join a discussion and follow admin updates.
- Learner Inbox for teacher messages and course notices.
- Integrated help desk, invitations, and real-time notifications.
- Self-hosted WebRTC Live Meet with pre-join Green Room, screen sharing, active-speaker highlighting, spotlight pinning, host controls, reactions, local recording, and side chat.
- Optional Coturn relay for networks where direct peer-to-peer calls cannot connect.

### 06 · Education & Enterprise

Tools for licensed classroom, team, and organizational deployments.

- **Cohort analytics** groups assignments by learner. Compare completion across cohorts, find overdue work and failed assessments, and open a learner to see course progress and 30 days of study activity. Export filtered results as CSV.
- Assign courses and deadlines, generate cohort quizzes, manage gradebooks and send reminders.
- Import and play SCORM 1.2 and 2004 courses. Search by course or cohort, filter by deadline or progress, and resume from the most recent save. [SCORM player guide](docs/MANUAL.md#68-scorm-12--2004-course-player)
- Export generated courses as **SCORM 1.2** packages; xAPI Learning Record Store functionality.
- Verifiable transcripts, certificates, and learner portfolios.
- OIDC/SSO integration and administration, with configurable signup and invitations.
- White-label branding, app name, light/dark logos, favicon, and PWA icon.
- AI provider management, usage tracking, and configurable daily spend limits.

SCORM runtime support is not a claim of formal standards certification. See the [complete manual](docs/MANUAL.md) for supported workflows.

---

## Visual tour

### A focused learning experience

**Dashboard 2.0** brings your study plan, resumable courses, daily goal and weekly comparison together. Explore each module, see earned badges, check trending discussions and ask the AI study coach for a suggested exercise. Customize the layout for your account in this browser. [Dashboard guide](docs/MANUAL.md#2-dashboard--daily-learning-hub)

<img src="docs/screenshots/dashboard.webp" alt="Learning dashboard with today’s reviews, quizzes, lessons, and study time" width="100%">

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/setup-wizard.webp" alt="Course setup wizard"><br><b>Start with an idea or your own material.</b><br>Build a course around your starting point, goals, and study pace.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/course-map.webp" alt="Interactive course map"><br><b>See the route ahead.</b><br>Navigate course modules, track progress, and access course tools.
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/screenshots/lesson-code.webp" alt="Lesson with syntax-highlighted code"><br><b>Understand through examples.</b><br>Read structured lessons, inspect code, and work through interactive practice.
</td>
<td valign="top">
<img src="docs/screenshots/tutor-chat.webp" alt="Contextual AI tutor drawer"><br><b>Ask as you learn.</b><br>Get contextual explanations and switch into interview-style practice.
</td>
</tr>
</table>

### A teacher that comes with you

<p align="center">
<img src="docs/screenshots/teacher-avatar.webp" alt="Talking Teacher Studio with animated digital instructor, captions and playback controls" width="100%"><br>
<sub><b>Talking Teacher Studio.</b> Follow a spoken lesson with an animated portrait, captions and playback controls. Select from three instructor personas and the supported speech voices.</sub>
</p>

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/podcasts.webp" alt="Two-host podcast studio"><br><b>Podcast Studio.</b><br>Turn course material into a conversation you can listen to and interact with.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/planner.webp" alt="Study planner with today’s reviews and lessons, and study time for each weekday"><br><b>Study at your pace.</b><br>Plan a course around your available time and target finish date.
</td>
</tr>
</table>

### Retention you can see

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/knowledge-map.webp" alt="Cross-course knowledge map"><br><b>Knowledge Map.</b><br>Explore concept relationships and estimated memory strength across your courses.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/analytics.webp" alt="Learning analytics dashboard"><br><b>Learning Analytics.</b><br>See what to do today, measured results, upcoming reviews, and what needs work.
</td>
</tr>
<tr>
<td valign="top">
<img src="docs/screenshots/review.webp" alt="Review: items ready by course, with a quick round or all of them"><br><b>Review.</b><br>A quick round of what is due, weak spots first.
</td>
<td valign="top">
<img src="docs/screenshots/weak-spots.webp" alt="Weak spots: missed questions by course and module, each with practice"><br><b>Weak Spots.</b><br>The questions you keep missing, a module at a time.
</td>
</tr>
</table>

### Built for your environment

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/admin-branding.webp" alt="White-label branding admin console"><br><b>Make it your own.</b><br>Manage branding, learners, course administration, and AI settings.
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/login-card.webp" alt="Dark Teal sign-in screen"><br><b>A consistent interface.</b><br>Focused authentication, coherent navigation, and accessible controls.
</td>
</tr>
</table>

### Study on the go

<table>
<tr>
<td width="33%" valign="top"><img src="docs/screenshots/phone-dashboard.webp" alt="Mobile dashboard"><br><b>Dashboard</b></td>
<td width="33%" valign="top"><img src="docs/screenshots/phone-lesson.webp" alt="Mobile lesson"><br><b>Lessons</b></td>
<td width="33%" valign="top"><img src="docs/screenshots/phone-listen.webp" alt="Mobile Listen player"><br><b>Listening</b></td>
</tr>
</table>

<p align="center">
<img src="docs/screenshots/appearance.webp" alt="Light, Dark and Mixed theme picker with ten accent colors" width="800"><br>
<sub>Mixed pairs a dark header with a light page. See the <a href="docs/screenshots/phone-landing.webp">mobile preview with a purple accent</a>.</sub>
</p>

---

## Quick start

### Requirements

- Docker with Docker Compose v2, and Git. The setup script can install them on Linux.
- A supported AMD64 or ARM64 environment capable of running Linux containers.
- Internet access for the initial download/build and cloud-provider features, if used.
- An AI provider key or a reachable compatible local model server for AI generation.
- Sufficient memory and disk space for your selected models and optional services. A dedicated GPU is not required for the base application.

### Install with the setup script

```bash
curl -fsSLo install.sh https://raw.githubusercontent.com/razorwill-cmd/learning-with-ai/main/install.sh
# Review the installer before running it.
sh install.sh
```

The installer walks you through four steps:

1. **Checks this computer:** Git, Docker, whether Docker runs and your account may use it, Compose, the port, disk space and memory. When something is missing it shows the exact command and offers to run it for you, such as installing Docker or joining the `docker` group.
2. **Asks for your choices:** the folder (default `~/learning-with-ai`), the optional extras and, on Linux with systemd, whether to set up **Update now** on the Admin page.
3. **Downloads the app** and creates `.env` with random secrets.
4. **Gets the app's parts and starts it,** then shows your one-time administrator setup code. The main parts are downloaded ready-made when they exist for the version you install; so are the 3D depth and explainer video extras. The voices are always built on your computer.

It asks before it changes anything on your computer, and it is safe to run again: after a failure or Ctrl+C it carries on where it stopped. Linux is set up for you; on macOS and Windows (WSL) it tells you how to get Docker Desktop.

To only see whether a computer is ready, without changing anything:

```bash
sh install.sh --check
```

For an unattended installation with every optional learning-media extra enabled:

```bash
sh install.sh --yes --all
```

`--yes` never changes the computer's own setup. Add `--setup-docker` to let it install and start Docker too, and `--updater` to set up **Update now** (a small service on this computer that updates the app when an administrator asks for it). `--port 8096` uses another port (`APP_PORT` in `.env`), `--build` builds every part on your computer instead of downloading the ready-made ones, and `--help` lists the rest.

### Optional services

| Installer option | Service | Purpose |
| :--- | :--- | :--- |
| `--tts` | Kokoro speech | 32 English voices, local speech generation, teacher, voice and podcast tools |
| `--depth` | Depth Anything V2 | Interactive depth and parallax for lesson imagery |
| `--explainer` | Rust video renderer | Narrated visual lesson explainers |

These services run on separate internal Docker networks. They do not need a GPU for their CPU configurations. Initial images and model assets require downloads; disk usage varies with platform and build options.

<details>
<summary><b>Manual installation with Git and Docker Compose</b></summary>

```bash
git clone https://github.com/razorwill-cmd/learning-with-ai.git
cd learning-with-ai
cp .env.example .env
```

Edit `.env` and set strong, distinct `DB_PASSWORD` and `JWT_SECRET` values. Generate each independently with:

```bash
openssl rand -hex 32
```

Optionally set `ANTHROPIC_API_KEY`, or configure your AI provider from the application later. Restrict access to `.env` on your system (on Unix, `chmod 600 .env`).

```bash
docker compose up -d --build --wait
docker compose logs backend | grep 'Setup code' | tail -n 1
```

</details>

### First sign-in

1. Open **[http://localhost:8095](http://localhost:8095)** on the host.
2. Choose **Sign Up**, enter the one-time setup code, and create your administrator account.
3. Sign in and configure your AI provider. You can skip initial AI setup and return to **Admin → AI & System** later.
4. Create your first course or explore the sample course.

Prebuilt images, which the setup script uses, are published to GitHub Container Registry for AMD64 and ARM64 through the project's image-publishing workflow:

- `ghcr.io/razorwill-cmd/learning-with-ai-frontend`
- `ghcr.io/razorwill-cmd/learning-with-ai-backend`
- `ghcr.io/razorwill-cmd/learning-with-ai-reader`
- `ghcr.io/razorwill-cmd/learning-with-ai-depth` (optional extra)
- `ghcr.io/razorwill-cmd/learning-with-ai-explainer` (optional extra)

See [Releases](https://github.com/razorwill-cmd/learning-with-ai/releases) and the [publishing workflow](.github/workflows/publish.yml) for distribution details.

---

## Choose your AI

Learning with AI supports Anthropic's native API and configurable OpenAI-compatible endpoints, giving you control over the model, provider, and hosting arrangement.

| Provider | Connection | Best suited to |
| :--- | :--- | :--- |
| Anthropic Claude | Native Anthropic API | Cloud course generation and supported web research |
| OpenAI | OpenAI-compatible API | Cloud models and configurable main/fast models |
| Google Gemini | OpenAI-compatible Gemini endpoint | Alternative cloud model selection |
| Ollama | Local OpenAI-compatible endpoint | Local inference and reduced reliance on cloud AI |

Configure the provider in **Admin → AI & System** or through `.env`. Feature availability and quality depend on the selected model, API compatibility, and provider capabilities. The current native web-research implementation uses Anthropic's web-search tool; the OpenAI-compatible research path does not perform that same search.

### Example: local Ollama

With Ollama running on the host and the selected models installed, configure:

```dotenv
AI_PROVIDER=openai-compatible
OPENAI_BASE_URL=http://host.docker.internal:11434/v1
OPENAI_API_KEY=
OPENAI_MODEL_MAIN=qwen2.5:7b
OPENAI_MODEL_FAST=qwen2.5:3b
```

Ensure the Ollama endpoint is reachable from the backend container. Use the appropriate host-gateway address or network configuration for your Docker environment; do not expose a local model server publicly without suitable protections.

### Local model sizing examples

| Available resources | Illustrative model choice |
| :--- | :--- |
| 4 GB VRAM / modest CPU system | `qwen2.5:3b` |
| 6–8 GB VRAM | `qwen2.5:7b` |
| 12–16 GB VRAM | `qwen2.5:14b` or `gemma3:12b` |
| 24 GB+ VRAM | `qwen2.5:32b` or `mistral-small:24b` |

These are starting points, not guaranteed hardware requirements or quality benchmarks. Quantization, context length, concurrency, available system RAM, and GPU offload affect feasibility. Large materials may require a larger context window.

---

## Natural voices and talking teacher

The optional Rust speech service runs [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) with ONNX Runtime. Once its assets are installed, speech synthesis can run locally without a cloud speech subscription or per-use API charge.

The voices are not handed out ready-made. Turning them on (`--tts` in the setup script) downloads these parts from their own projects and builds the service on your computer. Each part keeps its own licence, whichever Learning with AI licence you use:

| Part | What it does | Licence |
| :--- | :--- | :--- |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) ([ONNX version](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)) | The voices | Apache-2.0 |
| [espeak-ng](https://github.com/espeak-ng/espeak-ng) | How unusual words are pronounced | GPL-3.0 |
| [misaki-rs](https://crates.io/crates/misaki-rs) | How all other words are pronounced | MIT |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | Runs the voice model | MIT |

The built voices image has espeak-ng inside it, so passing that image on to someone else falls under the GPL-3.0.

| Voice catalog | Count |
| :--- | ---: |
| Native English voices | 28 |
| Curated studio blends (Warm, Studio, Mentor, Oxford) | 4 |
| American English | 23 |
| British English | 9 |
| **Total** | **32** |

Enable the speech service in `.env`:

```dotenv
COMPOSE_PROFILES=tts
TTS_URL=http://tts:8880
```

If other profiles are already enabled, keep them in the comma-separated `COMPOSE_PROFILES` list.

```bash
docker compose up -d --build
```

The service has a persistent speech cache (`TTS_CACHE_MB`, default 1 GB). If Kokoro is unavailable, the Listen player can use the device's supported speech voices instead.

<details>
<summary><b>Optional NVIDIA GPU acceleration</b></summary>

Install a compatible NVIDIA driver and [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html). Generate CDI configuration if required by your setup:

```bash
sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml
```

Add or merge the following into `compose.override.yaml`:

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

CUDA builds are larger than CPU builds. Actual synthesis speed depends on the hardware, drivers, input and configuration.

</details>

---

## System architecture & deployment

Learning with AI is a **Docker Compose–orchestrated, self-hosted application**. The browser runs the React interface; Nginx serves its built assets and proxies API traffic to the Node.js backend. MySQL stores application data, and separate Rust services isolate file extraction and optional media processing. AI inference can use an external provider or a reachable local model server.

```mermaid
flowchart TB
    USER["Desktop browser / mobile PWA"]
    EDGE["Optional HTTPS reverse proxy"]
    USER -->|Local access| FRONTEND
    USER -->|HTTPS| EDGE
    EDGE --> FRONTEND

    subgraph COMPOSE["Docker Compose · Self-hosted application"]
        direction TB
        FRONTEND["Frontend<br/>Nginx + React + TypeScript"]
        BACKEND["Backend<br/>Node.js 22 + Express + SSE"]
        DB[("MySQL 8.4")]
        DATA[("db-data volume")]
        FRONTEND -->|REST / SSE / signaling| BACKEND
        BACKEND --> DB
        DB --> DATA

        subgraph FILES["Internal files network"]
            READER["Rust reader<br/>PDFium / DOCX / SCORM"]
        end
        subgraph SPEECH["Internal speech network"]
            TTS["Optional Rust TTS<br/>Kokoro-82M / ONNX"]
            TC[("tts-cache")]
            TTS --> TC
        end
        subgraph VISION["Internal vision network"]
            DEPTH["Optional Rust depth<br/>Depth Anything V2"]
            DC[("depth-cache")]
            DEPTH --> DC
        end
        subgraph RENDER["Internal render network"]
            EXPLAINER["Optional Rust explainer<br/>Narrated video renderer"]
            EC[("explainer-cache")]
            EXPLAINER --> EC
        end
        BACKEND --> READER
        BACKEND --> TTS
        BACKEND --> DEPTH
        BACKEND --> EXPLAINER
        TURN["Optional Coturn relay"]
    end

    subgraph AI["Configured AI provider"]
        CLAUDE["Anthropic Claude"]
        COMPAT["OpenAI-compatible endpoint<br/>OpenAI / Gemini / Ollama"]
    end
    BACKEND --> CLAUDE
    BACKEND --> COMPAT
    USER -. WebRTC relay if needed .-> TURN
    classDef container fill:#123047,stroke:#2496ed,color:#ffffff
    classDef rust fill:#3a261a,stroke:#d97706,color:#ffffff
    classDef storage fill:#15332d,stroke:#34d399,color:#ffffff
    class FRONTEND,BACKEND,TURN container
    class READER,TTS,DEPTH,EXPLAINER rust
    class DB,DATA,TC,DC,EC storage
```

The AI provider paths are alternatives selected by configuration. The internal service networks shown above are distinct; the backend joins them to communicate with the relevant services. The optional Coturn relay supports WebRTC media connectivity, rather than acting as an AI processing service.

### Technology stack

| Layer | Implementation |
| :--- | :--- |
| Container orchestration | Docker Compose v2, service profiles, health checks, named volumes |
| Distribution | Linux AMD64/ARM64 container builds, GitHub Actions, GitHub Container Registry |
| Frontend | React, TypeScript, Vite, shadcn/ui, Radix UI, Tailwind CSS |
| Web server | Nginx, static asset serving, gzip, Content Security Policy |
| Application API | Node.js 22, Express, TypeScript, REST, Server-Sent Events |
| Database | MySQL 8.4, idempotent startup migrations |
| File processing | Rust reader, PDFium, DOCX extraction, SCORM ZIP processing |
| Interactive code | Pyodide Python and JavaScript in an opaque-origin sandboxed iframe |
| Teacher rendering | WebGL portrait morphing, Canvas2D fallback, Web Audio, phoneme timelines |
| Speech synthesis | Rust, Kokoro-82M, ONNX Runtime, optional NVIDIA CUDA |
| Depth estimation | Rust, Depth Anything V2 |
| Explainer rendering | Rust narrated-video service |
| Real-time communication | WebRTC, signaling, SSE, optional Coturn |
| Authentication | Session cookies, OIDC/SSO, invite and setup workflows |
| Maintenance | Database backups, migration rehearsal, health checks, rollback scripts |
| Testing | TypeScript, ESLint, ShellCheck, Rust tests, Playwright |

### Repository layout

```text
learning-with-ai/
├── frontend/          React application, PWA, Nginx, browser runners
├── backend/           Express API, AI orchestration, learning services
├── db/                MySQL schema
├── reader/            Rust PDF, DOCX and SCORM extraction
├── tts/               Optional Rust Kokoro speech service
├── depth/             Optional Rust depth estimation service
├── explainer/         Optional Rust narrated video renderer
├── scripts/           Deployment, update, backup and rollback tooling
├── tests/             Browser, integration and service tests
├── docs/              Manual, screenshots and design documentation
├── .github/workflows/ CI and image publishing
├── compose.yaml       Container services, networks and volumes
└── install.sh         Installation entry point
```

---

## Configuration

The complete server configuration reference is in [`.env.example`](.env.example). Supported application-level settings can also be managed through the Admin Console.

| Setting | Example/default | Purpose |
| :--- | :--- | :--- |
| `DB_PASSWORD` | Set a strong random value | MySQL credentials |
| `JWT_SECRET` | Set a separate strong random value | Session signing and stored-secret protection |
| `APP_URL` | `http://localhost` | Public application URL for links, cookies and OIDC |
| `SIGNUP` | `invite` | Initial registration policy |
| `SAMPLE_COURSE` | `on` | Starter course for new accounts |
| `AI_PROVIDER` | `anthropic` | AI provider selection |
| `ANTHROPIC_API_KEY` | Optional | Native Anthropic API credential |
| `CLAUDE_MODEL_MAIN` | `claude-sonnet-5-5` | Main teaching model |
| `CLAUDE_MODEL_FAST` | `claude-haiku-5-5` | Fast model for supported checks and summaries |
| `OPENAI_BASE_URL` | Provider-specific | OpenAI-compatible endpoint |
| `OPENAI_MODEL_MAIN` / `OPENAI_MODEL_FAST` | Model-specific | Compatible provider model selection |
| `AI_DAILY_LIMIT_PER_USER_USD` | `1` | Per-user AI spend limit |
| `AI_DAILY_LIMIT_TOTAL_USD` | `3` | Application-wide AI spend limit |
| `COMPOSE_PROFILES` | Optional | Enable additional Docker services |
| `TTS_CACHE_MB` | `1024` | Speech cache size in MB |

Cloud model availability and provider pricing can change. Treat application-side cost controls and estimates as safeguards, not as guarantees of the provider's final invoice.

## Hosting and security

The default frontend port is bound to loopback (`127.0.0.1:8095`). For a remote deployment, put an HTTPS reverse proxy in front and configure `APP_URL` to the real public URL.

Example Caddy configuration:

```caddyfile
learn.example.com {
    reverse_proxy 127.0.0.1:8095
}
```

```dotenv
APP_URL=https://learn.example.com
```

```bash
docker compose up -d
```

The application includes isolated file/media services, sandboxed browser code execution, configurable access controls, and session-cookie protections. HTTPS is important for production cookie security, camera/microphone access, PWA functionality, and browser notifications. See the [manual](docs/MANUAL.md) for deployment and authentication guidance.

<details>
<summary><b>Optional TURN relay for Live Meet</b></summary>

For users behind restrictive NAT or firewalls, enable the Coturn profile and provide your own deployment-specific credentials and external IP:

```dotenv
COMPOSE_PROFILES=turn
TURN_URL=turn:learn.example.com:3478
TURN_REALM=learn.example.com
TURN_USERNAME=lwa
TURN_PASSWORD=replace-with-a-long-random-secret
TURN_EXTERNAL_IP=your-public-server-ip
```

Preserve existing enabled profiles when adding `turn`. Open the required TCP/UDP port `3478` and UDP range `49152–49200` on your firewall, then run `docker compose up -d`. Clients obtain relay configuration through `/api/chat/meetings/ice-config`.

</details>

### What stays local?

| Function | Data and connectivity |
| :--- | :--- |
| Accounts, course records, notes, progress | Stored in the self-hosted application |
| Tutor memory | Off by default. Saved on your server. When enabled, the configured AI provider receives saved preferences and notes with tutor and mock interview messages. Course progress is a separate opt-in. |
| Cached PWA reading | Previously cached supported content can be read offline |
| Local speech, depth, file extraction and rendering | Processed by local services when enabled and available |
| Cloud AI generation | Relevant prompts and learning content are sent to the configured provider |
| Local AI generation | Requests go to your configured local model endpoint |
| Web research, web imports, external media | Require network access and may contact external services |

Self-hosting is not the same as complete offline operation. Review provider privacy terms, keep secrets and backups protected, and review your deployment's access controls before handling sensitive learner data. Browser speech and voice input may depend on device or browser services.

---

## Updates, backups and recovery

### Update with migration rehearsal and rollback

```bash
git pull
scripts/update.sh
```

The update script prepares a database backup, builds replacement images, rehearses pending migrations against an isolated database copy when required, retains the previous application version, and runs health checks. It attempts to roll back if the updated deployment fails verification. Enabled optional services are rebuilt when required by their source changes.

```bash
# Unattended update
scripts/update.sh --yes

# Revert to the retained previous application version
scripts/rollback.sh
```

Always maintain independent backups before upgrades. Automatic rollback is not a substitute for a tested disaster recovery plan.

### Backup and restore

| Command | Purpose |
| :--- | :--- |
| `scripts/backup.sh` | Compressed MySQL backup; retains the newest 14 routine dumps |
| `scripts/backup-to-drive.sh` | Offline archive of database, repository bundle, and Docker images using `BACKUP_DRIVE` |
| `scripts/update.sh --app-dir /path` | Update a deployment in a specified app directory |

Keep a separate secure copy of `.env` and any deployment-specific configuration. The backup scripts do not include `.env`.

<details>
<summary><b>Restore a compatible compressed SQL dump</b></summary>

This operation changes the database. Stop learner writes, verify the backup, and create a fresh backup of the current database first. Use a compatible application/database version.

```bash
gunzip -c BACKUP.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db'
```

</details>

---

## Development and testing

Docker is the primary deployment path. Node.js and Rust tooling are used for local development and service builds. The production frontend is delivered as built assets through Nginx.

```bash
npm install
npm ci --prefix backend
npm ci --prefix frontend
npm run check
```

| Test command | Coverage |
| :--- | :--- |
| `npm run check` | Static checks and configured lint tooling |
| `tests/e2e/run.sh` | Full-stack and security tests with fake AI |
| `tests/browser/run.sh` | Playwright browser tests |
| `tests/update/run.sh` | Update and rollback on an isolated stack |
| `tests/tts/run.sh` | Local Kokoro service testing |
| `tests/reader/run.sh` | PDF, DOCX, SCORM and hostile-file testing |

Run test scripts with their documented dependencies. The fake-AI browser and integration suites exercise application behavior without requiring paid AI calls; they do not establish every live provider's output quality.

The [CI workflow](.github/workflows/ci.yml) builds frontend/backend images, validates Nginx, runs code checks, exercises the Rust reader and voice implementations, and runs the Playwright Chromium browser suite. The separate [publishing workflow](.github/workflows/publish.yml) builds and distributes container images.

For details, see the [complete manual](docs/MANUAL.md). Report reproducible problems through [GitHub Issues](https://github.com/razorwill-cmd/learning-with-ai/issues), without including secrets or private learner records.

---

## Why self-host Learning with AI?

| Need | Learning with AI approach |
| :--- | :--- |
| Personalized teaching | Structured courses plus contextual tutoring, practice and projects |
| Long-term learning | Spaced review, flashcards, weak spots and estimated retention analytics |
| Flexible AI | Native Anthropic or configurable OpenAI-compatible providers, including local Ollama |
| Media-rich instruction | Local natural speech, digital teachers, podcasts, depth exploration and explainers |
| Ownership and deployment | Docker Compose, your database, optional isolated local services, backup and update tooling |
| Organizational learning | Cohorts, gradebooks, messaging, SCORM, xAPI, OIDC and branding under commercial licensing |

## Licensing

Learning with AI is **source-available and free for personal, noncommercial use** under the [Personal Use License](LICENSE). It is not an unrestricted open-source release under its current licensing terms.

| Personal | Commercial |
| :--- | :--- |
| Individual learning, hobbies and private household study | Businesses, schools, nonprofits, government and other organizational deployments |
| Free under the Personal Use License | Separate paid commercial license required |
| Self-host on your own hardware | Licensed self-hosting, organizational use and agreed deployment rights |

Business and organizational use requires a paid license, including internal training, pilots, and deployments offered to learners without charge. Prior releases issued under GNU AGPL remain governed by the terms of those releases.

### Commercial evaluation and custom development

Commercial licensing, white-label deployments, onboarding workflows, and tailored integrations can be discussed based on your organization's needs. A private live evaluation can be requested for commercial inquiries, subject to availability.

**[Request a commercial quote or private evaluation →](https://github.com/razorwill-cmd/learning-with-ai/issues/new?title=Commercial+License+Inquiry)**

Include your intended use, organization type, and approximate learner count. Do not include confidential information in a public GitHub issue. See [Commercial Licensing](COMMERCIAL-LICENSE.md) for details.

---

<div align="center">

<img src="frontend/public/icon.svg" alt="Learning with AI" width="48">

**Learning with AI**

*Learn with purpose. Practice with confidence. Build knowledge that lasts.*

[Get started](#quick-start) · [Read the manual](docs/MANUAL.md) · [Report an issue](https://github.com/razorwill-cmd/learning-with-ai/issues) · [Licensing](#licensing)

<sub>Copyright © 2026 William McFarland.</sub>

</div>
