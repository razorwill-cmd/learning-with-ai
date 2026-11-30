# Studio look and Appearance pop-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the lime-on-near-black look with the macOS-inspired Studio look:
- light by default, with a dark mode
- six accent colors
- a Mac window layout
- an Appearance pop-up over a blurred app as the only theme switcher

**Architecture:**
- Studio values go into the existing CSS color variables.
- A `data-accent` attribute on `<html>`, set before first paint like `data-theme`, swaps the accent variables.
- New variables (`--accent-text`, `--sidebar`, `--bar`) cover what today's set can't.
- The shell, sidebar, top bar and plan tabs get Mac shapes, and one dialog component replaces the sun/moon toggle and the Settings picker.
- Every step is proven in the in-browser click-through (`tests/e2e/driver.js`).

**Tech Stack:** React 18, Tailwind 3 with CSS-variable colors, Vite, `@fontsource-variable/inter`, and the e2e click-through driven by Brave.

**Spec:** `docs/superpowers/specs/2026-11-30-studio-theme-design.md`. The reference image sits beside it.

## Global Constraints

- **Where to work:**
  - Use worktree `~/learning-with-ai-studio`, branch `studio-theme` (from `main` 89d800c).
  - Never touch `~/learning-with-ai-src` (another session) or the running app in `~/learning-with-ai` (localhost:8095).
- **Commands:**
  - SETUP (once, Task 1): `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22 bash -c 'npm ci && (cd frontend && npm ci) && (cd backend && npm ci)'`
  - CHECK: `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app node:22 bash -c 'npm run types && npm run lint && (cd frontend && npx vite build)'`. It must exit 0.
  - E2E: `LWA_TEST_PROJECT=lwa-studio LWA_TEST_PORT=8097 CHROME=brave-browser tests/e2e/run.sh`. It passes when the output has `DONE`, no `FAIL`/`ERRORS`/`CRASH` lines, and the script exits 0.
- **Defaults and storage:**
  - Default look: light mode, blue accent.
  - `localStorage['theme']` ∈ {`light`, `dark`}; anything else, including `system`, means light.
  - `localStorage['accent']` ∈ {`blue`, `purple`, `pink`, `orange`, `green`, `graphite`}; anything else means blue.
- **Accent swatch colors (light / dark):**
  - blue #007aff / #0a84ff
  - purple #a550a7 / #bf5af2
  - pink #f74f9e / #ff6ab5
  - orange #f7821b / #ff9f0a
  - green #62ba46 / #32d74b
  - graphite #8c8c8c / #98989d

  Fill shades may be deepened to pass the contrast rules below.
- **Contrast rules (both modes, every accent):**
  - `--text` and `--muted` on `--bg`, `--surface` and `--sidebar` ≥ 4.5:1
  - `--ink` on `--accent` ≥ 4.5:1
  - `--accent-text` on `--bg` and `--surface` ≥ 4.5:1
- **Variable names stay** (`--accent` is Tailwind `brand-gold`). New ones:
  - `--accent-text` → `brand-gold-text`
  - `--sidebar` → `brand-sidebar`
  - `--bar` → `brand-bar`
- **Fonts:**
  - App: `-apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif`
  - Code: JetBrains Mono
  - `.paper` (course book, certificate, transcript) keeps Geist and its own variables, including a `--accent-text` equal to its `--accent`. Its print styles don't change.
- **Shapes:**
  - Corners: cards and panels 10px, buttons and inputs 6px, the pop-up 14px.
  - Only tags, badges, avatars and swatches are fully round.
- **Labels the click-through relies on** stay as they are:
  - "Build plan", "Create my course", "Home", "Notes", "Ask the tutor", "Start", "Generate Knowledge Check", "Finish and …", "Invite someone", "Practice quiz", "Account menu", "Plan settings", "Lessons", "Export", "Outline", "Map", "Help"
  - the `Review, N ready` aria-label
- **Out of scope:** the mockup filler (search field, greeting, In progress/All plans switch, "Up next" list), account sync, and the backend.

## Review Focus

1. **A dark or green-accent user reloads.**
   - Expected: no flash of light or blue.
   - Pinned in Task 2: attributes are set by `theme.js` before the app runs, and are checked after a reload.
2. **Accent used as text.** Links, "Review"/"Start", prose links and icons on white must use `--accent-text`, not the fill, or orange and graphite become unreadable.
   - Pinned in Task 3: `looks()` fails any text drawn in the accent fill color.
