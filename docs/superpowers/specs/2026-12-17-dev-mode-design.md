# Dev Mode: what just went wrong, and why?

2026-12-17. Approved by the owner in conversation, as described here.

## Why

The button's red count leaves out failed requests. A failure shows a status and an ID to look up by hand. Background checks
fill the list, a reload empties it, and a crashed page blanks the app, button included. Every signed-in account sees it.

## What an admin sees

1. **Problems**, shown first: failed requests, browser errors and slow requests (over a second), repeats grouped. The button
   counts failures and errors.
2. **Requests**: search, All / Failed / Slow, background checks hidden until asked for.
3. **Details** of any request: the message the app received, server time against network time, and the server's log lines.
4. **Session**: as before, with the test error.
5. **Copy report**: a summary to paste. No email addresses, and IDs in paths are left out.

Ctrl+Shift+D opens and closes it. Only admins see it. A crashed page shows a message and Reload, for everyone; the menu and
the button stay.

## Approaches

| | Good | Bad |
|---|---|---|
| **A. Rebuild the panel around problems** (chosen) | Answers the question in one place | More to build |
| B. Filters and a better count on the old panel | Small | The reason still has to be looked up |

## How

- `lib/clientTelemetry.ts` records. It keeps what a reload would lose in sessionStorage, only while an admin has Dev Mode on,
  for that admin, until the tab closes. Query values are dropped unless they are numbers or true/false: they can hold what
  someone typed. Request bodies and successful answers are never read.
- `lib/devProblems.ts` groups problems and writes the report, with unit tests.
- `debugLog.ts` runs each request in an AsyncLocalStorage, so every line logged while answering it carries its request ID.
- `ErrorBoundary` reports a crash to Admin Debug & Logs like any browser error. One sits around the page, one around the app.
- No database change.
