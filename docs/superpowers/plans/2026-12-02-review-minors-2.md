# The 8 minor findings (and 3 tiny ones) from the review of 8a7eb52

Asked 2026-12-02: "Yes, fix them". Spec: the findings as the review gave them, judged by what a person using the app
would expect. Execution: inline, one fresh review at the end, then merge, push and update the running app.

## Fixes
- **M1 Topic race.** `newTopic` looks for a stored topic again before asking the AI, and the save never replaces a topic that is still current (`ON DUPLICATE KEY UPDATE … IF(keepUntil > now, old, new)`, in that order: MySQL applies the assignments left to right). It answers with what is stored. Clearing out old rows can't fail the request.
- **M2a Both calls fail.** When the shared topic fails too, the failure is remembered in memory for that person and day for 5 minutes, so dashboard visits don't repeat both calls, and it is logged once.
- **M2b Over the AI limit.** Someone over their limit gets today's stored topic even if its hour as a fallback has run out, instead of "isn't available".
- **M3 Privacy saves.** Server: a choice is written with `JSON_SET` in one statement, so two at the same moment can't lose one. Page: saves of the same choice go one after another, so the newest one decides what's shown and stored.
- **M4–M7 Tests.** K4 checks the explainer, so a dropped question can't be confused with a failed call; O2 checks the new page loaded and that `currentSrc` is a small copy; `people-search.py` runs before `topic-day.py` (its restart then clears the sign-up count before `security.py`); the P4 check says it needs `people-search.py`'s people.
- **M8 Search fails with a whole email typed.** The error shows as well as the "Invite <email>" row.
- **Tiny:**
  - A message to a missing report is a 404 even at the daily message cap (ownership checked first).
  - Topic of the day forgets only answers from earlier days.
  - The restart check in `topic-day.py` allows a new topic if the run crosses midnight UTC.

## Tests (written first, one failing run)
- `topic-day.py`:
  - M1: 30 staggered requests at once for a new person: one AI call, the same topic for all.
  - M2a: with the fake AI broken (`/break`, `/mend`), a second visit makes no AI call.
  - M2b: an expired fallback row and an exhausted AI limit still give the topic.
  - M4 explainers.
  - The midnight allowance.
- `people-search.py`: M3 server — 15 rounds of two different choices saved at the same moment, and both always kept.
- `security.py`: the tiny 404 at the cap.
- `driver.js`:
  - M3 page: two quick changes to one choice; the older succeeds late, the newer fails fast, so the page must match the account.
  - M8.
  - Topic answers: a future day's answer is kept and a past day's is removed.
  - M5.
  - M7.

## Rulings
- M1's test may not hit the few-millisecond window on the old code; if it passes there, the fix stands on the code (re-check plus the guarded save) and the test stays as a guard. Cost if wrong: a rare second topic in another tab.
- M2a remembers the failure in memory only (5 minutes), not in the database: it's about not hammering a broken service, and a restart can retry. Cost if wrong: a restart during an outage makes one more pair of calls.