3. **Pages that assumed a dark page.** Code highlighting, the route map, the tutor chat, lesson diagrams and the landing page.
   - Expected: everything readable in light and dark with every accent.
   - Pinned in Task 6's sweep: every page × 3 widths × 2 modes, plus every accent on the dashboard and a lesson.
4. **The pop-up must not trap or lose the user.**
   - Expected: focus moves in, Escape and an outside click close it, focus returns to the button that opened it, and the page behind can't be reached.
   - Pinned in Task 5.
5. **Wide screens (2000px+).**
   - Expected: the sidebar and top bar reach the window edges, page content keeps its max width, and nothing scrolls sideways.
   - Pinned in Task 4.

---

### Task 1: Studio colors, accents and fonts

**Files:**
- Modify: `frontend/src/styles.css`, `frontend/tailwind.config.js`, `frontend/src/index.tsx`, `frontend/package.json` and `frontend/package-lock.json` (add `@fontsource-variable/inter`), `tests/e2e/driver.js`

**Interfaces:**
- Produces:
  - variables `--accent-text`, `--sidebar`, `--bar`
  - Tailwind colors `brand-gold-text`, `brand-sidebar`, `brand-bar`
  - selectors `:root, :root[data-theme='light']` (light base, blue), `:root[data-theme='dark']` (dark base, blue), `:root[data-accent='<name>']` (light accent), `:root[data-theme='dark'][data-accent='<name>']` (dark accent). Each accent block sets `--accent`, `--accent-2`, `--ink` and `--accent-text`.
  - `ACCENTS` (the six names, in order), added to driver.js and reused by later tasks

- [ ] **Step 1: Write the failing test.** Run SETUP. In `driver.js`, add `const ACCENTS = ['blue', 'purple', 'pink', 'orange', 'green', 'graphite'];` near the top. Replace the `muted text is readable in both themes` step with:

```js
await step('studio colors are readable', async () => {
  const root = doc().documentElement, w = F.contentWindow, keep = [root.dataset.theme, root.dataset.accent];
  const tok = n => w.getComputedStyle(root).getPropertyValue('--' + n).trim().split(/\s+/).map(Number);
  const lum = c => c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  const need = (fg, bg, where) => { const r = ratio(tok(fg), tok(bg)); if (!(r >= 4.5)) throw new Error(`${fg} on ${bg} is ${r.toFixed(2)}:1 in ${where}`); };
  try {
    for (const mode of ['light', 'dark']) for (const accent of ACCENTS) {
      root.dataset.theme = mode; root.dataset.accent = accent; const where = mode + '/' + accent;
      for (const bg of ['bg', 'surface', 'sidebar']) { need('text', bg, where); need('muted', bg, where); }
      need('ink', 'accent', where); need('accent-text', 'bg', where); need('accent-text', 'surface', where);
    }
  } finally { root.dataset.theme = keep[0]; if (keep[1]) root.dataset.accent = keep[1]; else delete root.dataset.accent; }
});
```

