# Clean, easy-to-use redesign — design

Date: 2026-11-30 · Status: approved by the user ("start with this"); calls marked *(builder's call)* are open to correction

## Why

The app is about to go public. People who have never seen it should be able to find
their way around without hovering over icons or guessing what is safe to press: easy
to use, not a hidden minefield. The look should be clean and polished. The current
design is consistent (one set of color tokens, one font, one accent, light and dark
themes), so the problem isn't the look itself. Too many things on each screen
compete for attention.

## Approaches

1. **Restyle in place on the existing tokens and component classes.** *(Builder's
   call, chosen.)* `styles.css` already defines the colors and shared classes (`.card`,
   `.btn-*`, `.field`, `.pill`), and Tailwind maps them to `brand-*`. Changing those
   carries through every page, and layout changes stay inside the components that own
   each screen.
2. Adopt a component library (shadcn/ui, Radix). Rejected: a new dependency and a large
   rewrite of working screens and tests, for consistency the token system already gives.
3. Rewrite the page layouts from scratch. Rejected: puts working features and the browser
   tests at risk for no gain over approach 1.

## Goals

1. **One main action per screen, and only it is lime.** Ask the tutor becomes a quiet
   button. Count badges turn neutral (inverted text color), not lime *(builder's call)*.
2. **Labeled sidebar.** Icon plus text, collapsible to today's icon strip; the choice is
   remembered in the browser *(builder's call)*, expanded by default. Two groups:
   - *Learn*: Home, Current plan, Review, Notes
   - *Community*: Forum, Live chat

   Share a plan, Request a feature and Help (forum posts today) move into one **Help**
   menu at the bottom of the sidebar. The mobile drawer keeps its labeled rows and gets
   the same groups.
3. **Top bar shows where you are** (page name, plus the course name on course pages)
   instead of today's date. The lesson-picker dropdown on narrow screens stays.
4. **Dashboard answers "what do I do now?"**
   ```
   ┌──────────────────────────────────────────┬──────────────────┐
   │ Pick up where you left off                │ Review           │
   │ Rust · Module 1 · Lesson 5 of 8           │ 20 cards · 7 min │
   │ Installing Rust with rustup               │ [Start review]   │
   │ ▓▓░░░░░░░░ 4%           [Continue →]      │                  │
   └──────────────────────────────────────────┴──────────────────┘
    Your plans   [Rust 4%]  [AI Models 17%]  [Quickshell 7%]  + New
    Discover     Topic of the day · Further reading
   ```
   - The hero's button follows the plan's state, as today: Start first lesson, Continue,
     Write the lessons, or Go to the quiz.
   - With no review questions yet, the hero takes the full width.
   - The streak becomes a small tag. At zero it reads "Start a streak today", so it
     never shows a big 0, and the week dots and reminders switch stay reachable from it
     *(builder's call: the always-shown variant)*.
   - The stat pills (lessons finished, modules passed, quiz average) become one quiet
     line under "Your plans" *(builder's call)*.
   - "What do you want to learn?" stays as a field with a quiet (not lime) Build plan
     button *(builder's call)*.
   - Best quiz scores and Plan of the week join the Discover row.
   - The route map moves to the plan page.
   - The empty-account welcome screen keeps its content and gets the new styling.
5. **Lesson page becomes a reading view.**
   - The article is about 70 characters wide, beside a slim sticky table of contents
     that highlights the current section (today's highlighting logic stays).
   - The lesson list opens from the side on demand, at every width, from a "Lessons ·
     5 of 8" button by the lesson title *(builder's call)*.
   - A bar pinned to the bottom reads "Lesson 5 of 8 · Next: Setting up a code
     editor" and holds Finish and continue. It shows the "preparing…" wait text the button
     shows today. On a finished lesson it offers Next lesson as a quiet link.
   - Key concepts sit under the lesson title as tags. PDF and Markdown move into one
     small Export menu by the title *(builder's call)*.
   - "Explain it differently" becomes one small menu per section instead of a row of
     three buttons. A section's source numbers stay as small links.
6. **Plan page.**
   - A thin progress bar and the stats replace the big, mostly empty circle.
   - Only the course title shows at the top. The original request (`plan.topic`) is not
     shown.
   - The two owner settings (check against the web, write one step ahead) move behind a
     **Plan settings** button.
   - The route map arrives here as a **Map** tab next to the **Outline** tab. Outline
     is the default, and the choice is remembered *(builder's call)*.
7. **Visual cleanup** in `styles.css` and `tailwind.config.js`:
   - Remove the shine gradients on cards and the sidebar, the body glow, and the
     grid pattern behind public pages.
   - Two background shades: page and card. Inputs use the page shade, and the third
     shade is only for hover and pressed states. Token names stay so code keeps
     compiling.
   - Boxes get either a border or a shadow, not both.
   - Corners: about 12px on boxes, 8px on inputs and buttons. Fully rounded shapes only
     for small tags, badges and avatars.
   - Body text 15–16px. Nothing below 12px (today `text-[10px]` and `text-[11px]` are
     used).

## Keep

The lime and near-black identity, Geist and JetBrains Mono, dark as the default, the
paper-style course book, certificates and transcripts (and their print styles), and
the landing page's layout. The landing page still gets the token cleanup.

## Non-goals (this round)

- New features, backend or API changes, data changes.
- The rest of the "hidden minefield" list, kept for the next round:
  - wait times for AI work that aren't explained
  - cost wording shown to invited learners who don't pay
  - unexplained lock icons
  - risky Settings buttons behind plain browser pop-ups
  - the self-hoster's first-run setup
- A guided tour or onboarding flow.
- Changes to the course book, certificate or transcript documents.

## Anti-goals (failure even if it works)

- Anything that is reachable today becomes harder to find or takes more clicks.
- A screen overflows sideways, or breaks on phone width, in either theme.
- Light theme looks broken or low-contrast after the token changes.
- Keyboard focus, screen-reader labels (`aria-label`, `aria-current`) or reduced-motion
  support get worse.
- The browser tests or the e2e click-through fail, unless updated for a move this
  design asks for. Example: the map-overlap test moves from the dashboard to the plan
  page's Map tab.

## Constraints

- React + Tailwind 3. Colors come from CSS variables in `styles.css`, and both themes plus
  `.paper` must keep working.
- Work happens on branch `redesign` in worktree `~/learning-with-ai-redesign`, started
  from `feature/transcript` at 245d4aa. That branch is still unmerged and other
  sessions work on it, so rebase before merging.
- No Node on the host. Type checks, lint and builds run in the `node:22` Docker image.
- Browser checks: `tests/browser` (Playwright, three screen sizes) and `tests/e2e`. Both
  start a Docker copy named `lwa-test` on port 8091. Other sessions use the same name, so
  run under a different project name and port.
- The running copy in `~/learning-with-ai` (localhost:8095) is not touched.

## Order of work

1. Tokens and shared classes (goal 7), then goal 1's color discipline.
2. Sidebar and top bar (goals 2–3).
3. Dashboard (goal 4).
4. Lesson page (goal 5).
5. Plan page and map move (goal 6).
6. Sweep every page in both themes at phone, tablet and desktop widths. Update tests.

## Left to the builder

Exact spacing and pixel values within the stated ranges, icon choices, animation, and
how the Help, Export and Explain menus open (popover or sheet). All follow existing
patterns and stay keyboard reachable.
