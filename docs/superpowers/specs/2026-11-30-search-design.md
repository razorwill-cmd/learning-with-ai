# Search — short design

Approved 2026-11-30. The owner picked the scope "Titles, lesson text, notes" after the design below was
laid out.

## Why
With several courses, the only way to find "the lesson that explained ownership" or "my note about stripes" is
to remember where it was and click through. The Studio mockup has a "Search lessons" field in the top bar.

## Goals
- One search box, opened from the top bar or with Ctrl+K (⌘K on a Mac), that searches:
  - every course the person can open
  - every lesson's title, description and text
  - their notes
- Results appear as you type, and picking one opens it.

Non-goals:
- forum posts and live chat
- searching other people's content
- any server change

Anti-goal: search opening a lesson that is still locked on the course page.

## Approaches
- **Search what the app already has in the browser (chosen).** The plans, with every lesson's text, and the
  notes are already loaded, so results are instant and nothing new is stored or sent.
- A server search endpoint. Rejected: it would duplicate data the page already holds, add a backend and
  database change, and still need the same results screen.

## Design
**Opening**
- A **Search** button in the top bar: an icon plus "Search" and the shortcut hint on wide screens, the icon
  alone on phones. Ctrl+K or ⌘K opens and closes it anywhere in the signed-in app.
- A dialog like the Appearance pop-up: centered, a sheet on phones, the page behind blurred and unreachable.
  Escape or a click outside closes it, and focus goes back to where it was.

**Matching**
- The query is split into words, ignoring case. A result matches when every word appears somewhere in its
  text. At least 2 characters are needed.
- A title match ranks above a text-only match. Otherwise course order is kept: courses in sidebar order, then
  module and lesson order, then notes newest first.
- **What each kind of result searches:**
  - **Courses:** the title and topic.
  - **Lessons:** the title, description, section headers, explanation text (without Markdown symbols), code,
    and exercise questions and options.
  - **Notes:** the title and text.
- At most 5 courses, 8 lessons and 5 notes. When there are more, a line says "N more lessons, add a word to
  narrow it down".

**Results**
- Grouped under **Courses**, **Lessons** and **Notes**, with the matched words highlighted.
- Each lesson shows "Course · Module N". When its text matched but its title didn't, it also shows a short
  snippet around the first match.
- Notes show a snippet of their text.
- **Locked lessons** appear muted with their reason, using the course page's wording ("Opens after the lesson
  before", "Opens when you pass Module N's quiz"), and can't be chosen.
- **Keyboard:** Up and Down move through the results that can be chosen, Enter opens one, and the first one is
  highlighted as you type.

**What a result opens**
- A course opens its course page.
- A lesson opens the lesson, as from the course page.
- A note opens Notes, scrolled to that note, which is briefly outlined.

**Messages**
- Empty box: "Search your courses, lessons and notes."
- No matches: "No matches for “…”."

## Left to the builder
How the result rows look, within the Studio rules: no new accent-filled buttons, and highlights use an accent
tint that keeps text contrast.