- [ ] **Step 2:** Run E2E. Expected: FAIL `studio colors are readable`. `--sidebar` and `--accent-text` don't exist yet, so `tok` returns `[0]` and the ratio is NaN.
- [ ] **Step 3: Implement.**
  - **`styles.css`:** write the spec's Studio palette into the light and dark base blocks, with blue as the base accent. Add `--sidebar`, `--bar` and `--accent-text`, and the five other accents' light and dark blocks. Keep `--accent-2` as the hover shade.
  - **`.paper`:** add `--accent-text: 76 92 0` and `font-family: "Geist Variable", system-ui, sans-serif`.
  - **`tailwind.config.js`:**
    - Set `fontFamily.sans` and `fontFamily.display` to the app font stack, and add the three new colors.
    - Point `--tw-prose-links`, `--tw-prose-bullets`, `--tw-prose-code` and `--tw-prose-quote-borders` at `--accent-text`.
    - Corners: `.card` gets `rounded-[10px]`; `.btn`, `.field`, `.field-sm`, `.composer`, `.send`, `.icon-btn`, `.row`, `.inset-card` and `.notice-*` get `rounded-md`.
  - **`index.tsx`:** `import '@fontsource-variable/inter';`. Keep the Geist import for `.paper`.
  - **Light code highlighting:** check that the hljs light overrides stay readable on `--well` (#ffffff).
- [ ] **Step 4:** Run E2E and CHECK. Expected: pass. If a pair fails, deepen that token (fills) or darken or lighten it (text) until it passes, and keep it as close as possible to the swatch.
- [ ] **Step 5:** Commit: `style: Studio colors, six accents and the Mac font stack`.

### Task 2: Saving the look and painting it first

**Files:**
- Modify: `frontend/public/theme.js`, `frontend/src/lib/theme.ts`, `frontend/src/types.ts` (only if `DefaultTheme` must keep `system` for the account field; the theme API uses a new `Mode` type), `frontend/src/components/LessonMedia.tsx`, `tests/e2e/driver.js`

**Interfaces:**
- Produces, in `lib/theme.ts`:
  - `type Mode = 'light' | 'dark'`, `getMode(): Mode`, `setMode(m: Mode): void`
  - `ACCENTS` and `type Accent`, `getAccent(): Accent`, `setAccent(a: Accent): void`
  - `isDark(): boolean`
  - The setters write localStorage (in try/catch), set `<html>` attributes and dispatch `themechange`.
  - The old `getTheme`/`setTheme` and the `prefers-color-scheme` listener are removed.
  - `theme.js` sets `data-theme` and `data-accent` with the same defaults.
- Consumes: the CSS selectors from Task 1.

- [ ] **Step 1: Write the failing test.** Add a step after `sign in`:

```js
await step('the look survives a reload', async () => {
  const ls = F.contentWindow.localStorage, root = () => doc().documentElement, here = at();
  try {
    ls.setItem('theme', 'dark'); ls.setItem('accent', 'green'); await visit(here);
    if (root().dataset.theme !== 'dark' || root().dataset.accent !== 'green') throw new Error('not kept: ' + root().dataset.theme + '/' + root().dataset.accent);
    ls.setItem('theme', 'system'); ls.setItem('accent', 'neon'); await visit(here);
    if (root().dataset.theme !== 'light' || root().dataset.accent !== 'blue') throw new Error('bad values not reset: ' + root().dataset.theme + '/' + root().dataset.accent);
    // A plain blocking script runs while the page is read, before any module script (the app), wherever the build puts them.
    const html = await (await fetch('/')).text();
    if (!/<script src="\/theme\.js"><\/script>/.test(html)) throw new Error('theme.js must be a plain blocking script');
  } finally { ls.removeItem('theme'); ls.removeItem('accent'); await visit(here); }
});
```

- [ ] **Step 2:** Run E2E. Expected: FAIL, with `data-accent` undefined.
- [ ] **Step 3:**
  - Implement `theme.ts` and `theme.js` as described in Interfaces.
  - Update `ThemeToggle.tsx` to `getMode`/`setMode` so it still compiles. Task 5 replaces it.
  - In `LessonMedia.tsx`, add `'data-accent'` to the observed attributes.
- [ ] **Step 4:** Run E2E and CHECK. Expected: pass.
- [ ] **Step 5:** Commit: `feat: remember light/dark and accent, applied before first paint`.

### Task 3: The accent as text uses its readable shade

**Files:**
- Modify: `tests/e2e/driver.js` and every file with `text-brand-gold`:
  - `RouteMap`, `WelcomeScreen`, `LessonView`, `ProjectView`, `Message`, `ForumPostView`, `Sidebar`, `LearningPlanView`, `ResetApplication`, `LandingPage`, `PublicHeader`
  - `Certificate` and `CourseBook` (inside `.paper`, where `--accent-text` equals `--accent`, so they look unchanged)
  - icon-only uses where the icon sits on a surface

**Interfaces:**
- Consumes: `--accent-text` / `brand-gold-text` (Task 1).

- [ ] **Step 1: Write the failing test.** Append to `looks()`:

```js
const fill = w.getComputedStyle(d.documentElement).getPropertyValue('--accent').trim(), txt = w.getComputedStyle(d.documentElement).getPropertyValue('--accent-text').trim();
if (fill !== txt) { const fillRgb = 'rgb(' + fill.split(/\s+/).join(', ') + ')';
  for (const e of d.querySelectorAll('#root *')) { const s = w.getComputedStyle(e);
    if (!e.getClientRects().length || s.visibility === 'hidden' || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    if (s.color === fillRgb) throw new Error('text in the accent fill color (use the accent text shade): ' + e.textContent.trim().slice(0, 30)); } }
```

- [ ] **Step 2:** Run E2E. Expected: FAIL `text in the accent fill color` on the plan page ("Review"/"Start") and others.
- [ ] **Step 3:** Change `text-brand-gold` to `text-brand-gold-text` wherever the accent is text or an icon on a surface. Keep fills (`bg-brand-gold`), and keep borders and rings on the fill.
- [ ] **Step 4:** Run E2E and CHECK. Expected: pass.
- [ ] **Step 5:** Commit: `style: links and accent text use the readable accent shade`.

### Task 4: Mac window layout and segmented tabs

**Files:**
- Modify: `frontend/src/App.tsx` (the shell `div` at the `max-w-[1720px]` line), `Sidebar.tsx` (desktop `<aside>`), `TopBar.tsx` (`<header>`), `LearningPlanView.tsx` (`tabButton` and the `tablist` `div`), `styles.css` (`.page` / `.page-fixed` padding), `tests/e2e/driver.js`

**Interfaces:**
- Produces:
  - Desktop sidebar: `<aside data-shell="sidebar">`, full height, flush left, `bg-brand-sidebar border-r`.
  - Header: `<header data-shell="bar">`, spanning the content column, `bg-brand-bar border-b`.
  - The selected sidebar link (`aria-current="page"`) has `bg-brand-gold text-brand-ink`.
  - `shows(sel)` in driver.js is rewritten to the spec's selection rule, comparing each selected item with its unselected siblings. It passes on any one of:
    - a fill difference ≥ 1.3:1
    - a ring or border ≥ 2px at ≥ 3:1 against the background
    - a fill difference ≥ 1.1:1 plus a different `font-weight`

- [ ] **Step 1: Write the failing test.**
  - In `looks()`, exempt `nav [aria-current="page"]` and `[data-swatch]` from the one-accent-button rule (add `&& !b.matches('nav [aria-current="page"], [data-swatch]')` to its filter).
  - Rewrite `shows()` as described in Interfaces.
  - Replace `selected options show in the light theme` with this step on the plan page:

```js
await step('Mac window layout', async () => {
  const side = () => doc().querySelector('[data-shell=sidebar]').getBoundingClientRect(), bar = () => doc().querySelector('[data-shell=bar]').getBoundingClientRect();
  const check = () => { const s = side(), b = bar();
    if (s.left !== 0 || s.top !== 0 || Math.round(s.height) !== F.clientHeight) throw new Error('sidebar not flush: ' + JSON.stringify(s));
    if (Math.abs(b.left - s.right) > 1 || Math.abs(b.right - F.clientWidth) > 1 || b.top !== 0) throw new Error('top bar does not span the content column'); };
  const root = doc().documentElement, keep = root.dataset.theme;
  try { check(); F.style.width = '2200px'; await sleep(300); check();
    for (const m of ['light', 'dark']) { root.dataset.theme = m; await sleep(100); shows('[role=tab][aria-selected=true]'); }
  } finally { F.style.width = ''; root.dataset.theme = keep; await sleep(200); }
});
```

- [ ] **Step 2:** Run E2E. Expected: FAIL `sidebar not flush` (or a missing `data-shell`).
- [ ] **Step 3: Implement.**
  - Shell: `flex h-full w-full`, with no max width.
  - Sidebar: drop `m-3 mr-4 rounded-xl border`; add `h-full border-r border-brand-border bg-brand-sidebar` and `data-shell`.
  - Header: `bg-brand-bar border-b border-brand-border`, plus `data-shell`.
  - Pages center their content within their own max widths. Content that relied on the 1720px cap gets `mx-auto max-w-[1400px]` *(builder's call on the number)*.
  - Selected sidebar link: `bg-brand-gold text-brand-ink`.
  - Outline/Map: a segmented control. The track is `bg-brand-surface-light rounded-lg p-0.5`. The selected segment is `bg-brand-surface shadow-sm border border-brand-border font-semibold text-brand-text`; others are `text-brand-text-muted`.
- [ ] **Step 4:** Run E2E and CHECK. Expected: pass, with `fits()`/`sticks()` still passing.
- [ ] **Step 5:** Commit: `feat: Mac window layout and segmented Outline/Map`.

### Task 5: The Appearance pop-up

**Files:**
- Create: `frontend/src/components/Appearance.tsx`
- Modify: `TopBar.tsx`, `PublicHeader.tsx`, `SettingsView.tsx`, `tests/e2e/driver.js`
- Delete: `ThemeToggle.tsx`, once nothing imports it

**Interfaces:**
- Consumes: `getMode`/`setMode`/`getAccent`/`setAccent`/`ACCENTS` (Task 2), `[data-swatch]` (Task 4's exemption).
- Produces: `AppearanceButton: React.FC<{ variant: 'icon' | 'text' }>`.
  - `icon` is the top-bar and public-header button, with `aria-label="Appearance"`. `text` is the Settings button labeled "Change appearance".
  - It owns the open state and renders `AppearanceDialog` through `createPortal` to `document.body`.
- The dialog:
  - `role="dialog" aria-modal="true" aria-label="Appearance"`, with an overlay of `bg-black/30 backdrop-blur-md`.
  - While open, `#root` gets the `inert` attribute.
  - Focus moves to the selected mode on open and back to the opener on close.
  - Escape, a click outside, Close and Done close it.
  - Mode: a `role="radiogroup"` of two `role="radio"` preview cards (names "Light" and "Dark").
  - Accent: a `role="radiogroup"` of six `role="radio"` swatches with `data-swatch` and `aria-label` set to the color name; the chosen name is shown beside them.
  - Arrow keys move within a group.

- [ ] **Step 1: Write the failing test.**
  - Add a step after `the look survives a reload`:

```js
await step('appearance pop-up', async () => {
  const root = () => doc().documentElement, esc = () => doc().dispatchEvent(new F.contentWindow.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await click('Appearance'); const dlg = await until('dialog', () => doc().querySelector('[role=dialog][aria-label=Appearance]'));
  if (dlg.getAttribute('aria-modal') !== 'true' || !dlg.contains(doc().activeElement)) throw new Error('not a modal with focus inside');
  if (!doc().getElementById('root').hasAttribute('inert')) throw new Error('page behind is reachable');
  [...dlg.querySelectorAll('[role=radio]')].find(r => r.textContent.trim() === 'Dark').click(); await sleep(100);
  if (root().dataset.theme !== 'dark') throw new Error('Dark not applied');
  dlg.querySelector('[data-swatch][aria-label=Purple]').click(); await sleep(100);
  if (root().dataset.accent !== 'purple' || F.contentWindow.localStorage.getItem('accent') !== 'purple') throw new Error('accent not applied or saved');
  for (const m of ['light', 'dark']) { root().dataset.theme = m; await sleep(100); shows('[role=dialog] [role=radio][aria-checked=true]'); }
  esc(); await until('closed', () => !doc().querySelector('[role=dialog][aria-label=Appearance]'));
  if (doc().activeElement.getAttribute('aria-label') !== 'Appearance') throw new Error('focus not returned');
  F.contentWindow.localStorage.removeItem('theme'); F.contentWindow.localStorage.removeItem('accent'); await visit(at());
});
```

  - In `settings: theme, delete a plan`, replace `await click('light'); if (...theme !== 'light')...` with: `await click('Change appearance'); await until('dialog', () => doc().querySelector('[role=dialog]')); await click('Done');`.
- [ ] **Step 2:** Run E2E. Expected: FAIL `appearance pop-up` (timed out: button Appearance).
- [ ] **Step 3:**
  - Build `Appearance.tsx` as described in Interfaces, following the approved mockup:
    - two preview cards with small window thumbnails in that mode and the current accent
    - six swatches and the color's name
    - Close and Done
    - 14px corners
    - on phones, a sheet anchored to the bottom
  - Put `AppearanceButton variant="icon"` where `ThemeToggle` was in the top bar and public header.
  - Replace Settings' `ThemePicker` panel content with `AppearanceButton variant="text"` and the intro "Light or dark, and an accent color."
- [ ] **Step 4:** Run E2E and CHECK. Expected: pass.
- [ ] **Step 5:** Commit: `feat: Appearance pop-up with light/dark and six accents`.

### Task 6: Sweep every page, both modes, every accent

**Files:** whatever the sweep finds, plus Playwright specs if a selector moved.

- [ ] **Step 1:** Start a viewing copy of this branch (Compose project `lwa-studio-view`, port 8098) and seed a demo learner part-way through a course. This is the same approach as the redesign's sweep and seed scripts: put them in the plan workspace and give each browser profile its own temporary directory, removed on exit.
- [ ] **Step 2:** Run the headless sweep: every signed-in page (18) and signed-out page (3), at 390, 1366 and 2000px, in light and dark with the blue accent. Then every other accent, in both modes, on the dashboard and a lesson. Checks: no sideways scroll, no text under 12px, at most one accent-filled action (with the Task 4 exemptions), no card corners over 12px, no text in the accent fill color. Fix each finding at its cause.
- [ ] **Step 3:** Look by eye at the dashboard, plan, lesson, Settings, landing and the open pop-up in the built-in browser:
  - light and dark
  - the blue, orange and graphite accents
  - a phone width

  Watch for code highlighting, the route map, diagrams, the tutor chat and the blur behind the pop-up. Fix what looks wrong.
- [ ] **Step 4:** Run CHECK and E2E. Expected: pass. Commit fixes: `style: sweep fixes for the Studio look`. Stop the viewing copy and remove its images.
