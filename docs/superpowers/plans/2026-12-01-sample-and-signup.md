# Sample Course and Sign-up Switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** New accounts get the "Learn How to Learn" course; admins switch sign-up between invite-only and open on the Admin page.

**Spec:** `docs/superpowers/specs/2026-12-01-sample-and-signup-design.md`

## Global Constraints
- Sample topic marker: `Learn how to learn (sample course)`. Two modules × 3 lessons, with a 10-question quiz each (4 options, `correctOptionIndex`, `explanation`).
- `SAMPLE_COURSE=off` disables the automatic copy. `signup_mode` lives in `app_settings` and overrides `SIGNUP`.
- Copy for switching to Anyone: "Anyone who finds this site can make an account and use your Claude key, up to the daily limits."
- Studio rules, CHECK and E2E as before. Sign-ups are rate-limited at 10 per 15 min, so plan the test phases accordingly.

## Review Focus
1. **Switching mode while someone is on the sign-up page.** Their submit follows the new mode, and there's no crash.
2. **Adding the sample course twice** (double click, back button): exactly one copy.
3. **A sample course quiz:** pass it, Review gets its cards, and module 2 unlocks, as with any course.
4. **A non-admin trying to change the mode:** 403.
5. **The sample content shown in the lesson view:** Markdown, the code block and sources render, with nothing under 12 px and no sideways scroll at 390 px.

Tests: 2 and 4 are in `invite-only.py`; 1 goes to review; 3 works through the normal quiz path (same import path as other courses); 5 goes in the sweep.

---

### Task 1: Sign-up switch
- [ ] **Tests** (`tests/e2e/invite-only.py`, after the admin exists):
  - admin sets `open`, a sign-up without an invite gets 201, and the status says `inviteOnly False`
  - a non-admin `PUT` gets 403
  - a bogus mode gets 400
  - admin sets `invite`: no-invite sign-up gets 403
  - the mode is set back to `open` for the rest of the run

  Driver: on `/admin`, "Who can sign up" switches to Invite only, then to Anyone through the confirm dialog.

  Then RED, implement (settings `getSetting`/`setSetting`, `invites.ts` `signupMode`, server route, `InvitesPanel`), GREEN, and commit.

### Task 2: Sample course
- [ ] **Tests:**
  - `invite-only.py`, with the sample course on in phase 1: the setup-code owner has exactly one plan with the sample topic, 2 modules, 3+3 lessons, 10+10 quiz questions, and every lesson has text
  - `POST /users/{id}/sample` again gets 409
  - Driver (owner, after the key step): Help → Sample course → `/sample` → **Add it to my courses** → the course page "Learn How to Learn"; the dashboard card shows "Sample"; `/sample` now offers **Open it**

  Then RED, implement (`sampleCourse.ts`, `addSampleCourse`, the register hook, the route, `/sample` page, the Help item, the Sample label, compose/env/README), GREEN, and commit.

### Task 3: Sweep, review, merge, deploy
- [ ] Sweep `/`, `/sample`, the sample lesson, `/admin`. Fresh review, then a fix pass. Merge and push. Update the running app with `scripts/update.sh --app-dir ~/learning-with-ai --ref main` (its first real use).
