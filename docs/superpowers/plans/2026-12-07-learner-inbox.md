# Learner Inbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Canvas-style Inbox: subject conversations (admin↔learner, group sends as private copies), read-only
notices from the app (grade/feedback, invitations, cohorts), with existing direct messages migrated in.

**Architecture:** Three new tables (threads, participants, messages) behind one service `backend/services/inbox.ts`
whose pure rules live in `inboxRules.ts` (unit-tested with node:test). The old `/api/chat/dm/*` endpoints keep
working as an adapter onto "pair" conversations, so Live Chat's DM rooms need no rewrite. A new `/inbox` page, the
Messages drawer and the bell read from the Inbox API; live updates use a new `inbox` user event.

**Tech Stack:** Express 4 + mysql2 (TypeScript, commonjs), React + react-router + Tailwind, node:test via ts-node,
Python API checks.

**Spec:** `docs/superpowers/specs/2026-12-07-learner-inbox-design.md`

## Global Constraints

- Subject ≤ 150 chars, body ≤ 4,000 chars; trim; empty body → 400.
- Learner-started conversations: recipients must be current admins; refused when setting `learner_conversations`
  is `off`, when `isDemoMode()`, or after **10** new conversations in a rolling **24 h** (429, clear message).
- Group sends create **one thread per recipient**; nothing a learner can fetch names another recipient.
- Participants only may read a thread; only `conversation` threads accept replies; notices are read-only.
- Notice types: `grade`, `invitation`, `cohort`. Notice sender is `NULL` (the app) except migrated/nudge cohort
  notices, which keep the admin as sender.
- Live event kind: `inbox` via `pushUserEvent`.
- Commit as razorwill-cmd <razorwill@icloud.com>; every commit message ends with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never print `.env` values.
- Machine is small: run one test stack at a time. Unit tests:
  `docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/<file>.test.ts`
- Typecheck: `docker run --rm -v "$PWD:/w" -w /w node:22-bookworm-slim sh -c 'cd backend && node_modules/.bin/tsc --noEmit -p . && cd ../frontend && node_modules/.bin/tsc --noEmit -p .'`
- API test copy (start once; after backend edits re-run the `up` line):
  ```bash
  export COMPOSE_PROFILES= DB_PASSWORD=inbox-db-pass-1234 JWT_SECRET=inbox-jwt-secret-0123456789abcdef LWA_TEST_PORT=8098 TMPDIR=/home/william/.cache/learning-with-ai-tests
  dc() { docker compose -p lwa-inbox -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
  dc up -d --build
  python3 -I tests/e2e/inbox.py docker compose -p lwa-inbox -f compose.yaml -f tests/e2e/compose.test.yaml
  ```
  Tear down with `dc down -v` when the plan is finished.

## Review Focus

1. A learner hitting `GET /api/inbox/threads/:id` with another learner's thread id must get 404 (not 403, no leak) — pinned in Task 2.
2. A learner replying to a **notice** thread must get 400 — pinned in Task 2.
3. A course-wide send where the sender is also a cohort member must not send to themself — pinned in Task 1 (`expandCourseRecipients`).
4. Saving the same gradebook override twice must not post a second notice message — pinned in Task 3.
5. The DM migration on a database with zero DMs, and with a DM whose cohort course was deleted, must succeed — pinned in Task 1 (`planDmMigration`).

---

### Task 1: Tables, rules and the DM migration

**Files:**
- Create: `backend/services/inboxRules.ts`, `backend/services/inboxRules.test.ts`
- Modify: `backend/services/migrations.ts` (append `039-inbox` after `038-scorm-cohorts`)

**Interfaces:**
- Produces (`inboxRules.ts`, pure, no DB imports):
  - `type ThreadKind = 'conversation' | 'notice'`; `type NoticeType = 'grade' | 'invitation' | 'cohort'`
  - `isUnread(lastReadAt: number | null, lastOtherMessageAt: number | null): boolean`
  - `expandCourseRecipients(input: { ownerId: string; collaborators: string[]; cohortMembers: string[]; senderId: string }): string[]` — de-duplicated, sender removed, order: owner, collaborators, cohort members.
  - `interface DmRow { id: string; senderId: string; recipientId: string; content: string; createdAt: number; readAt: number | null }`
  - `planDmMigration(rows: DmRow[], names: Map<string, string>, planTitles: Map<string, string>, isAdmin: (id: string) => boolean, newId: () => string): { threads: ThreadRec[]; participants: PartRec[]; messages: MsgRec[] }` where `ThreadRec`, `PartRec`, `MsgRec` mirror the table columns below.
  - `COHORT_TAG = /^\[\[cohort:([^\]]+)\]\]\s*/`
