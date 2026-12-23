# Learning with AI — Complete User & Administrator Manual

> **The authoritative, step-by-step reference to every screen, button, setting, enterprise LMS tool, and end-to-end workflow in Learning with AI.**

---

## Table of Contents

1. [Getting Started & App Navigation](#1-getting-started--app-navigation)
   - [First-Run Admin Setup & Authentication](#11-first-run-admin-setup--authentication)
   - [Navigation Anatomy (Sidebar & Top Bar)](#12-navigation-anatomy-sidebar--top-bar)
   - [Global Search (`Ctrl+K` / `⌘K`) & Appearance](#13-global-search-ctrlk--k--appearance)
2. [Dashboard & Daily Learning Hub](#2-dashboard--daily-learning-hub)
   - [Streaks & Streak Freezes](#21-streaks--streak-freezes)
   - [5-Minute Study Sprint](#22-5-minute-study-sprint)
   - [Today, Continue Learning, Quiz Scores, Review & Weak Spots](#23-today-continue-learning-quiz-scores-review--weak-spots)
   - [52-Week Study Heatmap & Daily Goal Ring](#24-52-week-study-heatmap--daily-goal-ring)
   - [Your Plans, SCORM Courses Due Soon & Discover](#25-your-plans-scorm-courses-due-soon--discover)
3. [Creating & Managing Courses](#3-creating--managing-courses)
   - [4-Step Course Creation Wizard (`/start`)](#31-4-step-course-creation-wizard-start)
   - [Course Overview, Outline & Interactive Route Map](#32-course-overview-outline--interactive-route-map)
   - [Test Out Placement Diagnostic](#33-test-out-placement-diagnostic)
   - [Real-World Roleplay & Scenario Simulator](#34-real-world-roleplay--scenario-simulator)
   - [Printable Course Book & Cheat Sheet Mode](#35-printable-course-book--cheat-sheet-mode)
   - [Sharing, Cloning, Inviting & Exporting Courses](#36-sharing-cloning-inviting--exporting-courses)
4. [Interactive Lessons, Code Labs & AI Tutor](#4-interactive-lessons-code-labs--ai-tutor)
   - [Lesson Reading Toolbar, Reading Comfort & Listen Aloud](#41-lesson-reading-toolbar-reading-comfort--listen-aloud)
   - [Explain Differently, Diagrams & Sandboxed Code Runner](#42-explain-differently-diagrams--sandboxed-code-runner)
   - [Practice Labs, Check Yourself & Teach It Back](#43-practice-labs-check-yourself--teach-it-back)
   - [Highlights, Notes & Web Fact-Checking](#44-highlights-notes--web-fact-checking)
   - [Ask the Tutor & Socratic Mock Interview ("Grill me")](#45-ask-the-tutor--socratic-mock-interview-grill-me)
5. [Quizzes, Projects, Certificates & Credentials](#5-quizzes-projects-certificates--credentials)
   - [Module Quizzes & Adaptive Remediation](#51-module-quizzes--adaptive-remediation)
   - [Hands-On Module Projects](#52-hands-on-module-projects)
   - [Course Certificates, Official Transcripts & Public Portfolio](#53-course-certificates-official-transcripts--public-portfolio)
6. [Study Tools & Learning Insights](#6-study-tools--learning-insights)
   - [Review & Flashcards (`/review`)](#61-review--flashcards-review)
   - [Notes & Highlights Library (`/notes`)](#62-notes--highlights-library-notes)
   - [Weak Spots (`/weak-spots`)](#63-weak-spots-weak-spots)
   - [Podcasts (`/podcasts`)](#64-podcasts-podcasts)
   - [Study Planner (`/planner`)](#65-study-planner-planner)
   - [Personal Knowledge Map (`/knowledge-map`)](#66-personal-knowledge-map-knowledge-map)
   - [Learning Analytics (`/analytics`)](#67-learning-analytics-analytics)
   - [SCORM 1.2 / 2004 Course Player](#68-scorm-12--2004-course-player)
7. [Community, Live Meet & Private Messaging](#7-community-live-meet--private-messaging)
   - [WebRTC Live Meet Studio (Green Room & Live Stage)](#71-webrtc-live-meet-studio-green-room--live-stage)
   - [Session-Gated Live Chat & 25 MB Attachments](#72-session-gated-live-chat--25-mb-attachments)
   - [Private Admin ↔ Learner Direct Messages (`Messages` Drawer)](#73-private-admin--learner-direct-messages-messages-drawer)
   - [Forum, FAQ & Plan of the Week (`/forum`)](#74-forum-faq--plan-of-the-week-forum)
   - [Real-Time Notifications & Course Invitations](#75-real-time-notifications--course-invitations)
8. [Profile, Settings, Offline PWA & Help Desk](#8-profile-settings-offline-pwa--help-desk)
   - [Profile, 8 Milestone Badges & Public Portfolio Editor](#81-profile-8-milestone-badges--public-portfolio-editor)
   - [Settings — All 4 Tabs Explained](#82-settings--all-4-tabs-explained)
   - [Installable PWA & Offline Study Mode](#83-installable-pwa--offline-study-mode)
   - [Help Desk & Support Tickets (`/help-desk`)](#84-help-desk--support-tickets-help-desk)
9. [Admin Console & Enterprise LMS Guide](#9-admin-console--enterprise-lms-guide)
   - [Executive Summary Strip & User CSV Export](#91-executive-summary-strip--user-csv-export)
   - [Tab 1: AI & System (Providers, Spending, Jobs, Updates)](#92-tab-1-ai--system-providers-spending-jobs-updates)
   - [Tab 2: Users & Invites](#93-tab-2-users--invites)
   - [Tab 3: Team & Classroom Cohorts + AI Quizzes](#94-tab-3-team--classroom-cohorts--ai-quizzes)
   - [Tab 4: Gradebook & LMS (Enterprise Gradebook, SCORM, xAPI)](#95-tab-4-gradebook--lms-enterprise-gradebook-scorm-xapi)
   - [Tab 5: Branding & Features](#96-tab-5-branding--features)
   - [Tab 6: Content & Help Desk](#97-tab-6-content--help-desk)
10. [End-to-End Workflows (Visual Playbooks)](#10-end-to-end-workflows-visual-playbooks)
11. [Keyboard Shortcuts & Troubleshooting Reference](#11-keyboard-shortcuts--troubleshooting-reference)

---

## 1. Getting Started & App Navigation

### 1.1 First-Run Admin Setup & Authentication

| Screen | URL | Purpose & Options |
|---|---|---|
| **Sign In** | `/login` | Sign in with **Email + Password**, click **Continue with \<Provider\>** (when OIDC/SSO is configured), or click **Try live demo →** (when `DEMO_MODE=on`). |
| **Create Account** | `/register` | First run: enter the one-time **Setup code** printed by the backend (`docker compose logs backend \| grep "Setup code" \| tail -n 1`) to claim the Admin account. On invite-only instances, learners open an admin-generated `/register?invite=<code>` link. Fields: *Username* (optional), *Full name*, *Email*, *Password* (8+ chars), *Confirm password*. |
| **Reset Password** | `/reset/:code` | Validates a 24-hour admin-generated reset link and saves a new password (8–72 chars). |
| **Guided AI Setup** | `/setup` | Shown automatically to new admins until an AI provider is configured. Paste an Anthropic `sk-ant-...` key or click **Do this later** to configure OpenAI, Gemini, or local Ollama in **Admin → AI & System**. |

### 1.2 Navigation Anatomy (Sidebar & Top Bar)

#### Collapsible Left Sidebar
The sidebar remembers your collapse state and expanded groups in `localStorage`, and automatically expands whichever section contains your current page.

- **Brand Header**: Displays your custom white-label logo & app name; clicks back to **Home** (`/`).
- **Current plan** shows the course title and percentage complete. Select the title to open the course. Use the arrows beside it to switch plans and check cohort due dates. In the collapsed sidebar, use the library icon to switch plans. The card appears once you have a plan.
- **Learn** *(always pinned)*:
  - **Home** (`/`) — Daily learning dashboard.
  - **New plan** opens the course creator from any page.
  - **SCORM Courses** (`/scorm-courses`) — Interactive SCORM 1.2 & 2004 modules your admin uploaded, kept apart from the courses the AI builds. Shown once there is at least one; its badge counts the ones a class assigned you that aren't done yet.
  - **Review** (`/review`) — Unified spaced-repetition queue with a live due-count badge.
  - **Inbox** (`/inbox`) — Conversations and notices from the app, with a badge counting the threads you haven't read.
- **Study tools** *(collapsible, open by default)*:
  - **Study planner** (`/planner`) — Today's plan, your weekly study time, finish dates, and `.ics` calendar export.
  - **Notes** (`/notes`) — Markdown notebook & lesson highlights library.
  - **Podcasts** (`/podcasts`) — Two-host episodes for a module or a whole course.
  - **Projects** (`/projects`) — Hands-on capstone projects across all courses.
- **Insights** *(collapsible, collapsed by default)*:
  - **Analytics** (`/analytics`) — What to do today, measured results, reviews coming up & what needs work.
  - **Knowledge map** (`/knowledge-map`) — What you know in every course, what to learn next & cross-course bridges.
  - **Weak spots** (`/weak-spots`) — Missed questions, by course and module, to practise and explain, with a badge counting the questions still to work on (like Review's). A closed group shows the total of its badges on its heading.
- **Community** *(collapsible, open by default)*:
  - **Forum** (`/forum`) — Discussions, Q&A, FAQ, Feature Requests, and Plan of the Week.
  - **Live Meet** (`/live-chat`) — WebRTC video rooms & live chat *(always visible to Admins; visible to Learners whenever a Live Meet or Live Chat session is open)*.
- **Footer**:
  - **Help & resources** menu: *Sample course*, *Share a plan*, *Request a feature*, *Questions and answers*, and *Help desk* (with unread ticket badge).
  - **Admin** opens the administration area for administrators.

#### Persistent Top Bar
- **Menu** opens the phone drawer or collapses the desktop sidebar. On desktop, use **Ctrl+B** or **⌘B** outside a text field to toggle it. Use the home icon in the page trail to return to the dashboard. Lesson navigation and background tasks adapt to the available width.
- **Right**:
  - **Offline mode** badge *(appears automatically when disconnected from the network)*.
  - **Install app** is the download icon beside the tutor. It opens the browser prompt when available and shows installation instructions otherwise. It is hidden in an installed app window.
  - **Search (`Ctrl+K` / `⌘K`)** — Instant global search across Courses, Lessons, and Notes.
  - **Messages** — Opens the slide-over **Direct Message Drawer** (Admin ↔ Learner private 1-on-1 chat with unread badge; works even when Live Meet/Chat are turned off).
  - **Ask the tutor** — Toggles the draggable AI Tutor widget anywhere in the app.
  - **Notification Bell** — Real-time SSE notification center (invites, DMs, cohort nudges, due reviews, planner deadlines).
  - **Appearance** — Quick popover for Light / Dark / Mixed themes & 10 accent colors.
  - **Account Menu** — *Profile*, *Settings*, *Admin* (admins only), and *Sign out*.

### 1.3 Global Search (`Ctrl+K` / `⌘K`) & Appearance
- **Global Search**: Press `Ctrl+K` (or `⌘K` on macOS) from anywhere. Use `↑`/`↓` to navigate results, `Enter` to open, and `Esc` to close. Searches titles, lesson content, and personal notes with highlighted match snippets.
- **Appearance**: Pick **Light**, **Dark**, or **Mixed** (dark chrome + crisp light reading pages) and any of **10 accent colors** (*Blue, Indigo, Purple, Pink, Red, Orange, Yellow, Green, Teal, Graphite*). Choices sync to your account so they follow you across devices.

---

## 2. Dashboard & Daily Learning Hub

New learners see the course builder, three suggested topics and any SCORM deadlines. Dashboard 2.0 opens on Home (`/`) once you have a course.

To move a dashboard card, drag the dotted handle at its top edge. On a computer, point to the card to reveal the handle. On a phone, swipe elsewhere on the card to scroll. Other cards move as you drag. Choose **Save layout** to keep the new order or **Cancel** to restore your previous layout. Press **Escape** during a drag to undo that move.

You can also choose **Customize** beside your greeting. Drag the dotted handles in the list or drag tiles in the preview. For keyboard control, focus a handle and use the arrow keys, **Home** or **End**. The up and down buttons also change the order. **Auto** lets sections share a row when there is room. **Full row** gives a section its own row. Select **Visible** to hide a section or **Hidden** to bring it back. Keep at least one section visible.

Check **Layout preview** before saving. On smaller screens, select **Preview** and then **Edit sections** to return. Switch between **Desktop** and **Phone** to see the section order and rows. Select **Full-size preview** to see your actual dashboard with the proposed changes. Use **Edit sections** to keep adjusting it. **Save layout** stores your choices for this account in this browser. **Cancel** discards edits. To restore the original arrangement, select **Reset layout** and then **Save layout**. Course creation and SCORM deadlines stay available outside the layout.

### 2.1 Streaks & Streak Freezes
- Click the **Streak pill** (`N days in a row` or `Start a streak today`) next to your greeting to open the Streak popover:
  - Displays your **current streak**, **best streak**, and a **7-day dot calendar** (gold = studied, sky-blue snowflake = frozen, dashed = today).
  - **Streak Freezes** (up to 2 per week):
    - **Rescue yesterday (use 1 freeze)** — saves a streak if you missed yesterday.
    - **Take a rest day (freeze today)** — protects today without breaking momentum.
  - **Reminders & alerts** — jumps directly to **Settings → Audio & Alerts → Daily study reminders**.

### 2.2 5-Minute Study Sprint
Click **⚡ 5-Min Sprint** in the Dashboard header for a guided, timed micro-session:
1. Automatically curates up to **5 high-value items**: due flashcards, most-missed weak spots, due spaced-review quiz questions, and concept recalls.
2. Live **5:00 countdown timer** (click to Pause/Resume; turns red in the final 30 seconds).
3. Keyboard-driven controls: `Space` to flip/reveal, `1` (*Need review / Still tricky*) or `2` (*Got it / Nailed it*), `Enter` to advance, `Esc` to exit.
4. Completing a sprint credits your daily study streak and shows your accuracy & elapsed time.

### 2.3 Today, Continue Learning, Quiz Scores, Review & Weak Spots
- **Today** (once a course is in the [Study Planner](#65-study-planner-planner)): The planner's list for today, first on the page: what is done, what is left with **Start**, and the minutes done of today's time. It takes the place of the Review Card, and of the Continue Card unless the course you opened last isn't in the plan.
- **Plan this course** (until then): Adds the current course to the Study Planner in one click.
- **Continue Card**: Automatically tracks your most recently opened unfinished course (`lwa:last-activity`), displays a progress bar and module/lesson breadcrumb, and offers a 1-click primary CTA (*Write the lessons*, *Start first lesson*, *Continue learning*, or *Go to the quiz*) plus **View full plan**.
- **Best quiz scores** appears as a separate section after you pass three modules with scores. Move, resize or hide it independently of **Module mastery**. Use **Show as a table** to read exact scores.
- **Review Card**: Shows due item count, estimated minutes, and **Start review** (`/review`).
- **Weak Spots Card**: Shows missed questions awaiting mastery and links to `/weak-spots`.

- **Study coach** suggests a next step using reviews, missed questions, the planner and your current course. **Ask AI coach** sends one tutor request to the configured provider with course context, progress and any enabled tutor memory. The initial suggestion runs locally.
- **Module mastery** lets you choose a course and inspect individual modules for completed lessons, quiz scores and prerequisites. Open **Knowledge map** for connections across courses.
- **Achievements** shows progress toward four badges. Your XP total counts 10 per completed lesson and 25 per passed module across current plans. Repeating a quiz adds no extra XP. Removing a course removes its contribution.

### 2.4 52-Week Study Heatmap & Daily Goal Ring
- **Circular Daily Goal Ring**: Tracks today's completed activities against your daily target.
- **Daily goal** lets you choose 1–10 activities per day. It shares the browser's daily goal with Settings and the study calendar.
- **Last 7 days** compares the most recent seven calendar days, including today, with the previous seven. Select a bar for its date and activity count.
- **52-Week Grid**: GitHub-style Sunday–Saturday calendar with hover tooltips per day, weekly total, active days, and all-time total.

### 2.5 Your Plans, SCORM Courses Due Soon & Discover
- **Your Plans**:
  - Search by course title, topic or cohort. Select the card to open its overview, **Resume** for its next lesson, or **Quiz** when ready.
  - **Status Filter** (`All`, `In progress`, `New`, `Finished`) + **Import course** (`.json` course file upload).
  - **4-KPI Strip**: *Plans*, *Lessons finished*, *Modules passed*, and *Quiz average*.
  - **Course Cards**: Progress ring, `Current` badge, lesson/module counts, `Sample` badge, and **Cohort badge + Due/Overdue countdown** when assigned by an admin.
  - **+ Start a new course** card scrolls to and focuses the course builder.
- **SCORM courses due soon** *(shown only when a class has assigned you a SCORM course that is due within 7 days or overdue, and isn't done)*:
  - One line, e.g. *2 SCORM courses due soon · 1 overdue*, with **Open SCORM Courses**.
- **SCORM Courses page** (`/scorm-courses`, sidebar **SCORM Courses**): every SCORM 1.2 / 2004 package your admin uploaded, apart from the courses the AI builds.
  - The library includes unassigned courses. Cohorts add class names, assignments and deadlines. The completion ring counts all passed or completed courses in the library.
  - Select **Completed**, **Open assignments**, **Due soon** or **Overdue** in the summary to filter the list. Select the same total again to show all statuses. **Due soon** includes overdue work and unfinished courses due within seven days.
  - Search by title or cohort and combine the search with a status filter such as **In progress** or **Failed**. **Clear filters** resets both and keeps your sort order.
  - **Priority** puts unfinished courses with deadlines first, followed by unfinished courses without deadlines, then completed courses. Use **Last saved** to find recent work, **Newest** for recent uploads or **Title A–Z** for alphabetical order.
  - Cards show the SCORM version, status, reported score, cohort, deadline and last save when available. Select a card to **Launch**, **Resume** or **Review** the course.
  - With none yet, the page says *No SCORM courses yet.* (admins get **Upload one in Admin**).
- **Discover** shows up to three trending discussions from the past seven days and the featured plan when available.
  - **Plan of the Week**: Community-featured course from the Forum with 1-click **Copy this course** (a free copy of its lessons; older shares offer **Build this plan**).

---

## 3. Creating & Managing Courses

### 3.1 4-Step Course Creation Wizard (`/start`)
Open via **Set up course** or **Or start from a PDF, notes, or URL →** on the Dashboard. Your preferred level, depth, lesson length, and language are remembered automatically.

| Step | Options & What They Do |
|---|---|
| **1. Topic & Source** | Enter **What do you want to learn?** (max 300 chars). Optionally attach your own source material via 3 tabs:<br>• **Upload a file**: Drag-and-drop `.pdf` (up to 5,000 pages, with inline page citations `(p. 14)`), `.docx`, `.txt`, `.md`, `.markdown` (max 100 MB). Scanned pages are read too, a few seconds each: you can fill in the rest meanwhile or come back later, **Cancel this file**, or pick the **Language of the pages** and **Read again** if the text came out wrong. Citations are compared with your file; wrong ones are corrected or removed where the app can tell.<br>• **Paste text**: Paste notes/syllabus (min 200 chars) → **Use this text**.<br>• **From a URL**: Paste any web article, docs URL, or YouTube video (with captions) → **Fetch content**. |
| **2. Your Level** | Pick **New to it**, **I know some basics**, or **Experienced**; select **Course language**; optionally describe **What do you want to be able to do?** (your practical goal). |
| **3. Course Length** | Pick **Quick overview** (3–4 modules), **Full course** (6–8 modules), or **In depth** (9–12 modules), and lesson length (**10**, **20**, or **40 minutes**). |
| **4. Review & Create** | Toggle **Check lessons against the web** (verifies facts & adds citations), review your summary (with inline **Edit** jump links), and click **Create my course**. |

In step 4, open the **Curriculum editor**. Choose **Preview with AI** to spend one outline request, **Write my own outline** to start with a blank module, or skip the editor for automatic generation. Give the course and each module a title. Add descriptions, move modules up or down, or remove them. A course can have 1–40 modules. If you change earlier settings, confirm **Keep outline** or discard it and start again.

The preview stays in this wizard until you leave or reload it. **Create my course** saves the outline in your chosen order and generates lessons for the first module. Lesson generation still uses your AI provider.

After submitting, `/new/:id` shows live background generation progress — you can safely navigate away and watch the **Job pill** in the Top Bar.

### 3.2 Course Overview, Outline & Interactive Route Map
Opening any course (`/plans/:planId`) shows:
- **What's next**: Under the title, how far you are (`40% done · Module 2 of 12`) and the next step, with one button for it: **Start** or **Continue** for the next lesson, **Take the quiz** once every lesson in the module is done, or **Write the lessons** for a module that has none yet. A module whose quiz is waiting is marked **Quiz ready**.
- **Buttons**: **Course book**, **Share link**, **Invite someone** and **Plan settings** (owner), and **More**: *Course podcast*, *Roleplay simulator*, *Test out of modules*, *Export course*, *Export SCORM 1.2*. On a phone the smaller buttons show only their icons.
- **Cohort Assignment Banner** *(if part of a cohort)*: Cohort name, assigner, learner count, and Due / Overdue / Completed badge.
- **View Switcher (`Outline` / `Map`)**:
  - **Outline**: Expandable module cards. Locked modules display unlock requirements; open modules let you click **Write the lessons**, open individual lessons (**Start** / **Review**), or launch the module's **Podcast**, **Project**, or **Quiz**.
  - **Map** shows the modules in learning order. Follow the arrows to see which modules you’ve passed, where you are now, and what’s locked. **Find current module** jumps to your next step. Select a module to open its lessons in **Outline** or check the unlocking requirement. Use the arrow keys to move between modules and **Home** or **End** to reach the first or last one.
  - Select **Knowledge map** beside the Map tab to explore the concepts in this course. Use **Course map** there to return to the route.
- **Course progress** shows completion, modules passed, lessons finished, and the average score on quizzes you’ve passed. On wide screens the panel stays beside the outline as you scroll. On smaller screens, select **Modules** to see the module list, course goal, and source.
- **Jump to module** opens a module in the outline or shows the requirement for unlocking it. **Current module** takes you back to the module you’re working on. Both actions clear the outline filters.
- **Search course outline** finds modules and available lessons by title or description. Select **Remaining** to hide passed modules and finished lessons. **Show full outline** clears both filters.
- **What's Next (`NextPathsPanel`)**: Once a course reaches ≥60% completion (or finishes), generates 3 tailored follow-up course paths (*Next Level*, *Hands-On Specialty*, *Adjacent Skill*) with 1-click **Start course →**.

### 3.3 Test Out Placement Diagnostic
Choose **More → Test out of modules** on any unfinished course:
1. AI generates a focused diagnostic quiz spanning remaining modules.
2. Answer with mouse or keyboard (`A`–`D` / `1`–`4`), then click **Finish & place me**.
3. Modules you already know are automatically marked **Tested out**, unlocking later modules immediately.

### 3.4 Real-World Roleplay & Scenario Simulator
Choose **More → Roleplay simulator** to practice applying course knowledge under pressure:
1. **Pick a Scenario**: Choose from 4 built-in presets (*Mock Job Interview*, *Live Troubleshooting & Crisis Call*, *Stakeholder Pitch & Objection Handling*, *Real-World Practical Consultation*) **or** check **Or design a custom scenario** to define any custom situation and counterpart role.
2. **Live Simulation**: Chat via text or **Voice Dictation**. Toggle **Need a hint?** for a live AI coach suggestion without breaking character.
3. **End & Get Debrief**: Receive an **Overall Score (`/100`)**, a **4-dimension rubric breakdown**, *What you nailed* vs. *Where to sharpen*, and a 1-click **+ Add Flashcard** button to capture your biggest gap.

### 3.5 Printable Course Book & Cheat Sheet Mode
Click **Course book** (`/plans/:planId/book`) to open a full-screen distraction-free reader:
- **Full Book vs. Cheat Sheet**: Switch between the complete illustrated textbook and a condensed exam-prep cheat sheet.
- **Search book…**: Instant full-text filter across all lessons (`Esc` clears search; pressing `Esc` again exits the book).
- **Paper & Typography**: Choose **White**, **Sepia**, or **Night** paper; scale text (`A−`, `A`, `A+`); toggle **Sans / Serif**.
- **Export**: Download clean **Markdown (`.md`)** or click **Print / PDF** for a print-formatted book with Table of Contents, sources, and Practice Q&A appendix.

### 3.6 Sharing, Cloning, Inviting & Exporting Courses
On the course page (**Export course** and **Export SCORM 1.2** are under **More**):
- **Share link** *(owner)*: Generates a public read-only link (`/shared/:token`). Anyone opening it can preview the curriculum and click **Clone to my library** at **zero AI cost**. Click **Revoke** anytime to disable the link. Sharing the course in the Forum turns this link on too, and revoking it stops Forum copies.
- **Invite someone** *(owner)*: Share the course directly with another user on your server.
- **Export course**: Downloads a portable `.course.json` backup file (re-importable on the Dashboard).
- **Export SCORM 1.2**: Downloads a self-contained **SCORM 1.2 `.zip`** package ready for Moodle, Canvas, Cornerstone, Workday, or TalentLMS.
- **Plan settings** *(owner)*:
  - **Check new lessons against the web** (`useSources`)
  - **Write one step ahead** (`autoWrite` — pre-generates the next module automatically)

---

## 4. Interactive Lessons, Code Labs & AI Tutor

### 4.1 Lesson Reading Toolbar, Reading Comfort & Listen Aloud
Every lesson (`/plans/:planId/lessons/:lessonId`) includes a top toolbar:
- **Lessons · X of Y**: Opens the slide-over module drawer to jump between lessons.
- **Export**: Save the current lesson as a multi-page **PDF** or **Markdown (`.md`)**.
- **Listen**: Opens the bottom **Listen Aloud** player:
  - Reads paragraph-by-paragraph with live highlighting and auto-scroll.
  - Supports **13 offline Kokoro neural voices** (with automatic pre-fetching) or your device's built-in speech engine.
  - Controls: *Previous*, *Play/Pause*, *Next*, *Voice selector*, *Speed* (`0.75×`–`1.5×`).
- **Practice lab**: Opens the AI-generated sandboxed simulation (see §4.3).
- **Explainer video** *(when the server runs the explainer service)*: An animated explainer of the lesson.
- **Reading (`Aa`)**: Live **Reading Comfort** menu — Text size (`S/M/L/XL`), Line width (`Narrow/Default/Wide`), **Dyslexia-friendly spacing**, **High-contrast mode**, and **Reset**.
- **Key concepts** lets you save a concept as a flashcard. On a phone, tap **Show** to expand the list. A check mark confirms each card you save while the lesson is open.
- **On this page** tracks your current section as you read or listen. In lessons with six or more sections, **Find a section** searches headings and practice activities. Select a result to jump there. On smaller screens, tap the section count in the bottom bar to open the list.
- On wide screens, **Check yourself** takes you to practice exercises and **Top** returns to the title. The bottom bar shows how many lessons you’ve finished in the module and keeps the next action in reach. Use the left arrow to revisit the previous lesson when it’s available.

### 4.2 Explain Differently, Diagrams & Sandboxed Code Runner
- **Explain Differently**: On any major explanation block, click **Explain differently** to get an instant alternative view:
  - *Simpler* · *With an example* · *Another analogy* · *Visually (diagram)* (renders an interactive Mermaid diagram).
- **In-Browser Code Runner**: Every Python (`python`/`py`) and JavaScript (`js`/`node`) block includes:
  - **Edit** (or double-click code; `Tab` indents 4 spaces; `Ctrl/Cmd+Enter` runs).
  - **Run / Stop** — executes safely inside an opaque-origin sandboxed browser iframe (Python runs via Pyodide with NumPy, pandas, Matplotlib, and scikit-learn; renders stdout, stderr, and Matplotlib charts inline).
  - **Reset** & **Copy**.
- **Rich Media**: Lessons also render Mermaid diagrams, verified Wikipedia figures, and embedded YouTube references.

### 4.3 Practice Labs, Check Yourself & Teach It Back
- **Practice lab**: Generates a custom interactive HTML/JS simulation tailored to the lesson (e.g., physics sliders, sorting visualizers, financial calculators) inside a sandboxed iframe, complete with instructions, **Regenerate**, and **Expand / Compact** fullscreen mode.
- **Check yourself**: At the end of a lesson, click **Write practice exercises** (if not yet written) for interactive multiple-choice and free-text practice questions with instant AI-graded feedback and **Try again**.
- **Teach It Back**: Explain the lesson's core idea in your own words (type or click **Speak explanation** for voice dictation). AI evaluates your explanation with a verdict (*Spot on*, *Mostly there*, or *Not yet*), *What you got right*, *What's missing or off*, and a concrete tip.

### 4.4 Highlights, Notes & Web Fact-Checking
- **Highlights & Inline Notes**: Select any passage in a lesson to pop up **Highlight** or **Add note**. Click any existing highlight to edit its note or remove it. All highlights appear in **Notes → Highlights** with deep links (`?highlight=ID`) that scroll straight back to the passage.
- **Sources & Fact-Checking**: At the bottom of each lesson, review cited web sources. Course owners can click **Check against the web / Check again** to rewrite & verify the lesson against live web sources, and **Switch to the other version** to compare or restore the previous version.
- **Pinned Bottom Bar**: Shows lesson progress (`X of Y`) and advances you with **Finish and continue** or **Finish and take the quiz**.
- **Quick review**: Finishing a lesson opens two or three short questions about it. Each answer is checked at once, with the reason; **Skip** or `Esc` goes straight on. There's no score. Every question you answer comes back in **Review**: in 3 days if you were right, tomorrow if you weren't (it's then also a **Weak spot**). The questions are written while you read, so a lesson you finish very quickly may have none.

### 4.5 Ask the Tutor & Socratic Mock Interview ("Grill me")
**Tutor memory** is off by default. Select the brain icon beside the message box, enter a goal, teaching preferences or notes, then enable **Use my memory** and choose **Save memory**. You can add your message draft to the notes. Saved settings follow your account across devices and new chats.

When enabled, tutor and mock interview messages include these details in the request to your AI provider. **Use current course progress** can also include up to six module titles with quiz pass status and weak spot counts from the current course. Leave sensitive information out. Turn memory off and save to pause it. Choose **Forget → Delete memory** to erase the saved profile. Your courses and study history stay intact.

Click **Ask the tutor** in the Top Bar (or expand to full-page `/tutor`):
- **Two Modes**:
  - **Tutor**: Patient, context-aware Q&A grounded in your current lesson/course.
  - **Grill me (Mock interview)**: Socratic mode where the AI challenges you with probing questions and critiques your answers.
- **Controls**: Course language selector, **Image attachment** (paperclip), **Voice dictation**, and **Read tutor replies aloud** speaker toggle.
- **Full-Page `/tutor` Extras**: 4 Quick Prompt chips (*Explain simply*, *Quiz me (3 Qs)*, *Real-world analogy*, *Common pitfalls*), **Export .md**, and per-reply **+ Flashcard** & **Copy** buttons.

---

## 5. Quizzes, Projects, Certificates & Credentials

### 5.1 Module Quizzes & Adaptive Remediation
Open a module's quiz once all lessons in that module are complete (70% required to pass):
- **Quiz**: The top says which question you're on and how many right answers pass (`Question 3 of 10 · 7 right to pass`). **Flag for review (`F`)**, options (`A`–`D` or `1`–`4`), **← Previous / Next →**, and on wide screens a **Questions** grid showing answered and flagged ones. No timer.
- **Unanswered Guard**: Clicking **Finish quiz** with unanswered or flagged questions shows an inline banner (**Review remaining** or **Submit anyway**).
- **Results Screen**:
  - Visual `ScoreGauge`, pass/fail summary, and **+ Add all missed to Flashcards (N)**.
  - Filter answers by **All**, **Missed**, or **Correct** with full explanations.
  - **Teach me what I missed**: Generates an adaptive mini-lesson targeting the exact misconception behind any missed question.

### 5.2 Hands-On Module Projects
Click **Project** on any module (or browse all projects in **Study tools → Projects**, which lists the ones to work on first: asked to revise, then not handed in yet; filters appear past 6 projects):
- Generates a practical capstone brief tailored to the module.
- Draft your submission (auto-saved locally), attach files/code, and submit for structured AI rubric grading with strengths, gaps, and revision guidance.

### 5.3 Course Certificates, Official Transcripts & Public Portfolio
- **Course Certificate** (`/plans/:planId/certificate`): Unlocked when all module quizzes in a course are passed. Click **Get my certificate** to issue a verifiable credential (`/certificates/:code`) with **Copy link**, **Print or save as PDF**, and **Remove it**.
- **Official Transcript** (`/transcripts/new` via **Profile** or **Settings → Account & Privacy**):
  - Select which courses to include (*Select all*, *Completed only*, or custom checklist). Email is kept private.
  - Generates a tamper-evident verification code (`TR-XXXX-XXXX-XXXX`) at `/transcripts/:code` with an Official Seal, 5-stat academic summary, module score tables, **Copy verify link**, **Export JSON**, **Withdraw**, and **Print / Save PDF**.
- **Public Proof-of-Work Portfolio** (`/portfolio/:code`):
  - Configured under **Profile → Public Portfolio** (headline, bio, toggles for *Show verified certificates* and *Show graded module projects*).
  - Shareable public showcase page with **Copy link** and **Print / PDF**.

---

## 6. Study Tools & Learning Insights

### 6.1 Review & Flashcards (`/review`)
Choose **Adaptive practice** on the dashboard, in Review or in Weak Spots. The app prioritizes missed and overdue items and adjusts the order after each answer. After a miss it looks for another question from the same module before retrying. After a correct answer it favors a change of topic. Each selection has a short explanation. This runs locally and keeps the usual review intervals. Choose **Standard order** before answering to switch back.

Every question you have answered (in a module quiz or the quick review after a lesson) and every flashcard comes back here just before you would forget it: after 1, 3, 7, 14, 30, 60 and then 120 days while you keep getting it right, and after a day when you miss it.
- **Choose a round** with all ready items, one course’s questions, or just flashcards. Pick a five-item mini round, a ten-item quick round or all selected items. The available choices and time estimate follow your selection. For large backlogs, the picker shows up to 200 questions at a time plus due flashcards. The sidebar counts all due items.
- **Quick start** opens a round automatically when ten or fewer items are ready. Before answering, use **Pause → Choose another round** to change your selection or manage flashcards.
- **Pause** keeps your place while the page stays open. Use **Resume** to continue. After answering at least one item, **End round** shows your results so far. Unanswered items stay due. You can skip a question or flashcard without giving it a new rating.
- **A round**: Questions and flashcards take turns. One line shows how far you are (`3 of 10 · 1 missed`). Answer with the mouse or keys `1`–`4`; **Read aloud** and **Skip** are there too. A missed question shows the right answer, **Teach me differently before moving on**, and comes back at the end of the round marked **Retry**. Turn a flashcard with **Show the answer** (`Space`), then **Not yet** (`1`) or **I knew it** (`2`).
- **Right, but I guessed** (`G`): After a right answer, brings the question back tomorrow instead of days later. It is not counted as a miss.
- **Round done** shows first-try results and the next review dates. Skipped items that you never answered are excluded from the score. Expand **Worth revisiting** entries to see answers you missed or guessed, available explanations and links to the original modules. **Keep going** retains the round size and source while more are ready. **Choose a round** lets you change them.
- **Your flashcards** (below): **+ New card** (with voice dictation), **Import CSV** (up to 100 `front,back` rows), **Export Anki CSV**, and the list: filter by *All*, *Due*, *Mastered*, *Learning* or *New*, search, read aloud or delete.
- **Practice weak spots** (`/review?weak=1`): Just the questions you have missed and not yet got right twice in a row, due or not. Answers before a question is due are practice: they don't change when Review brings it back.

### 6.2 Notes & Highlights Library (`/notes`)
- **Notes Tab**:
  - **+ New note** + **4 Templates**: *Blank note*, *Lesson summary*, *Cornell notes*, *Code snippet*.
  - **Sidebar**: Search, Sort (*Newest*, *Title A–Z*, *Longest*), and Pin (`★`).
  - **Saving** starts 550 ms after you stop typing, when you switch notes or leave the editor, or when you press `Ctrl/Cmd+S`. **Saved** means the server confirmed your changes. If you see **Retry save**, keep the tab open and try again. You can also use **Copy** or **Export .md** to keep a local copy.
  - **Editor** tools include **Write / Split / Preview** modes, the Markdown toolbar (`B`, `I`, `H2`, List, Task, Quote, Code), voice dictation, **+ Flashcard**, and **Delete**.
- **Highlights Tab**:
  - Filter by search, **With notes only**, or course pills; **Export .md**; click **Open in lesson →** to jump straight to the highlighted passage.

### 6.3 Weak Spots (`/weak-spots`)
Questions you miss (in a module quiz, the quick review after a lesson, or Review) stay here until you answer them right **twice in a row** in Review.
- **At the top**: How many there are, **Practice all**, and **Show all answers**.
- **By course, then module**, most-missed first. Each module has **Practice these**, a practice round of just its questions (`/review?weak=1&module=…`). Only answers to questions that are already due change their review schedule.
- **Each question** says how often you missed it, how close it is to leaving the list (*0 of 2 right* or *1 of 2 right*), and when it is back in Review. The answer stays hidden until **Show answer**.
- **Explain it**: An explanation of the question and its answer. Under it, **Explain it another way** gives a short lesson with a check question.
- **+ Flashcard** turns the question into a flashcard; **Go to the lesson** opens the lesson it came from (**Go to the course** for a module quiz's question).
- Search appears once there are more than 20.

### 6.4 Podcasts (`/podcasts`)
Turn any module or entire course into an engaging 2-host audio episode:
- **New episode**: Choose Course, Scope (*Whole-course recap* or a module), and **4 Show Formats** (*Deep Dive*, *Debate*, *Rapid Cram*, *ELI5 Story*) → **Record & open studio →**.
- **Studio Controls**:
  - Switch between **Studio cams** (audio-reactive visual hosts) and **Transcript** (clickable turns).
  - Choose **Host A** & **Host B** Kokoro voices, playback speed (`0.75×`–`2×`), and **Music** (WebAudio intro/outro stingers).
  - **Live Interrupt & Ask Call-In**: Type or speak a question mid-episode and click **Ask hosts** — the hosts pause and answer your question live in character!
  - **Download audio** (`.mp3`/`.wav`), **Save .txt** transcript, and full **MediaSession** lock-screen controls.

### 6.5 Study Planner (`/planner`)
Set your time once; it says what to do today and when you'll finish. It makes no AI calls.
- **Today**: Reviews first, then the lessons and quizzes that fit today's time. Finished ones stay, ticked. When the time is used it says **Done for today**, with **Go ahead** for whoever wants more.
- **My study time**: Minutes for each weekday (up to 4 hours), or **Off**. Shared by all your courses, and saved as you change it. Until you set it, 30 minutes every day.
- **My courses**: What is left, when you'll finish at this pace, and an optional **Target date**. If the target can't be met, it offers more study time or a later date. Several courses take turns; one with a tight target goes first.
- **The plan**: The **Next 7 days**, or the **Whole plan** by week. Miss a day or finish early, and it moves.
- **Add to calendar** downloads the next 4 weeks as an `.ics` file for Google Calendar, Apple Calendar or Outlook, one all-day event per study day. The file doesn't update by itself: download it again after a change.
- **How it counts**: Lessons take the length chosen for the course (40 minutes without one), quizzes 15 minutes, and three review questions a minute, up to half of a day. Modules not written yet count as many lessons as the course's others have on average, so those numbers say "about". A lesson longer than the day carries on the next day; its time counts once you finish it.

### 6.6 Personal Knowledge Map (`/knowledge-map`)
- Use the counts above the map to filter by **Strong**, **Fading soon**, **Weak concepts**, or **Not started**. The counts follow the course you’re viewing. **Reset** clears both the search and strength filter.
- **Study next** prioritizes due reviews and missed questions. Otherwise, it suggests the next available step in an unfinished course, favoring the course where you most recently finished a lesson.
- **3 Views**:
  - **Map**: One card per course with a numbered dot per module (filled = all lessons done, outline = still to do, dashed = not open yet) and what comes next. Pick a course to see its modules in learning order with every concept; **Next** opens the next lesson or quiz. Toggle **Show/Hide links**, filter by memory strength, go fullscreen, or **Export SVG**.
    - Keyboard: `Tab` to the map, arrow keys / `Home` / `End` to move, `Enter` to open, `Esc` to go back.
  - **By course**: Mastery progress bars + clickable concept chips.
  - **Bridges**: Concepts in different courses with the same name, or sharing two or more meaningful words.
- Select a concept to open its lesson, save a flashcard, practice weak spots, or explore related concepts. **Show module on course map** takes you to the corresponding step in the course. For a locked lesson, **View requirements** shows what to finish first.

### 6.7 Learning Analytics (`/analytics`)
Every number is measured; with nothing to measure yet, the page says so.
- **Today**: Questions and flashcards ready now (**Start review**), and the next step in the course you studied last (**Continue**).
- **4 results**: *Reviews answered right*, *Quiz average* (best score per quiz taken), *Days studied* of the last 30, and *Lessons, last 7 days* against the 7 before.
- **Study days**: The last 12 weeks, one square per day. **Reviews coming up**: ready now, later today, and each of the next 6 days.
- **Needs work**: Modules with questions you missed, most missed first; **Practice** asks only that module's. Also lessons finished over two weeks ago that aren't in Review yet: **Take the quiz** (which adds them), or **Read again** while the module is unfinished.
- **Last 8 weeks**: Lessons finished and quizzes taken in each 7 days, beside your recent quiz scores.
- **Courses**: Most recently studied first, with the Knowledge Map's progress, module dots and next step.
- **Export Report (.md)** downloads the same numbers.

### 6.8 SCORM 1.2 / 2004 Course Player
- Launches uploaded SCORM 1.2 (`window.API`) and SCORM 2004 (`window.API_1484_11`) packages in a full-viewport player modal.
- The top bar shows the course title, version, status, score and save state. **Save progress** writes pending changes immediately. The player also saves when the course requests it, every 15 seconds while there are changes and when you switch tabs.
- Use **Exit & Save** before closing the browser. It waits for pending changes. If saving fails, keep the player open and select **Retry save**. **Exit without saving** discards unsaved changes.
- The course controls which bookmarks it reports and where it resumes. Saved data for one course is limited to 64 KiB per learner. If a save exceeds that limit, the last successful save remains available.
- Automatically persists CMI state (`cmi.core.lesson_status`, `cmi.core.score.raw`, `cmi.suspend_data`, `cmi.core.lesson_location`, `cmi.core.total_time`, and SCORM 2004 equivalents) to MySQL and emits **xAPI 1.0.3** statements upon completion/pass/fail.

---

## 7. Community, Live Meet & Private Messaging

### 7.1 WebRTC Live Meet Studio (Green Room & Live Stage)
Accessible via **Community → Live Meet** (`/live-chat`).

#### Session Gating & Scheduling
- **Admins** always have access to **Live Meet** and can click **+ Schedule / Announce Meet** to configure:
  - *Meeting title*
  - *Who can join*: **Everyone** or **🔒 Selected people** (private invite-only room with search & multi-select)
  - **Start live right now** checkbox (or pick *Date & time* + *Duration* `30m`–`2h`)
  - *Agenda / announcement note*
  - Optional *External Zoom / Google Meet link* (leave blank to use the built-in WebRTC Studio)
  - *Announce in `#general`* (or *Send private DM invite to each selected person*)
- **Meet Hub**: Lists meetings that are live, upcoming (with **RSVP / Attending ✓** and **+ Calendar `.ics`**), and past. Admins can **Go Live**, **End Meet**, or **Remove**.

#### Phase 1 — Pre-Join Green Room
Before entering a live call, participants check their setup in a dedicated Green Room:
- Mirrored camera preview + **Mic on/Muted**, **Cam on/Cam off**, and **✨ Blur** toggles.
- Live Web Audio **Microphone level meter** (`Speak to test` / `Sound detected`).
- **Microphone** & **Camera** device selectors.
- Click **Join Live Meet** to connect (uses configured STUN + optional self-hosted Coturn TURN servers via `/api/chat/meetings/ice-config`).

#### Phase 2 — Live WebRTC Stage
- **Top Bar**: Pulsing `Live` badge, elapsed call timer, participant count, `REC` indicator (when recording), Admin **🔇 Mute all**, **Collapse/Expand chat**, and Admin **End Meet** (instantly ends the room for everyone).
- **Stage Features**:
  - **Active Speaker Glow**: Automatic green ring + animated 3-bar equalizer on whoever is speaking.
  - **Pin / Spotlight Layout**: Automatically activates on screen share or when clicking **📌 Pin** on any participant tile.
  - **Raised Hands Queue**: Banner listing raised hands; Admins can lower individual hands or **Lower all**.
  - **Host Moderation** *(Admin hover on remote tiles)*: **🔇 Mute**, **Lower ✋**, and **Remove** (kicks peer).
  - **Floating Reactions**: Animated emoji bursts (`👏 🔥 ❤️ 👍 🎉 😂`).
- **Bottom Control Dock**: `Mute`, `Video`, `Share Screen`, `Raise Hand`, `React`, `Blur`, Admin `⏺ Record` (local `.webm` recording), and `Leave`.

### 7.2 Session-Gated Live Chat & 25 MB Attachments
- Admins control standalone chat with the **Start Live Chat / End Live Chat** toggle bar (off by default; opens automatically during an active Live Meet).
- **4 Channels**: `#general`, `#study-help`, `#showcase`, `#off-topic`, plus a **Direct Messages** list.
- **25 MB Attachments** (up to 4 per message): Drag-and-drop, paste (`Ctrl+V`), or pick **🖼️ Image** (with full-screen lightbox), **🎬 Video** (inline player), or **📎 File**.
- **Message Actions**: Search messages, **Quote**, **DM**, **Delete**, `</>` code blocks, 10-emoji picker, voice dictation, and Admin **Clear** channel.

### 7.3 Private Admin ↔ Learner Direct Messages (`Messages` Drawer)
- Click **Messages** in the Top Bar (or click any DM notification) to open the slide-over 1-on-1 chat drawer — **always available even when Live Meet and Live Chat are turned off**.
- **Admins** see a searchable list of all learners with unread badges and previews; **Learners** open directly into their private thread with their admin.
- Delivered in real time over SSE (`lwa:dm-received`) with instant toast alerts.

### 7.4 Forum, FAQ & Plan of the Week (`/forum`)
- The **Community hub** in **Forum** links to **Request a feature**, **Questions and answers**, **Share a plan** and the current Plan of the week when one is featured.
- Use **Save** to bookmark a discussion and **Follow** for new reply alerts. Each control works independently. Select **Saved** or **Following** on the discussion to undo it. These lists are private to your account and available across devices.
- **For you** brings together discussions you started, joined, saved or followed, with recent activity first. **Trending** ranks discussions active in the last seven days by recent replies, net votes and freshness. **Unanswered questions** shows questions still waiting for their first reply.
- Mention another learner by typing their public **@username** in a discussion or reply. Use their profile handle. The forum recognizes up to 12 distinct handles in each post.
- **Request a feature** opens the public request board at `/forum/static-request-post`. Search for an idea first. Vote on an existing request, add details in **Reply**, or use **Copy link** to share it. Vote the same way again to remove your vote.
- For a new idea, choose **New request** and select **AI module**, **App feature** or **Improvement**. Add a title and describe what you want to accomplish. Check the suggested matches before posting. Use **Help desk** for private support.
- **My requests** shows your submissions. Filter by type or status, sort by vote score or date, and use **Refresh requests** to see the latest replies. Admins can select **Update status** to mark a request **Open**, **Planned**, **In progress**, **Released** or **Not planned** and publish an optional note. Earlier suggestions remain open until an admin updates them.
- Open **Help & resources** → **Questions and answers** to browse the FAQ at `/forum/static-faq-post`. Choose a topic from the left column or the topic menu on a phone. Search across questions and answers using words in any order, such as `PDF scan` or `SCORM save`. Counts show how many answers match in each topic.
- **Expand all** and **Collapse all** apply to the current results. **Clear filters** returns to the full list. An answer can also take you directly to a relevant screen, such as **Open Settings**.
- **Copy answer link** opens a specific question for another signed-in user on the same site. **Copy FAQ link** shares the whole list. If clipboard access is blocked, select and copy the displayed address. For a private support request, use **Open Help desk**.
- **Discussions**: Filter by category (*Discussion*, *Question*, *Showcase*, *Study Tip*, *Feature Idea*), sort (*Newest*, *Top voted*, *Most discussed*, *Unanswered*), search, upvote/downvote, quote replies, and write in Markdown with live preview & voice dictation.

#### Share a plan and Plan of the week

- **Help & resources** → **Share a plan** opens the Plan gallery. Search by title, topic, author or recommendation. Filter by availability, select **My shares**, or sort by votes or date. **Copy post link** links to the forum entry.
- Choose a course you own and select **Course and lessons** to publish a copyable course. Review the outline, edit the summary or use **Draft with AI**, then add an optional recommendation. Sharing turns on a public **Share link**. Anyone with the link can preview the course.
- Choose **Topic only** to post your name, the course title, topic and recommendation. This leaves any existing Share link unchanged. Courses you don’t own can only be shared as topics.
- **Ready to copy** offers **Preview course** and **Copy this course**. A copy includes written lessons at no AI cost. Progress starts fresh and lessons unlock in order. Topic suggestions offer **Build this plan** to start a new AI course.
- To stop new copies, open the original course’s **Share link** menu and select **Revoke**. The gallery post stays visible with **Link off**, and learners can still build from its topic. Existing copies remain in their libraries.
- Admins can select **Feature** to pin the Plan of the week in the gallery and on learner dashboards. Choose a different plan to replace it, or select **Remove feature** to unpin it.


### 7.5 Real-Time Notifications & Course Invitations
- Open the bell and select **Community** for mentions, replies to your discussions and requests, followed discussions, and the latest admin update on each of your requests. Select an alert to open its source. Following starts with new replies. People who follow their own posts receive only one alert for each reply.
- The bell shows up to 25 recent alerts across categories, including up to 20 community alerts from the past 14 days. It refreshes on new activity and when opened. **Mark all read** records your read state for this account in this browser.
- Choose **Preferences** to control alert categories under **Settings**. **Messages** includes private messages, meetings and invitations. **Study** includes review, practice and planner reminders.

---

## 8. Profile, Settings, Offline PWA & Help Desk

### 8.1 Profile, 8 Milestone Badges & Public Portfolio Editor
Open via **Account Menu → Profile** (`/profile`):
- **Hero Card**: Avatar, display name, Admin badge, streak pill, and 5-stat Mastery Strip.
- **Tab 1 — Overview & Badges (`X/8`)**: Tracks 8 unlockable badges (*First Steps*, *Deep Learner*, *Scholar*, *Quiz Ace*, *Week Warrior*, *Course Finisher*, *Project Builder*, *Podcast Listener*), plus **Credentials & transcripts** and **Active courses**.
- **Tab 2 — Public Portfolio**: Set *Headline*, *Short bio*, toggle *Verified certificates* & *Graded module projects*, then **Publish / Update / Copy link / Open / Unpublish**.
- **Tab 3 — Account & Avatar**: Choose from built-in avatars, update *Username*, *Full name*, or change your password.

### 8.2 Settings — All 4 Tabs Explained
Open via **Account Menu → Settings** (`/settings`):

| Tab | Sections & Every Option |
|---|---|
| **1. General & Reading** | • **Appearance**: Open Theme (Light/Dark/Mixed) & 10-Accent popover.<br>• **Accessibility & Reading Comfort**: Dyslexia-friendly font, High-contrast borders, Lesson text size (`S/M/L/XL`), Reading width (`Narrow/Default/Wide`), Reset defaults.<br>• **Default Course & Study Goal**: Default language, starting level, course depth, lesson length (`10/20/40m`), and **Daily study goal** slider (`1–10` activities/day, synced live with the Dashboard heatmap ring).<br>• **AI Models**: Displays active main/fast model and provider. |
| **2. Audio & Alerts** | • **Read-Aloud & Podcast Voices**: Playback speed (`0.75×`–`2×`), Lesson & Flashcard voice, Podcast Host A & Host B voices.<br>• **Daily Study Reminders (`#reminders`)**: Toggle **Daily reminder in this browser** (Web Push via VAPID), pick reminder hour (24h), click **Send a test**.<br>• **Notification Center Alerts**: Individual checkboxes for *Private Direct Messages*, *Course Invitations*, *Forum Replies*, *Spaced-Repetition Reviews*, *Weak Spots*, *Study Planner Deadlines*, plus **Enable all categories**. |
| **3. Account & Privacy** | • **Account Overview**: Quick links to *Edit profile & avatar* and *View public portfolio →* (when published).<br>• **Keyboard Shortcuts**: Built-in reference card.<br>• **Privacy**: Auto-saving selectors for *Who can find you by name*, *Who can find you by email*, *Who can invite you to a course*, and *Show/Hide partial email in search*.<br>• **Official Transcript**: View, copy link, withdraw, or issue new verified transcripts. |
| **4. Courses & Data** | • **Your Courses**: Individual delete or **Delete all courses**.<br>• **Backup & Restore**: **Export backup** (downloads full `.json` of courses & progress) and **Import backup**.<br>• **Local Browser Caches**: **Clear local drafts & read markers**.<br>• **Danger Zone (Admin only)**: **Reset server** (`/admin/reset`) — wipes database and re-seeds defaults. |

### 8.3 Installable PWA & Offline Study Mode
- Select the **Install app** download icon in the top bar (or your mobile browser’s *Add to Home Screen*) to run Learning with AI like a native app.
- The Service Worker (`/sw.js`) automatically caches opened courses, lessons, flashcards, notes, and podcasts so you can continue studying offline (indicated by the **Offline mode** pill in the Top Bar).

### 8.4 Help Desk & Support Tickets (`/help-desk`)
- Open via **Sidebar → Help & resources → Help desk**.
- **Quick Report Composer**: Choose *Something's broken* (Bug), *Something's confusing* (Question), or *An idea* (Idea), describe the issue, and click **Send report**. Automatically attaches the current page URL, browser user agent, and viewport dimensions.
- **Inbox & Threads**: Filter by `All`, `Open`, `Done`; reply in-thread (replying to a `Done` ticket automatically reopens it).

---

## 9. Admin Console & Enterprise LMS Guide

Open via **Account Menu → Admin** (`/admin`).

Open **Analytics & health** (`/admin?tab=insights`) to compare the past 7 or 30 days. Choose a metric and select a bar for the daily value. **Export CSV** downloads daily totals for all chart metrics. Active accounts are counted once across the selected period and once per recorded study day in the chart. Lesson completions and review answers use UTC dates. AI costs are estimates.

Service checks refresh every minute while the tab is visible. Use **Refresh insights** for an immediate check. The page shows current jobs, successes and failures over the last 24 hours, unresolved weak spots, service availability, uptime, memory, event loop delay and request latency. Check **Debug & Logs** for more information about a degraded service.

### 9.1 Executive Summary Strip & User CSV Export
- **Header Controls**: `Back`, `Refresh` (reloads all live telemetry), and **`Export users CSV`** (`Name, Username, Email, Role, Courses`).
- **4-Stat Executive Strip**: *Users* (admins vs learners), *Courses* (total lessons & avg progress), *Community & Help* (posts, replies, open tickets), and *System status* (`Operational` / `Needs AI key`, Chat status, neural TTS voice count).

### 9.2 Tab 1: AI & System (Providers, Spending, Jobs, Updates)
1. **System Health**: Shows active AI provider, main/fast models, neural TTS voice readiness, and a 1-click **Live Chat & DMs** toggle.
2. **Background AI Jobs**: Monitor up to 8 active/recent generation jobs (`plan`, `lessons`, `content`, `exercises`, `quiz`, `refresh`) and dismiss finished/failed entries.
3. **App Updates**: Auto-checks GitHub releases & commits (ignoring docs-only commits). Includes **Changelog ↗**, **Check for updates**, **Update now** (when `UPDATE_WEBHOOK_URL` is set), and a copyable zero-downtime CLI command (`git pull && ./scripts/update.sh --yes` — automatically backs up MySQL, rehearses migrations, and supports instant rollback).
   - **Update now** opens a window that follows the update live: downloading, backup, build, database check, restart and health check, with the full log under **Show details**. The page reconnects after the restart and refreshes itself when the new version runs. The window can be hidden; the update carries on.
   - If something goes wrong, the window says why under **How to fix it**, with the commands to copy and a **Try again** button.
   - **Setting up Update now**: the installer offers it (or add `--updater`). On an app that is installed already, do it by hand (Linux with systemd; run as the account that installed the app, which must be in the `docker` group):
     1. Put these in the app's `.env` (make the token with `openssl rand -hex 32`), then run `docker compose up -d backend` in the app's folder. Use the address of Docker's bridge (`docker network inspect bridge`), usually `172.17.0.1`:
        ```
        UPDATE_WEBHOOK_URL=http://172.17.0.1:9099/update
        UPDATE_WEBHOOK_TOKEN=<the token>
        ```
     2. Put the same `UPDATE_WEBHOOK_TOKEN=` line in a file of its own, `~/.config/learning-with-ai/updater.env`, readable only by you (`chmod 600`). Don't point the service at the app's `.env`: the values it starts with would win over later changes to that file in every update.
     3. Save this as `~/.config/systemd/user/lwa-updater.service`, with your own paths. `UPDATER_APP_DIR` is the folder the app runs from; leave it out if that is the folder you installed from GitHub:
        ```ini
        [Unit]
        Description=Learning with AI updater
        # Docker's bridge may not be there yet when the computer starts: keep trying.
        StartLimitIntervalSec=0

        [Service]
        EnvironmentFile=%h/.config/learning-with-ai/updater.env
        Environment=UPDATER_BIND=172.17.0.1
        Environment=UPDATER_APP_DIR=/home/you/learning-with-ai
        ExecStart=/usr/bin/python3 /home/you/learning-with-ai/scripts/updater.py
        Restart=on-failure
        RestartSec=5

        [Install]
        WantedBy=default.target
        ```
     4. Start it, also after a restart of the server: `systemctl --user enable --now lwa-updater && sudo loginctl enable-linger $USER`
     5. With `UPDATER_BIND` set to the address of Docker's bridge, other computers can't reach the updater (without it, it listens on every network interface). If a firewall on this computer keeps the app from reaching it, let Docker's containers through, for example: `sudo ufw allow proto tcp from 172.16.0.0/12 to 172.17.0.1 port 9099`
   - **Turning it off**: `systemctl --user disable --now lwa-updater`, then take the two `UPDATE_WEBHOOK_` lines out of `.env` and run `docker compose up -d backend`.
4. **AI Provider Configuration** *(keys encrypted at rest)*:
   - Click **`? Setup guide`** for step-by-step setup links & 1-click presets.
   - **5 Presets**:
     - **Claude (Anthropic)**: Paste `sk-ant-…` key → **Save key** (validated live) or **Remove**.
     - **Gemini (Google AI)**: Pre-fills Gemini OpenAI-compatible endpoint + Quick Model pills.
     - **OpenAI (GPT)**: Pre-fills `api.openai.com/v1` + `GPT-4o` / `GPT-4.1` quick pills.
     - **Ollama (Local · Free)**: Pre-fills `http://host.docker.internal:11434/v1` (no key needed) + VRAM-matched model pills (`qwen2.5:7b`, `qwen2.5:14b`, `gemma3:12b`).
     - **Custom**: Any OpenAI-compatible server (OpenRouter, Groq, vLLM, LM Studio) with *Endpoint URL*, *API key*, *Main model*, and *Fast model*.
5. **AI Spending**: Today's spend vs. daily budget, 30-day total & call counts, 14-day spend bar chart, and per-user spend breakdown *(limits configured in `.env` via `AI_DAILY_LIMIT_PER_USER_USD` and `AI_DAILY_LIMIT_TOTAL_USD`)*.

### 9.3 Tab 2: Users & Invites
- **Who can sign up**: Toggle **Invite only** vs. **Anyone**.
- **Create Invite Link**: Add a note (*Who it is for*), pick expiry (`1`, `7`, or `30 days`), click **Make invite link** (auto-copies `/register?invite=<code>`), and revoke unused invites anytime.
- **Users Table**: Filter by `All`, `Admins`, `Learners`; search by name/username/email. Per-user actions:
  - **Make admin / Remove admin**
  - **Reset password** (generates & copies a 24-hour `/reset-password/<code>` link)
  - **Delete user** (permanently removes user & data; protected against deleting your own admin account)

### 9.4 Tab 3: Team & Classroom Cohorts + AI Quizzes
Open **Admin → Cohorts** (`/admin?tab=cohorts`) or follow **Cohort analytics** from **Analytics & health**. The report appears above the cohort management controls. Choose **Refresh report** after learners submit work.

- **All cohorts** lists each learner once, including unassigned accounts. Admins appear only if enrolled. Pick one cohort to limit the roster and assignment metrics to that group. Expand **Compare cohorts** to compare completion and overdue work, then choose a bar to inspect the group.
- Select **Overdue** for learners with an unfinished assignment past its deadline or **Needs retry** for a quiz or SCORM assessment that has yet to pass after an unsuccessful attempt. A learner can meet both conditions. **All complete** requires at least one assignment and every assignment complete. Counts cover the selected cohort before search and status filters.
- Search by name or email. Select a learner for deadlines, progress, quiz results, the next unfinished module and the most recent recorded lesson completion, quiz attempt or SCORM save. Course progress gives equal weight to modules, with the final 10% of each module earned by passing its quiz. A SCORM package can report a status without a percentage.
- **All learning** covers each account's last 30 calendar days, including activity outside cohorts. Study days use recorded study dates. Lesson and review totals start at midnight UTC on the first reporting day. A dash means no score or review answers were recorded. The roster averages graded courses, counting a shared course once even if multiple cohorts assign it.
- **Export learners** downloads all matching rows across pages. Each assignment has its own row so separate deadlines are preserved. An unassigned learner gets one row. Account totals repeat across a learner's rows. Count those totals once per learner.

The controls below the report manage cohorts.

- **Header Actions**: **`? How it works`** (4-step visual guide), **`+ Create course`**, **`✨ AI Quiz Cohort`**, and **`+ New cohort`**.
- **Creating a Cohort**: Name the cohort, assign any installed course, set an optional **Due date**, select learners (`Select all / Clear all`), and click **Create cohort**.
- **✨ AI Quiz Cohort & Admin Cheat Sheet**:
  1. Select an installed course, choose **Number of questions** (`3–25`, quick pills `5/10/15`), **Difficulty** (*Beginner / Intermediate / Advanced*), and optional focus areas.
  2. Click **✨ Generate Quiz & Cheat Sheet** (strictly grounded in the selected course's lessons).
  3. Inspect the **Admin Cheat Sheet / Answer Key** and click **⬇ Download Cheat Sheet** (`.md`).
  4. Name the cohort, set a due date, select learners, and click **Send Quiz to Cohort**.
- **Per-Cohort Management Card**:
  - **📹 Live Meet** — 1-click starts a private WebRTC Live Meet for all cohort members.
  - **🔔 Nudge** — sends a default or custom reminder DM + real-time SSE toast to all incomplete learners (or click per-row **Nudge**).
  - **+ Add learners** / **Remove** — manage roster membership live.
  - **Edit** — update cohort name or due date (or clear date for self-paced).
  - **📋 Cheat sheet** — re-open & download the saved answer key anytime.
  - **CSV** — export `<cohort>-compliance.csv` with lesson progress, quiz scores, A–F grades, and status.
  - **Roster Filters**: `All`, `Completed`, `In progress`, `Overdue`, `Not started`.

### 9.5 Tab 4: Gradebook & LMS (Enterprise Gradebook, SCORM, xAPI)

#### Sub-Tab A — Enterprise Gradebook
- **4-Stat KPI Strip**: *Enrollments*, *Passed*, *Avg weighted grade %*, *Manual overrides*.
- **Grading Policy & Weights**: Drag the **Quizzes weight** slider (`0–100%`, Lessons weight auto-balances to `100%`) and set **Passing threshold (%)** (`50–100%`) → **Save grading policy**.
- **Gradebook Matrix**: Filter by Course, Status (*Passed*, *In progress*, *Below pass*, *Not started*), or search; **Export Gradebook CSV**; download **📦 SCORM 1.2** when a specific course is selected.
- **Manual Grade Override**: Click **Override** on any row to enter a manual final score (`0–100`), add **Instructor feedback**, **Save override**, or **Reset to auto**.

#### Sub-Tab B — SCORM 1.2 / 2004 Player, Analytics & Export
1. **Uploaded SCORM 1.2 / 2004 Courses**:
   - Click **`+ Upload SCORM .zip`** (up to 25 MB). Auto-parses `imsmanifest.xml`, detects SCORM 1.2 vs 2004, and stores files securely in MySQL (included automatically in backups).
   - Per-package actions: **`📊 Results`**, **`▶ Launch Player`**, and **Delete**.
2. **SCORM Results & Compliance Analytics** *(click **`📊 Results`**)*:
   - **5-Stat KPI Strip**: *Completion Rate*, *Average Score & Pass Rate*, *Completed / Passed*, *In Progress*, *Not Started / Failed*.
   - **Controls**: Status filter pills (`All`, `Completed`, `In Progress`, `Failed`, `Not Started`), learner search, **`🔔 Nudge Incomplete`** (instant DM + SSE push reminder), and **`⬇ Export CSV`** (compliance spreadsheet with time spent, bookmarks, and scores).
   - **Per-Learner Table**: Status, slide bookmark, visual score bar, parsed time spent, last activity, plus:
     - **`CMI (N)`** — expandable raw SCORM CMI key/value inspector.
     - **`Nudge`** — single-learner reminder.
     - **`Reset`** — clears a learner's attempt for compliance retakes/recertification.
3. **Export Installed Courses as SCORM 1.2**: Download any Learning with AI course as a standards-compliant SCORM 1.2 `.zip` package.

#### Sub-Tab C — xAPI 1.0.3 (Tin Can) LRS
- **External LRS Connector**: Toggle **Forward xAPI statements live to external LRS**, enter *LRS Endpoint URL*, *Basic Auth Key*, and *Basic Auth Secret*, click **Test LRS connection**, and **Save xAPI settings**.
- **Built-in Statement Log**: Live audit table of Actor, Verb (`passed`, `failed`, `completed`), Activity, Score, LRS delivery status (`Forwarded ✓` / `Local`), and timestamp + **Refresh** and **⬇ Export xAPI JSON**.

### 9.6 Tab 5: Branding & Features
- **White-Label Branding**: Customize **App name**, upload a **Logo** (crop, zoom, optional dark-background version, phone icon background, live preview of every place it appears), and **Login tagline** → **Save branding** (updates live across all clients).
- **Community Features**: Toggle **Standalone Live Chat session** On/Off.
- **Dev Mode**: Turn **On** to show admins (nobody else) a floating **DEV** button. Drag it anywhere; click it or press `Ctrl+Shift+D` to open it.
  - **Problems**: Failed requests, browser errors and requests over a second, with repeats grouped. The button counts the failures and errors.
  - **Requests**: Search, filter by **Failed** or **Slow**, and tick **Background** to include the app's own regular checks.
  - Click a row for the reason, the server and network time, and what the server logged about it, with a link to **Admin logs**.
  - **Copy report** copies a summary without email addresses. The list lasts until you close the tab; what people type is not recorded.

### 9.7 Tab 6: Content & Help Desk
- **Help Desk Triage**: View all user tickets with reporter metadata, originating page URL, and browser info; change ticket **Status** (`New`, `In progress`, `Done`) and reply directly.
- **Courses Table**: Search all courses across all owners, click any course title to inspect it as an Admin, or delete it permanently.
- **Forum Posts Table**: Search, view, or delete any forum discussion and its replies.

---

## 10. End-to-End Workflows (Visual Playbooks)

### Workflow 1 — Zero-to-Certified Learner Journey
```mermaid
flowchart LR
  A["1. Dashboard /start"] --> B["2. Upload PDF, URL, YouTube or Topic"]
  B --> C["3. Study Lessons (Code Labs, Listen, Notes)"]
  C --> D["4. Module Quiz + Adaptive Remediation"]
  D --> E["5. Spaced Review, Flashcards & 5-Min Sprint"]
  E --> F["6. Certificate + Official Transcript + Public Portfolio"]
```

### Workflow 2 — Corporate Compliance Training (SCORM + xAPI)
```mermaid
flowchart LR
  A["1. Admin Uploads SCORM 1.2/2004 .zip"] --> B["2. Learners Launch from SCORM Courses"]
  B --> C["3. Live CMI Progress + xAPI Emission"]
  C --> D["4. Admin Opens SCORM Results & CMI Inspector"]
  D --> E["5. Nudge Incomplete / Reset Retakes"]
  E --> F["6. Export Compliance CSV & Forward to LRS"]
```

### Workflow 3 — Classroom Cohort + AI Quiz + Live Meet
```mermaid
flowchart LR
  A["1. Create Course (or PDF Remix)"] --> B["2. Admin Creates Cohort + Due Date"]
  B --> C["3. Generate AI Quiz + Download Cheat Sheet"]
  C --> D["4. Launch 1-Click Cohort Live Meet"]
  D --> E["5. Nudge Overdue Learners + Override Grades"]
  E --> F["6. Export Cohort & Gradebook CSV"]
```

### Workflow 4 — Zero-Cost Local AI & Self-Hosted Maintenance
```mermaid
flowchart LR
  A["1. Run Ollama Locally (qwen2.5:7b)"] --> B["2. Select Ollama Preset in Admin -> AI"]
  B --> C["3. Enable Offline Kokoro TTS Voices"]
  C --> D["4. Check In-App GitHub Updater"]
  D --> E["5. Run ./scripts/update.sh --yes (Auto Backup + Migration Rehearsal)"]
```

---

## 11. Keyboard Shortcuts & Troubleshooting Reference

### Keyboard Shortcuts

| Context | Shortcut | Action |
|---|---|---|
| **Global** | `Ctrl+K` / `⌘K` | Open Global Search |
| **Modals / Drawers** | `Esc` | Close active modal, drawer, lightbox, or clear Course Book search |
| **Module Quiz** | `A`–`D` or `1`–`4` | Select answer option |
| **Module Quiz** | `F` | Flag / unflag question for review |
| **Module Quiz** | `←` / `→` | Previous / next question |
| **Review** | `1`–`4` | Answer a question |
| **Review** | `Enter` | Go on to the next one |
| **Review** | `G` | Right, but I guessed: back tomorrow |
| **Review** | `Space`, then `1` / `2` | Turn a flashcard, then *Not yet* / *I knew it* |
| **Code Runner (Edit mode)** | `Ctrl+Enter` / `⌘Enter` | Run code block |
| **Notes Editor** | `Ctrl+S` / `⌘S` | Save note immediately |
| **Podcasts** | `Space`, `←`/`→`, `T` | Play/Pause, Skip turn, Switch hosts / transcript |

### Quick Troubleshooting

| Symptom | Fix |
|---|---|
| **Camera / Mic blocked in Live Meet on LAN** | WebRTC requires HTTPS on non-`localhost` addresses. Access via your HTTPS reverse proxy or LAN TLS port (e.g., `:8443`). |
| **WebRTC Live Meet fails across strict corporate firewalls** | Enable the optional Coturn TURN profile in `compose.yaml` (`--profile turn`) and configure `TURN_URLS` in `.env`. |
| **AI says "Not configured yet"** | Open **Admin → AI & System → AI Provider** and save a Claude, OpenAI, Gemini, or local Ollama configuration. |
| **SCORM course shows old cached version** | Refresh the page (`Ctrl+R`); HTML files are served with `no-store` and a fresh launch cache-buster. |
| **Learner can't see "Live Meet" in Sidebar** | Live Meet is session-gated by design: it appears automatically for learners when an Admin starts/schedules a Meet or turns on Standalone Live Chat. Private Admin↔Learner DMs remain available anytime via **Top Bar → Messages**. |
| **Need to roll back an update** | Run `./scripts/rollback.sh` on the server to restore the `:previous` Docker images and pre-update database backup. |
