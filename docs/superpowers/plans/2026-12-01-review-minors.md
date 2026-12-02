# The 20 deferred review findings of the asks batch

Asked 2026-12-01: "Yes, fix them" (the 20 small findings left by the review of 425a986). Spec: the findings as the
review gave them, judged by what a person using the app would expect. Execution: inline, one fresh review at the end,
then merge, push and update the running app.

## K. Topic of the day
- K1 Stored per person per day in a table `daily_topics (userId, day, data JSON, until BIGINT, createdAt)` (migration 020), so a restart or other cached answers never change today's topic. Requests at the same moment share one call. A failed call stores the shared fallback for an hour (logged), so it isn't retried on every visit. Rows older than two days are removed as new ones are written.
- K2 "Today" is the person's own day (the `X-Timezone-Offset` the app already sends). The answer carries `day`; the browser remembers the answer to the question under that day and forgets older ones.
- K3 Course titles in the prompt: `<`, `>` and line breaks become spaces.
- K4 A question is kept only with a question, an explanation and 4 different, non-empty options; otherwise no question is shown.
- K5 After answering, the right option says "Correct answer" and a wrong pick says "Your answer", in words with an icon, not only colour.

## P. Invites and privacy
- P1 Inviting a typed email of someone already in the course gets the same neutral answer. Picking a member from the search still says "They're already in this course" (the row already said so).
- P2 Privacy is filtered in the database before the 40-row limit, so people hidden by their settings can't crowd out people who can be found.
- P3 People search: at most 60 searches per 15 minutes per person. The dialog says when that's reached.
- P4 Arrow keys keep the highlighted person in view.
- P5 A failed search says so ("Search didn't work. Try again."), and a person being invited shows "Sending…".
- P6 Each Privacy choice saves only itself, and a failed save puts back only that choice.
- P7 The invite dialog notes where focus was before making the page inert.
- P8 Ruling: the few milliseconds between "takes no invites" (no row written) and an unknown email (row written) stay. Writing a dummy row to hide them would cost more than it saves; the answer and status are identical. Cost if wrong: a patient attacker might tell the two apart over many tries.

## H. Help desk
- H1 At most 60 messages a day per person across their reports (first messages included).
- H2 The unread mark in the admin list is read out ("Unread").
- H3 A report that can't be loaded (network, server) says so with "Try again"; only a missing report says "Report not found".
- H4 `GET /api/help/unread` returns only `{ count }` (the admin count was never shown).

## O. Other
- O1 Keyboard focus after "Generate Knowledge Check" or "Try again": the "Writing…" line, then the error or the "Knowledge Check" heading. Only when the button was pressed and focus hasn't moved elsewhere.
- O2 Landing screenshots come in smaller copies (`srcset`): 720 and 1440 px wide for screens, 480 px for phones.

## Tests (written first, one failing run)
- `tests/e2e/topic-day.py` (replaces topic-budget.py): K1 (a restart keeps today's topic with no new AI call; a failed call isn't retried on the next visit; the AI limit check), K2 (`day` follows the offset), K3 (the prompt has one `</courses>`), K4 (a bad question comes back as none). The fake AI gains `/last` (the last prompt) and a `BADTEASER` trigger.
- `tests/e2e/people-search.py`: P2 (a findable person behind 45 hidden ones is found), P3 (the 61st search in 15 minutes is refused). It leaves 8 "Zz Scroll" people for the click-through's P4 check.
- `tests/security.py`: P1, H1, H4.
- `tests/e2e/driver.js`: O2 (a 390 px page loads the small copies), K5 and K2 (the "Correct answer" words; the remembered answer is keyed by `day`), O1 (focus on the heading), P4, P5, P6 (two quick changes, the first failing late), P7 (focus back on "Invite someone"), H2, H3.

## Rulings
- P8 above.
- The "Sending…" state (P5) has no test of its own: it lasts as long as one request. Cost if wrong: a missing "Sending…" goes unnoticed.
- K1 keeps a failed day's fallback for one hour, then tries again. Cost if wrong: a few extra calls on a bad day.
