# Safe and clear for new learners — design (short)

Date: 2026-11-30 · Status: approved by the user ("Approve" on the short design).

## Why

This is project 1 of six the user asked for ("do it all"). The app should be easy for people who've never seen it, with no hidden minefields. It also finishes the Studio review's leftovers.

## Approaches

Small changes in the screens involved, plus one shared confirmation dialog. There's no other sensible way: the browser's plain `confirm()` pop-up can't be styled and can't explain much. *(builder's call)*

## What changes

1. **Costs are shown only to the person who pays (admins).** Today everyone sees "costs a few cents more", on the new-course page and in Plan settings. For everyone else the wording becomes "Takes a little longer" / "Each one takes a little longer".
2. **Locks say how to unlock them.**
   - **Locked module:** "Opens when you pass Module N's quiz", where N is the module before it.
   - **Locked lesson row:** "Opens after the lesson before".
   - **Locked map stop:** the same module reason, in its title and accessible name.
3. **One confirmation dialog** replaces every `window.confirm()` (nine places): Delete plan, Delete all plans, Import, the three Admin deletes, Withdraw transcript (two places), Remove certificate, Cancel invite and Remove API key.
   - **Look:** it matches the Appearance pop-up, with the page blurred and unreachable behind it.
   - **Content:** a title, plain consequences, and whether the action can be undone.
   - **Buttons:** Cancel has focus and is the default. The action button is named for the action ("Delete plan") and is red when destructive.
   - **Backup offer:** Delete all plans and Import also offer "Export a backup first".
4. **Studio leftovers:**
   - The phone sheet is full width below 640px.
   - `theme.js` and `setMode` keep `<meta name="color-scheme">` in step with the chosen mode, so dark computers don't flash a dark canvas.
   - The Appearance pop-up starts from the `<html>` attributes, not storage.
   - h1–h3 headings use weight 600. Printed documents are untouched.
   - README: "Light or dark, and an accent color".
   - Unused SunIcon and MoonIcon are removed.
   - Appearance buttons get `aria-haspopup="dialog"`.
   - The lesson drawer makes the whole app behind it unreachable, so one Escape closes only it.
   - Test-file tidying: stale comment, "lime" naming.
5. **Admin page:** first visual check with Studio, at every width in both modes. Fix what it finds.

## Explicitly dropped

"Unexplained waits": a progress screen already explains every AI wait. It shows the steps, "usually takes 10 to 40 seconds", and "you can leave this page".

## Non-goals

New features, backend changes, and the "Reset the app" page (it is already its own confirmation page).
