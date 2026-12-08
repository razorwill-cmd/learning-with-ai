# Forum Shares Copy the Course Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A course shared in the Forum is copied to the learner who takes it (no AI), instead of rebuilt by the AI from its topic.

**Architecture:** A Forum reply on the Share post remembers which course was shared (`forum_comments.sharedPlanId`) and turns on that course's existing Share link. Listing replies and Plan of the week joins `course_shares` by course, so each reply carries the current share token or none. The page shows **Copy this course** (existing clone endpoint), a "no longer shared" state with an AI fallback, or today's **Build this plan** for older shares.

**Tech Stack:** Express + mysql2 backend (TypeScript), React + Vite + Tailwind frontend, Playwright browser suite (`tests/browser/run.sh`).

**Spec:** `docs/superpowers/specs/2026-12-08-forum-share-copies-course-design.md`

## Global Constraints

- Words, exactly: **Copy this course**; while copying **Copying…**; toast "Course copied to your library."; "This course is no longer shared."; **Build with AI from its topic**; older shares keep **Build this plan**.
- Copying makes no AI call and copies no progress, notes or highlights (existing `POST /api/shared/:token/clone` → `importSingleCourse`, progress off). The copy starts locked as every fresh course does.
- Only a course the sharer owns (`getPlanMeta(planId).ownerId === user.id`) is shared as a copy; any other course is shared as today (title, topic, summary).
- New migration `041-forum-shared-plan`; never edit a shipped migration.
- Shares made before this change keep working unchanged.
- TypeScript in the existing code. Never commit `tests/e2e/driver.js`. Commit as razorwill-cmd <razorwill@icloud.com>.

## Review Focus

