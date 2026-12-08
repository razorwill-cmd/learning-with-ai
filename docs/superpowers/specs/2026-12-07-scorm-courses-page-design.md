# SCORM Courses page — design (small change)

Approved 2026-12-07 ("the page Scorm Courses", then "Approve design").

## Intent

SCORM courses and AI-built courses do different jobs. A SCORM course is training someone hands you: an admin
uploads it, its content is fixed, it is passed or failed, and a class may give it a due date (the live app's four
are workplace safety courses). An AI course is something you chose to learn and shape. Today SCORM courses are a
section of the dashboard, below "Your plans" (under 9 course cards on the owner's account), and nowhere else for
learners. They get a page of their own.

## Goals, non-goals

- Goal: one place to find, start and track SCORM courses, with what needs doing first.
- Goal: assigned training that is due soon is still noticed from the dashboard.
- Non-goal: who sees which course (every learner still sees every package; a due date only comes from a class).
- Non-goal: the admin side (uploading and results stay in Admin → Gradebook; classes still pick from one list).

## Approaches

- **A. A page of its own, a sidebar link, and a small due-soon line on the dashboard.** Picked: the user asked for
  "the page Scorm Courses" and approved the due-soon line.
- B. Keep the dashboard section and only move it above "Your plans". Rejected: still mixed in with AI courses.
- C. The page, and nothing about SCORM on the dashboard. Offered as the alternative; not picked (assigned training
  could go unnoticed).

## The design

- **Page** at `/scorm-courses`, browser title "SCORM Courses". Heading "SCORM Courses" with the count, and the line
  "Interactive SCORM 1.2 & 2004 modules assigned by your admin". The same cards as the dashboard has today (title,
  SCORM version, status, score, class and due date, Launch / Resume / Review), opened in the same player.
- **Order**, what needs doing first: overdue, then due soonest, then the rest not yet passed or completed, then the
  passed or completed ones. Within each, the order the server gives (newest first).
- **Empty**: "No SCORM courses yet." For admins, a link to Admin, where they are uploaded.
- **Sidebar**: "SCORM Courses" in the top group, right after "Current plan", in both the desktop and phone menus.
  Shown only when the site has at least one SCORM course. Its number: courses a class assigned you that you have
  not passed or completed.
- **Dashboard**: the full SCORM list goes, in both the first-run layout and the everyday one. In its place, only
  when an assigned course not yet done is overdue or due within 7 days, one line linking to the page, saying how
  many are due soon (and how many of those are overdue).
- **One fetch, kept fresh**: the page, sidebar and dashboard share one list of SCORM courses, loaded when signed
  in and reloaded when features change or the player closes.
- **Manual**: docs/MANUAL.md says where SCORM courses now are.

## Left to the builder

The sidebar icon, the exact words of the due-soon line, and how the shared list is held (a hook or a context).
