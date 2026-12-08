# Forum shares copy the course — design (small change)

Approved by the user on 2026-12-08 ("Approve design").

## Intent

When someone shares a course in the Forum, the person who takes it gets a **copy** of the course: the lessons and
quizzes already written, at no AI cost. The AI should not write the whole course again for each learner; that is
paid from the owner's Claude key every time. The copy does **not** have every lesson unlocked: it starts with no
progress, so it opens step by step.

## What happens today

- Forum post "Share Your Learning Plan!" → **Share a plan** sends only the course's title, topic and an AI summary
  (`useForum.addComment` → `POST /api/forum/posts/:postId/comments` with `sharedPlanTitle`, `sharedPlanTopic`,
  `sharedPlanDescription`).
- **Build this plan** (on a Forum reply and on the dashboard's Plan of the week card) calls `onCreatePlan(topic)`:
  the AI writes a brand-new, different course from the topic.
- A zero-cost copy already exists: Course Overview → **Share link** (`course_shares` token) → `/shared/:token` →
  **Clone to my library** (`POST /api/shared/:token/clone` → `importSingleCourse`, progress not copied).
- Locks already apply to every course with no progress: module 1 open; a lesson opens after the one before it; the
  next module opens when the module quiz is passed (`isUnlocked`, `canOpen`).

## Goals

- A course shared in the Forum is copied, not rebuilt: **Copy this course** on the Forum reply and on Plan of the
  week, with no AI call.
- The copy starts locked as every fresh course does (no progress copied).

## Non-goals

- No new locking rules; the existing ones apply.
- No live link between a copy and the original after copying: the copy is the learner's own course.
- Modules the sharer has not had written yet are written by the AI when the learner reaches them, as with Clone
  today (out of scope to share those later).

## Anti-goals

- A copy that costs AI calls, or that shows another person's progress, notes or highlights.
- Breaking shares made before this change.

## Approaches

- **A. Live share link (picked).** Sharing in the Forum turns on that course's Share link and the reply remembers
  which course it is. Copying clones whatever the original has written at that moment, so lessons the sharer writes later reach
  later copies without the AI writing them again. Reuses `course_shares` and the clone endpoint.
- B. Snapshot at share time. Rejected: lessons the sharer writes after sharing would never reach the copies, so the
  AI would write them again for every learner.
- C. Keep "Build this plan" (AI rebuild). Rejected: that is the cost this change removes.

## Design (as decided)

1. **Sharing.** When a reply on the Share post names a course the sharer **owns**, the server turns on that course's
   Share link (`createShare`, which reuses an existing one) and the reply remembers which course it is; copying goes
   through that course's Share link as it is at that moment (a course has at most one). A course the sharer
   does not own (a class course, one shared with them) is shared as today: title, topic and summary only.
2. **Copy this course.** A reply (and the Plan of the week card) whose share is still on shows **Copy this course**.
   It clones through the existing clone endpoint, refreshes the learner's courses, says "Course copied to your
   library." and opens the copy. No AI call.
3. **No longer shared.** While the sharer has the Share link off (or after they deleted the course), the reply says
   "This course is no longer shared." and offers **Build with AI from its topic** (today's AI build). Turning the
   Share link on again makes the reply copyable again.
4. **Older shares** (no token) keep **Build this plan** as today.
5. The server works out whether a share is still on when it lists replies and Plan of the week, so the page shows the
   right button without an extra request.

## Constraints

- No AI call when copying. Progress, notes and highlights are never copied (`importSingleCourse` without progress).
- Shares made before this change keep working.
- The share token is already public by design (`/shared/:token` is a public preview); putting it on a Forum reply
  shares it with the community, which is what the sharer asked for.
- TypeScript, in the existing backend and frontend (a small change to code already there; a Rust service would add
  a moving part for no gain).

## Left to the builder

- The migration that adds the course column to `forum_comments`.
- Exact layout of the buttons in the reply card and the Plan of the week card.
