# Learner Inbox — design

Status: draft for approval (2026-12-07). Approach B, chosen by the owner.

## Why

The README's comparison table gives Canvas LMS a ✅ for "Inbox + discussions" and this app only a direct-message
drawer. The owner wants a real learner Inbox: one page where conversations with teachers live, organised so nothing
gets lost, plus messages the app itself sends when something worth keeping happens.

Two gaps make this more than parity:

- When an admin sets a grade override or writes feedback in the Gradebook (`gradebook_overrides`), the learner is
  never told, and no learner-facing screen shows it at all.
- Notifications in the bell are computed on each request (`backend/services/notifications.ts`): nothing is stored,
  so there is no history, read state or archive. Things vanish once they stop being true.

## Today

- `direct_messages` (senderId, recipientId, content, createdAt, readAt): one-to-one lines, no subject or course.
- Only admins can start a DM; a learner may reply to an admin who wrote first; learners can never message each other
  (`backend/routes/community.ts`, `/api/chat/dm/:peerId`, `/api/chat/members`).
- Cohort nudges (`nudgeCohortMembers` in `cohorts.ts`) are sent as DMs prefixed `[[cohort:<planId>]]`.
- Course invitations live in `invitations` (`mysqlService.ts`), shown in the bell while pending.
- Live updates go through `pushUserEvent(userIds, kind, payload)` (`userEvents.ts`).
- The top bar has a **Messages** button with an unread badge that opens `DirectMessageDrawer`.
- Migrations are numbered objects in `backend/services/migrations.ts` (latest `038-scorm-cohorts`);
  `scripts/update.sh` rehearses them on a copy before switching.

## Goals

1. An **Inbox** page (`/inbox`, sidebar entry under Learn with an unread count) with views **Inbox, Unread, Starred,
   Sent, Archived**, a **course filter**, and search over subject and text.
2. **Conversations** have a subject, an optional course, and replies. Each person can star, archive, and mark
   read/unread their own copy.
3. **Admins compose** to one learner, a cohort, or everyone in a course. Group sends create **one private
   conversation per recipient** (Canvas "send individual messages"): learners never see who else got it, and
   replies come back to the sender privately.
4. **Learners can start a conversation with an admin** (pick the admin, optional course, subject, text).
   Guardrails: admins only, never another learner; a site setting **"Learners can start conversations"** (Admin
   settings, default on); at most **10 new conversations per learner per day** (replies are not limited).
5. **Notices from the app** — read-only items (no reply box) the learner can open, star, archive:
   - **Grade or feedback updated** — written when an admin saves a gradebook override with a score or feedback for
     that learner: course title, the score (and letter, `scoreToLetter`), the feedback text. Saving an unchanged
     override does not post again.
   - **Course invitation** — when an invitation is created; links to where it is accepted; stays after acceptance.
   - **Cohort** — when a learner is added to a cohort, and every cohort nudge (replacing the `[[cohort:…]]` DM).
   Each notice has a link button to the relevant screen.
6. Existing direct messages are **migrated**: each admin↔learner pair becomes one conversation, subject
   "Messages with <name>", keeping every message, its time, and read state. Cohort-tagged DMs become cohort notices.
7. The **Messages** button and drawer become a quick view of Inbox conversations, with **Open inbox**; the bell's
   "unread messages" item counts unread Inbox items and opens the Inbox. Live updates arrive without a refresh.

## Non-goals

- Learner-to-learner messaging.
- Attachments, rich text, editing sent messages, email delivery, drafts.
- Moving the bell's "do this now" reminders (reviews due, weak spots, planner) into the Inbox.
- An inbox copy of AI project feedback (it already appears on the project page while the learner waits).

## Anti-goals (failure even if it works)

- A group send that reveals one learner to another (names, emails, or a shared reply thread).
- An Inbox that fills with transient reminders, so real messages get buried.
- Losing or duplicating any existing direct message in the migration.
- Learners able to read any thread they are not a participant in, or to message another learner by guessing an id.
- The public demo (`DEMO_MODE`) letting anonymous visitors message the site's admin: in demo mode learners cannot
  start conversations regardless of the setting.

## Approaches considered

- **A. Canvas-style conversations only** — matches the README row, but feedback and announcements still never reach
  the learner.
- **B. A plus app notices (chosen)** — parity plus closing the grade-feedback gap; moderate extra work (three hooks).
- **C. One merged inbox replacing bell and drawer** — biggest change, mixes transient reminders with messages to keep.

## Data (builder may refine names/indexes)

Migration `039-inbox`:

