# The batch of asks: scroll, invites and privacy, help desk, landing page, Topic of the day

Asked 2026-12-01:
- "after I create knowledge check have it go back to knowledge check instead of scroll to the top and after the lesson is written in the background it shoots me to the top again fix that"
- "i like the in app invite like it is now just a better way to search for users", then "have a private account selector in user settings to keep out of search", then "give options like facebook search by name allow or deny email allow or deny stuff like that"
- "tell about the best features of the app on the front landing page before login like highlight and code in browser … and create a helpdesk section to report problems and bugs"
- "have topic of the day better"
- then "fix everything i asked from scroll to landing page edits to invites"

The open choices are settled by my recommendations, as offered and not overruled: the help desk is a conversation, and Topic of the day is picked for you with a 2-minute taste.

## J1. The lesson page stays where you are
- Opening another lesson starts at its top (`[lesson.id]`, not `[lesson]`). A course reload never moves the page: the next lesson written in the background, or a knowledge check written.
- A knowledge check is written in place: no full-screen wait (the `exercises` job never takes over the screen). The button becomes "Writing…", an error shows with "Try again", and the finished check is brought into view.

## J2. Inviting by searching for people, and privacy settings
- "Invite someone" (Studio look) has one box: type part of a **name**, or a **full email**. Results show avatar, name and a partly hidden email (if that person allows it). Each result says "Invite", "Invited" (pending) or "In this course". Picking one sends the same in-app invite as today.
- Excluded from results: yourself, and anyone whose settings don't allow it. The inviter always gets the same neutral wording, so nobody's settings are revealed: "If they have an account and accept invites, they'll see it in their Invitations."
- A pending invite to the same person for the same course isn't made twice.
- **Settings → Privacy** (stored on the account, `users.privacy` JSON, migration 018):

  | setting | choices (default first) |
  |---|---|
  | Who can find you by name | Everyone on this site · No one |
  | Who can find you by your email (typed in full) | Anyone · No one |
  | Who can invite you to a course | Anyone · No one |
  | Show part of your email in search results | Show · Hide |

- Rules: search needs 2+ characters and returns at most 8 people. Names match anywhere in the name; emails only as a whole, case-insensitive. Invites by user id or email follow the same rules on the server.

## J3. Help desk (a conversation)
- **Help → Help desk** (`/help-desk`): your reports and a **Report a problem** form. The form has the kind (Something's broken · Something's confusing · An idea), "What happened?" (required), and the page you came from, attached automatically along with the browser.
- Each report is a conversation (`/help-desk/:id`): your messages and the admin's replies, and its status: New, In progress or Done. You can add a message.
- **Admin page → Help desk**: every report, newest first, with who sent it and its status. Open one to reply and set its status.
- Badges: "Help desk" in the Help menu shows replies you haven't read, and the Admin page's Help desk shows new reports.
- Tables: `help_tickets` and `help_messages` (migration 019). A report is deleted with its account.

## J4. The landing page shows what the app does
- The page visitors see before signing in keeps its hero and adds a showcase. Each section has a screenshot and two sentences:
  - code that runs in the browser
  - highlights and notes
  - Teach it back
  - Listen
  - Weak spots and spaced review
  - the course map and quizzes
  - phones
- The screenshots are the README's (Dark with Teal), served from `frontend/public/landing/`.
- It ends with a sign-up button. One accent action per screen still holds, and it works at 390 px.

## J5. Topic of the day, picked for you
- One topic per person per day, chosen with their courses in mind (something related or a step beyond; a broad topic for someone with none). It comes with a short explainer of about 100 words and one quick question with 4 options, answered right on the dashboard with its explanation.
- "Build this plan" stays. It is cached per person per day (one fast-model call, as the shared topic was), and falls back to the shared topic if that call fails.
- Route: `GET /api/topic-of-the-day`, returning `{ topic, explainer, teaser: { question, options, correctOptionIndex, explanation } }`.

## Order and checks
One failing click-through run for J2–J5 (J1's checks already failed on the old code). Then build J2 to J5, one green run, a fresh review, fixes test-first, then merge, push and update the running app (migrations 018 and 019 are rehearsed).

## Rulings
- The help desk is for signed-in people. Someone who can't sign in asks the person who runs the site, as before. Cost if wrong: a sign-in problem can't be reported through the app.
- Topic of the day calls Claude once per person per day when the dashboard opens, without a click, as the shared topic did (one call a day for everyone). Cost if wrong: a few cents a day across a site's users.
- The old email-only invite pop-up and its helpers are gone; the new dialog is the one way to invite. Cost if wrong: none (nothing else used them).
- People search lists names that start with what you typed first, then names with a later word that does, then the rest. Cost if wrong: only the order.
- "Invited" shows only for people who can be found by email; for others the row keeps saying "Invite" (a second invite is skipped quietly). Otherwise inviting a typed email and then searching by name would show whose email it was. Cost if wrong: an owner may press Invite twice for such a person, harmlessly.
- Today's topic, once made, is shown again even after you reach your daily AI limit (it costs nothing). Someone over the limit with no topic made yet today sees "Today’s topic isn’t available right now". Cost if wrong: that person waits until tomorrow.
- Your answer to the topic's question is remembered in this browser for the day. Cost if wrong: another device asks again.
- Starting a job for the page you're on (a knowledge check) replaces the history entry instead of adding one, so Back still leaves the lesson.
