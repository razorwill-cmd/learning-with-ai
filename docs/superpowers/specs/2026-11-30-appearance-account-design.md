# Appearance follows the account — short design

Approved 2026-11-30 ("Approve").

## Why
Light/Dark and the accent color are saved only in each browser, so every new device or browser starts at light
and blue. A learner who chose dark and green expects to see it wherever they sign in.

## Goals
- Signed in, a choice made in the Appearance pop-up is saved to the account.
- That choice is applied on every device the account signs in on.
- Each browser keeps a copy, so pages still paint in the right look before the app loads, with no flash after
  the first time.

Non-goals: following the operating system's dark mode; per-device overrides.

Anti-goal: anyone's look changing on deploy without them choosing.

## Approaches
- **Use the account (chosen).** The `users` table's unused `defaultTheme` column holds Light/Dark, and a new
  `accent` column holds the accent. Both go through the existing account update.
- A separate settings table. Rejected: two values don't need one.

## Design
**Data**
- Migration `016-account-accent` adds `users.accent VARCHAR(20) NULL`.
- In `defaultTheme`, `'light'` and `'dark'` mean a saved choice. The existing default `'system'`, like a null
  accent, means no choice has been made yet.
- `PUT /api/users/:id` accepts `accent` from the six accents. Anything else is ignored, as with the other fields.
- Export and import carry the accent with the other account settings.

**Behavior**
- When the app opens signed in, and on every sign-in, the account's saved mode and accent replace the browser's.
  Each is replaced separately, and only when it has been saved. They are also written to the browser, so the
  next page load paints them before the app starts.
- Choosing in the pop-up while signed in saves that one value to the account. A failed save is silent: the look
  still changes in this browser.
- Signed out (sign-in page, public certificates and transcripts), the pop-up changes only the browser, as today.
- Accounts that never chose (every account today) keep each browser's current look until they choose. Nothing
  changes on deploy.

## Left to the builder
Where the "save to account" hook lives. `lib/theme.ts` gains choose functions (apply and save) next to the
apply-only setters, and App registers the saver for the signed-in account.