- `inbox_threads` — id, kind (`conversation` | `notice`), noticeType (`grade` | `invitation` | `cohort`, null for
  conversations), subject, planId (nullable), link (nullable, for notices), createdBy (nullable: null = the app),
  createdAt, lastMessageAt.
- `inbox_participants` — threadId, userId, lastReadAt, starred, archived; primary key (threadId, userId).
- `inbox_messages` — id, threadId, senderId (null = the app), body, createdAt.

Unread = a participant's `lastReadAt` is before the thread's latest message not sent by them. Sending or replying
un-archives the thread for the other participant.

`direct_messages` is left in place after copying (read-only, for rollback) and no longer written.

## Permissions

- Read a thread: participants only. Reply: participants of a `conversation` only.
- Admin compose: any learner, cohort, or course. "Everyone in a course" = the course owner's collaborators plus
  members of cohorts on that course, excluding the sender.
- Learner compose: recipients must be admins; blocked by the setting, demo mode, or the daily limit (clear message).
- Limits: subject ≤ 150 chars, body ≤ 4,000 chars (same as today's DMs).

## Screens

- **Inbox page:** list column (view tabs, course filter, search, each row with sender, subject, course chip,
  snippet, time, unread dot, star) and a reading pane (messages in order, reply box for conversations, a link button
  for notices, Star / Archive / Mark unread). On phones the list and the thread are separate screens.
- **Compose** dialog: To (admins see a picker with Learner / Cohort / Course; learners see a list of admins),
  Course (optional), Subject, Message.
- Uses the app's existing card, sheen, button and field styles; works in light, dark and mixed.

## Checks

- API tests in `tests/security.py`: a learner cannot read another's thread, cannot message a learner, is refused
  when the setting is off, in demo mode, and after 10 new conversations in a day; a group send gives each recipient
  a private copy and a reply reaches only the sender.
- Unit tests (node:test, like `memoryStrength.test.ts`) for the unread rule and recipient expansion.
- The migration is rehearsed by `scripts/update.sh`; row counts of messages before and after must match.
- Click-through steps for compose → reply → star → archive, and a grade notice appearing after an override.

## Decisions from the builder check (designer's calls, owner to confirm)

1. **Several admins.** A learner picks one admin; the thread's participants are that learner and that admin only
   (other admins don't see it). The picker shows display names and avatars, never emails. An admin who later loses
   admin rights keeps the threads they are in and can still read and reply there; only *new* learner conversations
   are limited to current admins.
2. **Migrating cohort-tagged DMs.** Each `[[cohort:<planId>]]` DM becomes a cohort notice for its recipient with the
   **admin kept as sender**, subject "Cohort reminder: <course title>" (or "Cohort reminder" if the course is gone),
   link to that course (none if gone), the tag stripped from the text, and its read state kept. They are **not**
   also copied into the "Messages with <name>" pair threads. Validation: pair-thread messages + cohort-notice
   messages = rows in `direct_messages`.
3. **"Everyone in a course"** = the course owner, its collaborators, and members of every cohort on that course
   (completed ones included: a message isn't a nudge), de-duplicated, minus the sender. Admins are included only if
   they are one of those. Composing **to a cohort** works for any cohort, with or without a course.
4. **Grade notices.** One notice thread per (learner, course); each change appends a new message and makes the
   thread unread and un-archived again. "Unchanged" = same score and same feedback text → nothing posted. Clearing an
   override posts nothing. Feedback with no score shows no score or letter.
5. **Invitation notices.** Posted only when the invitee already has an account at creation (the existing invitee
   lookup in `createInvitation`); link `/invitations`. The bell's pending-invitation item stays. The notice stays
   whatever happens to the invitation.
6. **Daily limit** = rolling 24 hours, counted from conversations the learner created (threads can't be deleted).
7. **Archive and Sent.** Any new message — reply or notice update — un-archives the thread for everyone it is new
   to. **Sent** = conversations in which I have sent at least one message.
8. **Deletion.** Deleting a user removes their participant rows and their own threads' copies (cascade); messages
   they sent in other people's threads stay, shown as "Deleted user". Deleting a course sets `planId` to null and
   hides the course chip and link. Deleting a cohort changes nothing already delivered.
9. **Messages drawer** lists conversations only (not notices), keeps a quick reply box, and has **Open inbox**.
10. **Live updates** use a new `inbox` event kind (the frontend ships in the same update, so no compatibility shim).

## Left to the builder

Exact table/column names and indexes, API route shapes, component structure, how search is implemented (simple
`LIKE` is fine at this scale), sort order within views (newest activity first), and the sidebar/route wiring.