- Tables (migration `039-inbox`, InnoDB, utf8mb4):
  - `inbox_threads(id VARCHAR(64) PK, kind VARCHAR(16), noticeType VARCHAR(16) NULL, subject VARCHAR(150), planId VARCHAR(255) NULL FK→learning_plans ON DELETE SET NULL, link VARCHAR(255) NULL, createdBy VARCHAR(255) NULL, createdAt BIGINT, lastMessageAt BIGINT, pairKey VARCHAR(520) NULL UNIQUE)` — `pairKey` = the two user ids sorted and joined by `|`, set only on "Messages with" pair threads.
  - `inbox_participants(threadId FK ON DELETE CASCADE, userId FK→users ON DELETE CASCADE, lastReadAt BIGINT NULL, starred TINYINT(1) DEFAULT 0, archived TINYINT(1) DEFAULT 0, PK(threadId,userId), INDEX(userId, archived))`
  - `inbox_messages(id VARCHAR(64) PK, threadId FK ON DELETE CASCADE, senderId VARCHAR(255) NULL, body TEXT, createdAt BIGINT, INDEX(threadId, createdAt))` — `senderId` has no FK so a deleted sender's messages stay ("Deleted user").

- [ ] **Step 1: Write failing tests** in `inboxRules.test.ts`:
  - `isUnread(null, 5) === true`; `isUnread(10, 5) === false`; `isUnread(3, null) === false`.
  - `expandCourseRecipients({ownerId:'o', collaborators:['c','o'], cohortMembers:['m','c','s'], senderId:'s'})` deep-equals `['o','c','m']`.
  - `planDmMigration([], …)` returns three empty arrays.
  - Pair: rows A(admin)→L "hi" t=1 read at 2, L→A "yo" t=3 unread → one thread, `kind:'conversation'`, `subject:'Messages with <L's name>'` (the non-admin's name; if both or neither are admins, the first message's recipient's name), `pairKey` = the two ids sorted and joined by `|`, 2 messages, `lastMessageAt:3`; L's participant `lastReadAt:2` (latest `readAt` among messages to L), A's `lastReadAt:null` (A has an unread message).
  - Cohort: row A→L `"[[cohort:p1]] Keep going"` with `planTitles` having p1→"Rust" → a separate `kind:'notice', noticeType:'cohort'` thread, `subject:'Cohort reminder: Rust'`, `planId:'p1'`, `link:'/plans/p1'`, message body `"Keep going"` sender A; only L is a participant. With p1 missing from `planTitles` → subject `'Cohort reminder'`, `planId:null`, `link:null`.
  - Count: total messages out = rows in.
- [ ] **Step 2: Run** the unit-test command for `inboxRules.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `inboxRules.ts`.**
- [ ] **Step 4: Run tests.** Expected: all pass.
- [ ] **Step 5: Add migration `039-inbox`**: create the three tables, then read `direct_messages` (+ user names `COALESCE(NULLIF(username,''), name)`, admin flags, plan titles), call `planDmMigration`, bulk-insert, then verify `SELECT COUNT(*) FROM inbox_messages` equals `SELECT COUNT(*) FROM direct_messages` and throw `Inbox migration lost messages` otherwise. `direct_messages` stays untouched.
- [ ] **Step 6: Typecheck** (Global Constraints). Expected: no errors.
- [ ] **Step 7: Commit** `Inbox: tables, rules and moving direct messages in`.

### Task 2: Inbox service, API and the learner setting

**Files:**
- Create: `backend/services/inbox.ts`, `backend/routes/inbox.ts`, `tests/e2e/inbox.py`
- Modify: `backend/server.ts` (mount `mountInboxRoutes(app)` after `mountCommunityRoutes`), `backend/services/settings.ts`, `backend/routes/admin.ts:301-311` (features), `tests/e2e/run.sh` (run `inbox.py` after `people-search.py`, same `"${DC[@]}"` argument)

**Interfaces:**
- Consumes: Task 1 tables and `inboxRules.ts`.
- Produces (`inbox.ts`):
  - `type View = 'inbox' | 'unread' | 'starred' | 'sent' | 'archived'`
  - `interface ThreadSummary { id; kind; noticeType: NoticeType | null; subject; planId: string | null; planTitle: string | null; link: string | null; lastMessageAt: number; snippet: string; from: { id: string | null; name: string; avatar: unknown | null }; starred: boolean; archived: boolean; unread: boolean }` — `from` is the latest message's sender ("Learning with AI" for null, "Deleted user" when the user is gone). When `planId` is null (course deleted), `planTitle` is null and a `/plans/…` link is returned as null.
  - `listThreads(userId, opts: { view: View; planId?: string; q?: string; limit?: number; offset?: number }): Promise<ThreadSummary[]>` — newest activity first; `inbox` = not archived; `sent` = conversations with ≥1 message from me; `q` = `LIKE` on subject or any message body.
  - `getThread(userId, threadId): Promise<{ thread: ThreadSummary; messages: { id; senderId: string | null; senderName: string; body: string; createdAt: number; mine: boolean }[] } | null>` — also sets my `lastReadAt = now`.
  - `startConversation(sender: AppUser, input: { to: { userId?: string; cohortId?: string; planId?: string }; planId?: string | null; subject: string; body: string }): Promise<{ threadIds: string[] }>` — exactly one of `to.*`; non-admins only `to.userId` of a current admin. Cohort sends go to the cohort's members, course sends to `expandCourseRecipients`; both exclude the sender and push `inbox` to each recipient.
  - `reply(userId, threadId, body): Promise<{ id: string; createdAt: number }>` — un-archives for the others and pushes `inbox` to them.
  - `setFlags(userId, threadId, flags: { starred?: boolean; archived?: boolean; unread?: boolean }): Promise<boolean>` — `unread:true` sets `lastReadAt` to null.
  - `unreadCount(userId): Promise<number>`
  - `postNotice(userId, n: { noticeType: NoticeType; subject: string; body: string; planId?: string | null; link?: string | null; senderId?: string | null; threadKey?: string }): Promise<string>` — when `threadKey` is given (e.g. `grade:<planId>`), append to that user's existing notice thread with the same key instead of creating one (store it in `pairKey` as `notice:<userId>:<threadKey>`); un-archives; pushes `inbox`.
  - `pairThread(a: string, b: string): Promise<string>` — find or create the "Messages with" conversation.
  - `learnerConversationsAllowed(): Promise<boolean>` in `settings.ts` (setting `learner_conversations`, default on) and `setLearnerConversationsAllowed(on: boolean)`.
- Routes (`routes/inbox.ts`, all `authMiddleware`):
  `GET /api/inbox/threads?view=&planId=&q=` · `GET /api/inbox/threads/:id` (404 if not participant) ·
  `POST /api/inbox/threads` (201) · `POST /api/inbox/threads/:id/messages` (201; 400 on notice) ·
  `PATCH /api/inbox/threads/:id` (204) · `GET /api/inbox/unread` → `{ count }` ·
  `GET /api/inbox/recipients` → admins `{ learners: [{id,name}], cohorts: [{id,name}], courses: [{id,title}] }`, learners `{ admins: [{id,name,avatar}], canStart: boolean }`.
- Features: `GET /api/admin/features` adds `learnerConversations`; `PUT` accepts it.

- [ ] **Step 1: Write `tests/e2e/inbox.py`** in the style of `tests/e2e/people-search.py` (takes the compose command; `sql()` makes user A admin). Checks, with these names:
  - `learner cannot read another's thread` → 404; `learner cannot reply to a notice` → 400;
  - `learner cannot message a learner` → 403; `learner can message an admin` → 201 and the admin's `GET /inbox/unread` count goes up by 1;
  - `admin cohort send makes private copies` → two learners each see one thread, and neither thread's messages list the other learner;
  - `reply reaches only the sender`; `star, archive, mark unread` move the thread between views;
  - `setting off refuses learners` (403 with a message) and `admins still can`;
  - `eleventh new conversation in a day is refused` → 429;
  - `old DM endpoint lands in the pair thread` (POST `/api/chat/dm/:peer` then it appears in `GET /inbox/threads`);
  - `subject over 150 and body over 4000 are cut`, `empty body` → 400.
- [ ] **Step 2: Start the API test copy and run `inbox.py`.** Expected: FAIL (routes 404).
- [ ] **Step 3: Implement `inbox.ts`, `routes/inbox.ts`, the setting and features change**; demo mode refuses learner starts with 403 `Starting conversations is off in the public demo.`
- [ ] **Step 4: Point the old DM functions at the Inbox** in `backend/services/mysqlService.ts`: `addDirectMessage` → `reply(pairThread(...))`, `getDirectMessages` → messages of the pair thread in the old `DirectMessage` shape, `deleteDirectMessage` → delete my own `inbox_messages` row, `getChatMembers` → unread counts from pair threads. Keep their signatures. `/api/chat/dm` routes also push `inbox`.
- [ ] **Step 5: Rebuild the backend and run `inbox.py`.** Expected: all PASS. Run the Task 1 unit tests again: pass.
- [ ] **Step 6: Commit** `Inbox: service, API, learner setting; old DM endpoints use it`.

### Task 3: Notices from the app

**Files:**
- Modify: `backend/services/gradebook.ts` (`setGradeOverride`), `backend/services/mysqlService.ts` (`createInvitation`), `backend/services/cohorts.ts` (`createCohort`, `addCohortMembers`, the two custom/quiz creators where members are inserted, `nudgeCohortMembers`), `backend/services/scormPlayer.ts:566`, `backend/services/notifications.ts` (DM block), `tests/e2e/inbox.py`

**Interfaces:**
- Consumes: `postNotice` (Task 2), `scoreToLetter` (`gradebook.ts`).
- Notice copy (exact):
  - Grade: subject `Grade updated: <course title>`; body lines `Score: <n>% (<letter>)` (omit if no score) and `Feedback: <text>` (omit if none); `threadKey: grade:<planId>`; link `/plans/<planId>`.
  - Invitation (only if the invitee has an account): subject `Course invitation: <course title>`; body `<inviter name> invited you to work on "<course title>" with them.`; link `/invitations`.
  - Cohort added: subject `Added to cohort: <cohort name>`; body `You've been added to "<cohort name>"` + ` for "<course title>"` when it has a course + ` (due <Mon D, YYYY>)` when due; link `/plans/<planId>` or null. Nudge: subject `Cohort reminder: <course title or cohort name>`, the existing reminder text as body, sender = the admin.
- `notifications.ts`: the per-sender DM items become one item `kind:'dm'`, title `<n> unread in your Inbox`, `to:'/inbox'`, from `unreadCount`.

- [ ] **Step 1: Add checks to `inbox.py`:** `grade override posts a notice` (subject and `Score: 87% (B+)` line, using `scoreToLetter(87)`'s real value), `same override twice posts once` (message count stays 1), `feedback change appends to the same notice` (count 2, unread again, un-archived), `clearing posts nothing`; `invitation posts a notice`; `cohort add posts a notice`; `nudge posts a cohort notice and no DM` (`direct_messages` count unchanged via `sql`).
- [ ] **Step 2: Run** — expected FAIL on the new checks.
- [ ] **Step 3: Implement the hooks.** In `setGradeOverride`, read the previous row first; post only if score or feedback changed and the new state is not cleared. Notice failures are logged, never thrown (the save must still succeed).
- [ ] **Step 4: Rebuild and run `inbox.py`.** Expected: all PASS.
- [ ] **Step 5: Commit** `Inbox: notices for grades, invitations and cohorts`.

### Task 4: Inbox page

**Files:**
- Create: `frontend/src/components/InboxView.tsx`, `frontend/src/components/InboxCompose.tsx`
- Modify: `frontend/src/services/db.ts` (types + calls mirroring Task 2 routes: `getInboxThreads`, `getInboxThread`, `startInboxConversation`, `replyInbox`, `setInboxFlags`, `getInboxUnread`, `getInboxRecipients`), `frontend/src/lib/paths.ts` (`inbox: '/inbox'`, `inboxThread: (id: string) => '/inbox/' + id`), `frontend/src/views/MainView.tsx` (two routes), `frontend/src/components/Sidebar.tsx` (Learn group, after Review: `['Inbox', InboxIcon or an existing envelope/chat icon, paths.inbox, pathname.startsWith(paths.inbox)]` with an unread badge fed from `getInboxUnread` + `inbox` events)

**Interfaces:**
- Consumes: Task 2 routes and shapes.
- Layout: page header "Inbox" with **Compose**; view tabs Inbox / Unread / Starred / Sent / Archived; course `<select>`; search field; list rows (avatar or app mark, sender, subject, course chip, snippet, relative time, unread dot, star button); reading pane with messages (mine right-aligned), reply box for conversations, a link button **Open** for notices, and Star / Archive / Mark unread. Below `lg` the list and thread are separate screens (`/inbox` vs `/inbox/:id`). Empty states: "No messages yet" with Compose (when allowed). Learners with `canStart:false` see no Compose and a line "Your teachers can message you here."
- Compose: admins pick **Learner / Cohort / Course** then the target; learners pick an admin. Optional course, Subject, Message, Send. 429/403 messages shown with `notice-bad`.

- [ ] **Step 1: Typecheck baseline**, then implement db.ts calls and types.
- [ ] **Step 2: Implement the page, compose and routing.** Use `.card`/`.sheen`, `.field`, `.btn-primary`, `.btn-quiet`, `.chip`, `notice-bad`; works in light, dark and mixed; text ≥ 12px.
- [ ] **Step 3: Typecheck.** Expected: no errors.
- [ ] **Step 4: Check in the browser on the test copy (port 8098):** as admin, send to a cohort; as learner, see it unread in Inbox and sidebar badge, reply, star, archive, find it under Archived, mark unread; phone width shows list then thread. Screenshot each theme once.
- [ ] **Step 5: Commit** `Inbox: the Inbox page and compose`.

### Task 5: Drawer, top bar, bell, admin switch

**Files:**
- Modify: `frontend/src/components/DirectMessageDrawer.tsx` (list Inbox **conversations** only via `getInboxThreads({view:'inbox'})` filtered to `kind==='conversation'`; open one inline with `getInboxThread`, quick reply via `replyInbox`; footer **Open inbox** → `paths.inbox`), `frontend/src/App.tsx` (`dmUnread` from `getInboxUnread`; Messages button shown to everyone signed in), `frontend/src/components/NotificationCenter.tsx` (listen to `inbox` as well as `dm`; refresh count), `frontend/src/components/AdminView.tsx` (toggle **Learners can start conversations** next to Live Chat, using the features API), `frontend/src/components/SettingsView.tsx:53` (label `Inbox messages`, desc `Unread conversations and notices in your Inbox`), `tests/e2e/driver.js` (steps: open Inbox from sidebar, compose to admin, see it in Sent)

- [ ] **Step 1: Implement.** Live Chat's DM rooms are unchanged (Task 2's adapter serves them).
- [ ] **Step 2: Typecheck.** Expected: no errors.
- [ ] **Step 3: Browser check on the test copy:** drawer lists conversations, quick reply appears in the Inbox thread, Open inbox works, bell item opens `/inbox`, the admin switch off hides learner Compose after reload, Live Chat DM room still sends and shows messages.
- [ ] **Step 4: Commit** `Inbox: Messages drawer, bell and admin switch use the Inbox`.

### Finish

- [ ] Run the unit tests, typecheck and `inbox.py` once more; tear down the test copy.
- [ ] Whole-branch review (fresh reviewer), fix Critical/Important with a failing check first.
- [ ] Merge to main, push, `scripts/update.sh --app-dir /home/william/learning-with-ai --ref main --yes` (it rehearses `039-inbox` on a copy); confirm `inbox_messages` count = `direct_messages` count on the running app.
