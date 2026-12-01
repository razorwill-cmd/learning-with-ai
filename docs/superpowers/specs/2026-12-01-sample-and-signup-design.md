# Sample course and sign-up switch — short design

Approved 2026-12-01:
- the sample course, as laid out in the conversation ("do that")
- an Admin page switch between invite-only and open sign-up ("add in admin setting where i can switch from invite
  to anyone can register")

## Why
New accounts start empty, so the first minute shows nothing until someone spends an AI call. Separately, changing
who may sign up currently means editing `.env` and restarting the server.

## Goals
- Every new account gets a ready-made course, **Learn How to Learn**, that also shows off the app:
  - lessons
  - the code runner
  - quizzes and review
  - the tutor
  - streaks
  - the certificate
- Existing accounts can add it from Help.
- The Admin page switches sign-up between **Invite only** and **Anyone**, with no restart.

Non-goals:
- AI-written sample content
- several sample courses
- per-invite settings

Anti-goals:
- the sample course costing AI credit
- the switch opening a site by accident

## Approaches
- **Sample course: written once, in the code (`backend/services/sampleCourse.ts`) (chosen).** It's copied into
  the account at sign-up through the existing backup-import path (`insertPlan`). No AI, no schema change.
  Rejected: an AI-generated course per user (it costs credit and waits), and a JSON file read at runtime (path
  handling after compiling, for no gain).
- **Sign-up mode: stored in `app_settings` as plain `signup_mode` (chosen).** `SIGNUP` in `.env` stays the
  starting value until an admin picks one. Rejected: writing `.env` from the app (needs a restart, and the server
  can't safely edit its own config).

## Design
**Sample course**
- **Content:** two modules of three lessons each, each module with a 10-question quiz.
  - Module 1, How memory works:
    1. Why we forget
    2. Test yourself, don't reread
    3. Spacing beats cramming
  - Module 2, Learning smarter:
    1. Explain it like you're teaching
    2. See your own forgetting curve (Python that runs in the lesson)
    3. Make it a habit
  - Lessons point to the feature that puts each idea into practice: the quiz, Review, the tutor, the code runner,
    streaks and reminders, and the certificate.
  - Sources are real Wikipedia articles.
- **Marker:** its topic is the fixed text `Learn how to learn (sample course)`. The dashboard's course card shows
  a small "Sample" label for it. It can be deleted like any course.
- **Who gets it:**
  - Added to every new account right after sign-up. A failure to add it never fails the sign-up.
  - `SAMPLE_COURSE=off` in `.env` turns this off. The test copy uses that, except in its first phase, which checks
    it.
  - Existing accounts: Help → **Sample course** opens `/sample`, a page that describes the course and has **Add it
    to my courses**. If the account already has it, the page says so and offers **Open it**.
- **API:** `POST /api/users/:userId/sample` (self only) returns 201 with the course, or 409 if the account already
  has it.

**Sign-up switch**
- `signupMode()` returns the stored value if set, otherwise `SIGNUP` from `.env`. It's cached in memory and
  updated when changed.
- `PUT /api/admin/signup {mode: 'invite' | 'open'}` is admin-only. Any other mode gets 400.
  `GET /api/admin/invites` keeps returning `inviteOnly`.
- **Admin page, Invites panel:** a **Who can sign up** choice, *Invite only* or *Anyone*.
  - Switching to *Anyone* asks first: "Anyone who finds this site can make an account and use your Claude key, up
    to the daily limits."
  - Switching back needs no confirmation.
  - Invite links keep working in both modes.
- The setup code (new sites) is unchanged.
- **Docs:** the README and `.env.example` say `SIGNUP` is the starting value and the Admin page can change it.
  `SAMPLE_COURSE` is documented.

## Left to the builder
The lesson wording and quiz questions (accurate, plain, about 500–900 words per lesson), and the look of the
`/sample` page and the switch, within the Studio rules.