- Sharing a course the sharer does not own (a class course): it is shared as today, with no copy and no error.
- Share link turned off, then on again: the reply goes to "no longer shared" and back to **Copy this course** (a course has one share at most; pinned in Task 1's test).
- The course deleted by its owner: its share row goes with it (`ON DELETE CASCADE`), so the reply shows "no longer shared".
- **Copy this course** clicked twice quickly: one copy, not two (the button is disabled while copying).
- A course with modules not written yet: the copy has those modules empty, and the learner's AI writes them when reached (as with Clone today); nothing breaks on an empty module.

---

### Task 1: A Forum reply shares and copies the course

**Files:**
- Modify: `backend/services/migrations.ts` (append `041-forum-shared-plan`), `backend/types.ts` (`ForumComment`), `backend/services/mysqlService.ts` (`rowToComment`, `getCommentsForPost`, `getPlanOfTheWeek`, `addCommentToPost`), `backend/routes/community.ts` (the comment POST)
- Modify: `frontend/src/types.ts` (`ForumComment`), `frontend/src/services/db.ts` (`addCommentToPost`), `frontend/src/hooks/useForum.ts` (`addComment`), `frontend/src/hooks/useLearning.ts`, `frontend/src/components/ForumPostView.tsx`, `frontend/src/views/ForumPostPage.tsx`
- Create: `frontend/src/components/SharedCourseAction.tsx`
- Test: `tests/browser/forum-share.spec.mjs`

**Interfaces:**
- Produces: `ForumComment.sharedAsCopy?: boolean` (the reply was shared as a copy) and `ForumComment.sharedPlanToken?: string | null` (the course's current share token; `null` while off), on both sides; `useLearning(...).copySharedCourse(token: string): Promise<void>`; `SharedCourseAction: React.FC<{ comment: ForumComment; onCopy: (token: string) => Promise<void>; onBuild: (topic: string) => void; className?: string }>`.

- [ ] **Step 1: Write the failing test** — `tests/browser/forum-share.spec.mjs`, using the admin and learner `run.sh` made (no sign-ups; one API client per person as in `scorm-courses.spec.mjs`):

```js
test('a course shared in the Forum is copied, not rebuilt', async ({ page, browser, playwright, baseURL }) => {
  // admin imports `PW ${run} Shared course`: module One (lesson text `Written once ${run} 1.`), module Two (`… 2.`)
  // The admin shares it through the Share a plan panel on /forum/static-share-plan-post:
  //   select #plan-select by label, click 'Share course with community'.
  // An older share next to it: admin.api.post comments { content: '', sharedPlanTitle: `PW ${run} Old share`,
  //   sharedPlanDescription: 'Shared before copies.', sharedPlanTopic: `old topic ${run}` } (no sharedPlanId).
  // As the learner on the same page:
  const shared = page.locator(`[data-shared-course="PW ${run} Shared course"]`);
  await expect(page.locator(`[data-shared-course="PW ${run} Old share"]`).getByRole('button', { name: 'Build this plan' })).toBeVisible();
  await shared.getByRole('button', { name: 'Copy this course' }).click();
  await expect(page.getByText('Course copied to your library.')).toBeVisible();
  await expect(page).toHaveURL(/\/plans\/[^/]+$/);            // the copy, not /start (no AI build)
  // the copy's id differs from the admin's; its lesson 1 shows `Written once ${run} 1.`;
  // its module Two lesson shows 'This lesson is locked' (fresh progress).
  // Share link off (admin DELETE /api/plans/:id/share), reload the post:
  await expect(shared).toContainText('This course is no longer shared.');
  await shared.getByRole('button', { name: 'Build with AI from its topic' }).click();
  await expect(page).toHaveURL(/\/start/);
  // Share link on again (admin POST /api/plans/:id/share), back to the post: 'Copy this course' is there again.
  // finally: delete the learner's copies and the admin's course (DELETE /api/plans/:id); pageerrors [].
});
```

- [ ] **Step 2: Run it to see it fail** — `tests/browser/run.sh forum-share`. Expected: FAIL, no button "Copy this course".

- [ ] **Step 3: Implement.**
  - Migration `041-forum-shared-plan`: `forum_comments.sharedPlanId VARCHAR(255) NULL` (check `information_schema.columns` first, as `004-plan-preferences` does).
  - Comment POST: read `sharedPlanId` (`text(…, 255)`); only on `SHARE_PLAN_POST_ID`, only when `getPlanMeta(id)?.ownerId === u.id`: `courseShares.createShare(id, u.id)` and store `sharedPlanId`; otherwise store none.
  - `getCommentsForPost` and `getPlanOfTheWeek`: `LEFT JOIN course_shares s ON s.planId = c.sharedPlanId`, selecting `s.token AS sharedPlanToken`; `rowToComment` maps `sharedAsCopy: Boolean(row.sharedPlanId)` and `sharedPlanToken: row.sharedPlanToken ?? null` (the course id itself is not sent).
  - Client: `addCommentToPost` and `useForum.addComment` send `sharedPlanId: shared.id`; `copySharedCourse` = `attempt('Copying the course', …)` → `db.cloneSharedCourse(token)` → `refreshPlans()` → `notify('Course copied to your library.')` → `navigate(paths.plan(planId))`.
  - `SharedCourseAction`: token → **Copy this course** (disabled and **Copying…** while it runs); `sharedAsCopy` without token → "This course is no longer shared." and, with a topic, **Build with AI from its topic** (`onBuild(topic)`); otherwise, with a topic, **Build this plan**.
  - `ForumPostView`: the shared-course card gets `data-shared-course={comment.sharedPlanTitle}` and renders `SharedCourseAction` in place of its Build button; new prop `onCopyCourse`, passed by `ForumPostPage` as `learning.copySharedCourse`.

- [ ] **Step 4: Run it to see it pass**, then types and lint — `tests/browser/run.sh forum-share`; `npx tsc --noEmit -p frontend && npx tsc --noEmit -p backend && npx eslint frontend/src backend` (in `node:22-bookworm-slim`). Expected: passes at all three sizes; no type errors; no new lint warnings.

- [ ] **Step 5: Commit** — "Forum: a shared course is copied, not rebuilt by the AI".

### Task 2: Plan of the week copies too; the manual

**Files:**
- Modify: `frontend/src/components/WelcomeScreen.tsx` (Plan of the week card), `frontend/src/views/MainView.tsx` (pass the copy action), `docs/MANUAL.md` (the Forum share and Plan of the week lines, and 3.6)
- Test: `tests/browser/forum-share.spec.mjs`

**Interfaces:**
- Consumes: `SharedCourseAction`, `useLearning(...).copySharedCourse` and `ForumComment.sharedPlanToken` from Task 1.

- [ ] **Step 1: Extend the test** (after the learner's first copy, so the dashboard has its everyday layout): admin `POST /api/admin/plan-of-the-week { commentId }` for the shared reply (find it in `GET /api/forum/posts/static-share-plan-post/comments` by title with `sharedAsCopy`); learner opens `/`; the "Plan of the week" card shows **Copy this course**; clicking it opens a second copy (`/plans/…`, toast shown). Cleanup deletes both copies.

- [ ] **Step 2: Run it to see it fail** — `tests/browser/run.sh forum-share`. Expected: FAIL, the card shows "Build this plan".

- [ ] **Step 3: Implement** — the card renders `SharedCourseAction` with `onCopy` (new `WelcomeScreen` prop `onCopyCourse`, from `MainView` as `learning.copySharedCourse`) and `onBuild={onCreatePlan}`. Manual: sharing in the Forum shares a copy; **Copy this course** costs no AI and starts locked; the "no longer shared" fallback; Plan of the week's button.

- [ ] **Step 4: Run the whole browser suite**, types and lint — `tests/browser/run.sh`. Expected: every spec passes at all three sizes (the learner's copies are deleted, so `scorm-courses` still sees a learner with no course); no type errors; no new lint warnings.

- [ ] **Step 5: Commit** — "Plan of the week copies the course too; manual".
