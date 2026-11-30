# Studio look and Appearance pop-up — design

Date: 2026-11-30 · Status: approved by the user ("Approve" on the short design and mockup). Calls marked *(builder's call)* are open to correction.

## Why

The user wants a premium, polished look. After seeing six theme directions, they chose a macOS-inspired look ("Studio") as the app's one look, light with a blue accent by default. They want the theme switcher to be a pop-up window over a blurred app, offering only Light or Dark and an accent color. In their words: "this is the main theme options nothing else and the theme shown is the default."

## Decisions (the user's)

- Studio is the only look. The six other directions are dropped, and so is today's lime-on-near-black look.
- The default is Studio light with the blue accent.
- The theme switcher is a pop-up with the app blurred behind it.
- The pop-up holds only two choices: Light or Dark, and one of six accents (blue, purple, pink, orange, green, graphite).
- "System" (follow the computer) is removed. A stored `system` value becomes Light.

## Approaches

1. **Re-skin through the existing tokens, plus an accent attribute.** Chosen *(builder's call; the user didn't weigh in on the how)*.
   - `styles.css` already drives about 600 color uses through CSS variables.
   - Studio light and dark replace today's values.
   - A `data-accent` attribute on `<html>` swaps the accent variables.
2. A general multi-theme engine (themes as data, registry, loader). Rejected: Studio is the only look, so the engine would be machinery nothing uses.
3. A component library with a Mac look. Rejected: rewrites working screens and tests for a change that is mostly colors, type and corners.

## Goals

### 1. Studio palette

These values match the approved mockup. Exact values may shift slightly to pass the contrast rules in goal 4 *(builder's call)*.

| Token (existing name) | Light | Dark |
|---|---|---|
| `--bg` page, content area | #ffffff | #1e1e1e |
| `--surface` cards, pop-up | #ffffff | #2c2c2e |
| `--well` inputs | #ffffff | #1e1e1e |
| `--surface-2` hover, pressed, tracks, segmented background | #ececee | #3a3a3c |
| `--border` hairlines | ≈ #dcdce0 | ≈ #3d3d40 |
| `--text` | #1d1d1f | #f5f5f7 |
| `--muted` | #636366 (darker than the mockup's #6e6e73, to pass on the sidebar) | #98989d |
| `--good`, `--bad`, `--amber` | Mac system green, red and orange tones that pass 4.5:1 as text | same, dark variants |

New tokens:
- `--sidebar`: #ebebed light, #2a2a2c dark.
- `--bar`, the top bar: #f6f6f7 light, #262628 dark, with a hairline under it.

### 2. Accents

There are six accents, each with a light and a dark value. These are the swatch colors shown:

| Accent | Light | Dark |
|---|---|---|
| Blue | #007aff | #0a84ff |
| Purple | #a550a7 | #bf5af2 |
| Pink | #f74f9e | #ff6ab5 |
| Orange | #f7821b | #ff9f0a |
| Green | #62ba46 | #32d74b |
| Graphite | #8c8c8c | #98989d |

Each accent sets three variables:
- `--accent`: the fill for buttons, the selected sidebar item and progress. It may be a slightly deeper shade of the swatch so that its text passes.
- `--ink`: text on the fill. White, or near-black #1d1d1f where white can't reach 4.5:1 (for example orange and green).
- `--accent-text`: a darker or lighter shade used where the accent is text or an icon on a surface (links, "Review" and "Start", icons, prose links). The roughly 20 `text-brand-gold` uses switch to it.

`--accent-2` (hover) follows each accent.

### 3. Type and shape

- **Fonts:**
  - Body and headings: `-apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif`.
  - Inter ships with the app through `@fontsource-variable/inter`, so there are no outside font requests.
  - Geist is removed. JetBrains Mono stays for code.
- **Headings** use weight 600 and slightly tighter tracking.
- **Corners:** cards and panels 10px, buttons and inputs 6px, the pop-up 14px. Tags, badges, avatars and swatches stay round.
- **Sidebar:** `--sidebar` background, small gray section labels (Learn, Community), and icons in `--accent-text`. The selected item is filled with `--accent`, with `--ink` text and icon. It keeps the redesign's labels, collapse button and Help menu.
- **Top bar:** `--bar` background with a hairline under it.

### 4. Appearance pop-up

- **Opens from:**
  - the top bar's current sun/moon button, which becomes an "Appearance" icon button
  - the same button in the public header (landing, sign in, register)
  - a "Change appearance" button that replaces Settings' current Appearance picker
- **Behind it:** the page is blurred and dimmed (`backdrop-filter: blur(...)` plus a translucent dark layer). Where `backdrop-filter` isn't supported, the dim layer alone is used.
- **Contents:**
  - the title "Appearance" and a close button
  - two preview cards, Light and Dark: small window thumbnails in that mode with the current accent
  - an accent-color row of six swatches with the chosen color's name shown
  - a Done button, which is the one accent-filled button
- **Behavior:**
  - Choices apply to the whole app immediately and are saved immediately. Done and Close only close the pop-up.
  - Escape and a click outside close it.
  - It is a modal dialog (`role="dialog"`, `aria-modal="true"`). Focus moves in when it opens, the page behind can't be reached, and focus returns to the button that opened it. This is the same treatment as the lesson drawer.
  - Light/Dark and the accents are each a radio group (`role="radiogroup"` / `role="radio"` with `aria-checked`), named for screen readers. Arrow keys move within a group *(builder's call)*.
- **On phones:** a full-width sheet anchored to the bottom *(builder's call)*.
- **Motion:** a short fade and scale; none under reduced motion.

### 5. Saving and first paint

- `localStorage['theme']` holds `light` or `dark`. A missing or `system` value means Light.
- `localStorage['accent']` holds one of the six names. A missing or unknown value means Blue.
- `public/theme.js` sets `data-theme` and `data-accent` on `<html>` before first paint, so the page never flashes the wrong look.
- `lib/theme.ts` gains `getAccent`/`setAccent`, drops `system`, and still dispatches `themechange`.
- `LessonMedia`, which re-renders diagrams on theme change, also watches `data-accent`.

### 6. Checks (the redesign's rules, carried over)

- **`looks()` in `tests/e2e/driver.js`:**
  - "At most one lime action" becomes "at most one accent-filled button or link". Exempt are the selected sidebar item (`nav [aria-current="page"]`) and the pop-up's swatches (`[data-swatch]`).
  - Card corners ≤12px, no text under 12px and no glow are unchanged.
- **Contrast step:** muted contrast in both themes becomes all of these:
  - `--text` and `--muted` on `--bg`, `--surface` and `--sidebar` ≥ 4.5:1, light and dark
  - `--accent-text` on `--bg` and `--surface` ≥ 4.5:1, for every accent, light and dark
  - `--ink` on `--accent` ≥ 4.5:1, for every accent, light and dark
- **New e2e steps:**
  - The Appearance pop-up opens from the top bar and is a modal with focus in.
  - Choosing Dark sets `data-theme="dark"`, and choosing an accent sets `data-accent`.
  - Escape closes it and returns focus.
  - A reload keeps both choices with no flash: `data-theme` and `data-accent` are set before the app script runs.
- **Existing steps that touch the old picker** are updated: "settings: theme, delete a plan" and "selected options show in the light theme". The selected-option check moves to the pop-up's radios.
- **The full-page sweep** (every page, phone/laptop/wide) runs in light and dark with the default accent, plus one pass with each other accent on the dashboard and a lesson.

## Unchanged

- Layouts, components and copy from the redesign, apart from the sidebar and top-bar touches above.
- The printed course book, certificate and transcript (`.paper` and the print styles).
- The backend, and the account's `defaultTheme` field (still unused).

## Non-goals

- Syncing the choice to the account across devices.
- Any other themes, a "System" option, custom accent colors, or a high-contrast mode.
- Features that appeared only as mockup filler: a search field, the "Good afternoon" greeting, the In progress/All plans switch, and an "Up next" list.

## Anti-goals (failure even if it works)

- Any accent and mode combination where text, links or button labels fall below 4.5:1.
- A flash of the wrong mode or accent on load or reload.
- A screen that still looks built for dark only in light mode. Watch the route map, code blocks, diagrams, the tutor chat, the course-setup page and the landing page.
- The pop-up traps the user: no way out by keyboard, focus lost, or the page behind still clickable.
- Changing the theme loses unsaved input on the page (for example a note being typed).

## Constraints

- Work on branch `studio-theme` in worktree `~/learning-with-ai-studio`, cut from `main` at 89d800c. Don't touch `~/learning-with-ai-src` (another session's checkout).
- Don't rebuild the running app at localhost:8095 without asking.
- No Node on the host: checks run in the `node:22` Docker image. E2E runs as `LWA_TEST_PROJECT=<own name> LWA_TEST_PORT=<own port> CHROME=brave-browser tests/e2e/run.sh`.
- Tailwind 3 with CSS-variable colors. Token names stay (`brand-gold` remains the accent's Tailwind name) so code keeps compiling. New tokens are added alongside.

## Left to the builder

- Exact shades within the contrast rules.
- The thumbnail art in the preview cards.
- Animation timing.
- The phone-sheet details.
- Arrow-key handling.
- The new Appearance icon.
- How the six accents are written in CSS: per-accent blocks under `[data-accent=…]` for light and `[data-theme=dark][data-accent=…]` for dark.
