# Logo Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins upload a logo on Admin → Branding & Features (crop, zoom, preview, optional dark version, phone icon background), and it shows in the sidebar, sign-in screens, landing header, browser tab and phone icon.

**Architecture:** The browser decodes and crops the file and draws fixed-size PNGs on a canvas; the server only checks PNG signature and size, stores them in a new `brand_assets` table, and serves them (plus a generated web app manifest and stable favicon/touch-icon addresses). The front end reads branding through one shared store and draws the logo through one `BrandLogo` component, which switches to the dark version with CSS.

**Tech Stack:** Express 4 + TypeScript + MySQL (backend), React + Vite + Tailwind (frontend), node:test (unit), Python e2e suites, the `driver.js` click-through.

**Spec:** `docs/superpowers/specs/2026-12-08-logo-upload-design.md`

## Global Constraints

- Branch `edits` in `~/learning-with-ai-dash`; watch the front end at localhost:5173 (dev server in `~/.local/share/learning-with-ai-dev/tools/dev`, never committed). Nothing is pushed, merged to main or deployed until the user says so.
- Test copy on port 8093 (project `lwa-dash`) holds a copy of the user's real data: never run `.superpowers/tools/e2e.sh` or `ct.sh --fresh` against it. Full suites run on project `lwa-full`, port 8097.
- Asset sizes: `logo` 512×512, `logo-dark` 512×512, `favicon` 64×64, `icon-192` 192×192, `icon-512` 512×512; each at most 1 MB (1048576 bytes). Phone icons draw the logo at 80% centred.
- Phone background values: `none`, `white`, `accent`, `#rrggbb`; default `white`; "accent" is baked in at save.
- Accepted uploads: PNG, JPEG, WebP, GIF (first frame), SVG; at most 10 MB; SVG is decoded via `<img>` from a `blob:` URL and only ever sent as PNG.
- One accent-filled action in view: **Save branding** is `btn-primary`; everything else is `btn-quiet`, `seg-on` on a `bg-brand-text/[.06]` track, or plain.
- Unbranded app (no logo) looks exactly as today. Don't touch any chart.
- Commit as razorwill@icloud.com; end commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A big phone photo** (e.g. 6000×4000 JPEG, 9 MB): decodes, crops and saves without the tab hanging, and the 512 logo isn't jagged (downscale in halving steps). → Task 7 click-through uploads a 4000×3000 canvas image and expects the preview within 10 s.
2. **A wide wordmark** (1200×300): at the starting zoom the whole wordmark is visible, centred, not cropped. → Task 5 test `wide image fits inside the square`.
3. **An SVG with only a `viewBox`** (no width/height): still loads, drawn at 512. → Task 7 click-through uploads one.
4. **Saving only the name or tagline**: must not drop the stored logo or an old `/path` logo URL. → Task 2 e2e `name-only save keeps the logo`.
5. **A dark version with no main logo**: can't happen; the dark slot is disabled until a main logo exists, and removing the main logo clears the dark one. → Task 6 check and Task 7 click-through.

---

### Task 1: PNG checks and manifest builder (server, pure)

**Files:**
- Create: `backend/services/brandAssets.ts`
- Test: `backend/services/brandAssets.test.ts`

**Interfaces:**
- Produces (all exported from `backend/services/brandAssets.ts`):
  - `ASSET_SIZES = { logo: 512, 'logo-dark': 512, favicon: 64, 'icon-192': 192, 'icon-512': 512 } as const`
  - `type AssetName = keyof typeof ASSET_SIZES`
  - `type IconBackground = 'none' | 'white' | 'accent' | `#${string}``
  - `MAX_ASSET_BYTES = 1048576`
  - `class AssetError extends Error { status = 400 }`
  - `pngSize(buf: Buffer): { width: number; height: number } | null`
  - `decodeAsset(name: AssetName, value: unknown): Buffer` (throws `AssetError`)
  - `parseIconBackground(raw: unknown): IconBackground` (throws `AssetError`)
  - `assetUrl(name: AssetName, version: number): string` → `/api/branding/<name>.png?v=<version>`
  - `buildManifest(appName: string, versions: Partial<Record<AssetName, number>>, bg: IconBackground): Record<string, unknown>`

- [ ] **Step 1: Install the backend's packages once** (not committed; `node_modules` is ignored)

Run: `cd ~/learning-with-ai-dash && docker run --rm --user $(id -u):$(id -g) -e HOME=/tmp -v "$PWD/backend":/app -w /app node:22-bookworm-slim npm ci --no-audit --no-fund`
Expected: `added … packages`

- [ ] **Step 2: Write the failing tests** in `backend/services/brandAssets.test.ts` (header comment with the run command, as in `inboxRules.test.ts`)

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AssetError, MAX_ASSET_BYTES, assetUrl, buildManifest, decodeAsset, parseIconBackground, pngSize } from './brandAssets';

// Signature + IHDR header only: all the server reads.
const png = (w: number, h: number, pad = 0) => {
  const b = Buffer.alloc(33 + pad);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
const b64 = (b: Buffer) => 'data:image/png;base64,' + b.toString('base64');

test('pngSize reads the IHDR size and refuses anything else', () => {
  assert.deepEqual(pngSize(png(512, 512)), { width: 512, height: 512 });
  assert.equal(pngSize(Buffer.from('GIF89a................................')), null);
  assert.equal(pngSize(png(512, 512).subarray(0, 20)), null);
});

test('decodeAsset takes data URLs or bare base64 of the exact size', () => {
  assert.equal(decodeAsset('icon-192', b64(png(192, 192))).length, 33);
  assert.equal(decodeAsset('favicon', png(64, 64).toString('base64')).length, 33);
  assert.throws(() => decodeAsset('icon-192', b64(png(64, 64))), (e: unknown) => e instanceof AssetError && /192×192/.test(e.message));
  assert.throws(() => decodeAsset('logo', b64(Buffer.from('GIF89a'))), /isn’t a PNG/);
  assert.throws(() => decodeAsset('logo', b64(png(512, 512, MAX_ASSET_BYTES))), /over 1 MB/);
  assert.throws(() => decodeAsset('logo', undefined), /missing/);
});

test('parseIconBackground', () => {
  assert.equal(parseIconBackground('white'), 'white');
  assert.equal(parseIconBackground('#AbCdEf'), '#abcdef');
  assert.throws(() => parseIconBackground('purple'), AssetError);
  assert.throws(() => parseIconBackground('#abc'), AssetError);
});

test('buildManifest: default icon without a logo, versioned PNGs with one', () => {
  const plain = buildManifest('MindWick', {}, 'white') as any;
  assert.equal(plain.name, 'MindWick'); assert.equal(plain.short_name, 'MindWick'); assert.equal(plain.display, 'standalone');
  assert.deepEqual(plain.icons, [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]);
  const v = { 'icon-192': 5, 'icon-512': 6 };
  const branded = buildManifest('MindWick', v, 'white') as any;
  assert.deepEqual(branded.icons.map((i: any) => `${i.src} ${i.sizes} ${i.purpose}`), [
    `${assetUrl('icon-192', 5)} 192x192 any`, `${assetUrl('icon-512', 6)} 512x512 any`,
    `${assetUrl('icon-192', 5)} 192x192 maskable`, `${assetUrl('icon-512', 6)} 512x512 maskable`,
  ]);
  assert.equal((buildManifest('MindWick', v, 'none') as any).icons.length, 2);
});
```

- [ ] **Step 3: Run to see them fail**

Run: `docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/brandAssets.test.ts`
Expected: FAIL, cannot find module `./brandAssets`

- [ ] **Step 4: Implement the pure exports in `backend/services/brandAssets.ts`**

Messages, verbatim: `The ${name} image is missing.`, `The ${name} image is over 1 MB.`, `The ${name} image isn’t a PNG.`, `The ${name} image must be ${n}×${n} pixels.`, `Choose a phone icon background: none, white, accent or a colour like #1a2b3c.` Manifest keeps today's fields from `frontend/public/manifest.webmanifest` (description, `start_url` and `scope` `/`, `display` `standalone`, `background_color` and `theme_color` `#1e1f22`); `maskable` entries only when `bg !== 'none'`; the PNG entries only when both icon versions exist.

- [ ] **Step 5: Run to see them pass** (same command). Expected: 4 tests pass.

- [ ] **Step 6: Commit** — `git add backend/services/brandAssets.ts backend/services/brandAssets.test.ts && git commit -m "Logo upload: PNG checks and manifest builder"`

---

### Task 2: Storage, migration and branding API (server)

**Files:**
- Modify: `backend/services/brandAssets.ts` (DB functions)
- Modify: `backend/services/migrations.ts` (append `043-brand-assets`)
- Modify: `backend/services/settings.ts:66-113` (branding read/write)
- Create: `backend/routes/branding.ts`
- Modify: `backend/routes/admin.ts:58-61` (move the two branding routes out; drop now-unused imports)
- Modify: `backend/server.ts:71` (mount after `mountAdminAndAiRoutes(app)`, so the demo-mode guard on `/api/admin` runs first)
- Test: `tests/e2e/branding-logo.py`; Modify: `tests/e2e/run.sh:30`, `tests/e2e/new-features.py:177`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `assetVersions(): Promise<Partial<Record<AssetName, number>>>` (updatedAt per stored asset)
  - `readAsset(name: AssetName): Promise<{ data: Buffer; updatedAt: number } | null>`
  - `saveAssets(assets: Partial<Record<AssetName, Buffer | null>>, bg: IconBackground): Promise<void>` (one transaction; `null` deletes; also upserts `app_settings.brand_icon_bg`)
  - `deleteAllAssets(): Promise<void>` (also deletes settings `brand_logo_url`, `brand_icon_bg`)
  - `BrandingConfig = { appName: string; tagline: string; logoUrl: string; logoDarkUrl: string; iconBackground: IconBackground }`
  - HTTP:
    - `GET /api/branding` → `BrandingConfig`
    - `PUT /api/admin/branding` `{ appName, tagline, logoUrl? }` → `BrandingConfig`
    - `PUT /api/admin/branding/logo` `{ logo, favicon, icon192, icon512, logoDark?: string | null, iconBackground }` → `BrandingConfig`
    - `DELETE /api/admin/branding/logo` → `BrandingConfig`
    - `GET /api/branding/{logo,logo-dark,favicon,icon-192,icon-512}.png`
    - `GET /api/branding/favicon`, `GET /api/branding/apple-touch-icon`
    - `GET /api/branding/manifest.webmanifest`

- [ ] **Step 1: Write the failing e2e suite** `tests/e2e/branding-logo.py`, shaped like `new-features.py` (its `req`/`check` helpers; a no-redirect opener for 302s; sign in as `ADMIN_EMAIL`/`ADMIN_PASS`, default `setup@example.com`/`setup-password-1`; register one learner `logo-learner-<time>@example.invalid`; end with `print(f'BRANDING-LOGO FAILED {failed}')` and the same exit). Fake PNGs are the 33-byte header from Task 1. Checks, in order:
  1. No logo: `/api/branding/favicon` → 302, `Location` `/icon.svg`; manifest `icons[0].src == '/icon.svg'` and `name` equals `GET /api/branding` `appName`.
  2. `PUT /api/admin/branding/logo` signed out → 401; as the learner → 403.
  3. `icon192` of 64×64 → 400 with `192×192` in the message; `logo` = `GIF89a` → 400 `isn’t a PNG`; `logo` of 512×512 padded past 1 MB → 400 `over 1 MB`; `iconBackground: 'purple'` → 400.
  4. Valid upload (bg `white`, no `logoDark`) → 200; `logoUrl` matches `^/api/branding/logo\.png\?v=\d+$`; `logoDarkUrl == ''`; `iconBackground == 'white'`.
  5. `GET logoUrl` → 200, `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, CSP `default-src 'none'`, body equals the uploaded bytes.
  6. `/api/branding/favicon` → 200 PNG with an `ETag`; again with `If-None-Match` → 304.
  7. Manifest lists `icon-192` and `icon-512`, `any` and `maskable`.
  8. Name-only save keeps the logo: `PUT /api/admin/branding {appName, tagline}` → `logoUrl` unchanged.
  9. Second upload → `logoUrl` `v` changes. With `logoDark` → `logoDarkUrl` non-empty; with `logoDark: null` → `''`; bg `none` → manifest has no `maskable`.
  10. `DELETE /api/admin/branding/logo` → `logoUrl == ''`; favicon 302 again; the old logo URL → 404; `/api/branding/nope.png` → 404.
- Also change `new-features.py:177` to `GET /api/branding/manifest.webmanifest`, and add after `run.sh:30`: `BASE=$base python3 -I tests/e2e/branding-logo.py | tee -a "$prof/sec"`.

- [ ] **Step 2: Create the local API test runner** `.superpowers/tools/logo-api.sh` (ignored by git, never committed). It brings up project `lwa-full` on port 8097 with `--build` (as `ct.sh` does, with its own throwaway secrets), runs `tests/e2e/setup.py` with the setup code from the backend log, runs `branding-logo.py` and `new-features.py`, prints their `FAILED` lines, and stops the copy with `down -v`.

- [ ] **Step 3: Run it to see the suite fail**

Run: `.superpowers/tools/logo-api.sh`
Expected: `BRANDING-LOGO FAILED` above 0 (404s on the new routes)

- [ ] **Step 4: Implement**
  - Migration `{ id: '043-brand-assets', up }`: the `CREATE TABLE IF NOT EXISTS brand_assets` from the spec.
  - The DB functions in `brandAssets.ts` (import only `pool` from `./database`, so `settings.ts` can import this file without a cycle).
  - `settings.ts`: `getBranding()` builds the URLs from `assetVersions()`. The dark URL counts only when a main logo exists. Without an uploaded logo, the legacy `brand_logo_url` (via `safeLogoUrl`) is used. `brand_icon_bg` is read through `parseIconBackground`, with `white` when missing or bad. `setBranding()` writes `brand_logo_url` only when `input.logoUrl` is a string, and returns `getBranding()`.
  - `routes/branding.ts`: `export const mountBrandingRoutes = (app: express.Express) => …`.
    - Register `favicon`, `apple-touch-icon` and `manifest.webmanifest` before `/api/branding/:file`. `:file` must match `^(logo|logo-dark|favicon|icon-192|icon-512)\.png$`, else 404.
    - Asset responses: `image/png`, `nosniff`, `Content-Security-Policy: default-src 'none'`, `Cache-Control: public, max-age=31536000, immutable`.
    - Favicon and touch icon: `Cache-Control: no-cache`, `ETag: "<updatedAt>"`, 304 on match, or a 302 to `/icon.svg` when the asset is missing.
    - Manifest: `application/manifest+json`, `no-cache`.
    - Upload: `decodeAsset` for logo, favicon, icon-192 and icon-512; `logoDark` undefined leaves the stored one, `null` deletes it, a string is decoded as `logo-dark`. An `AssetError` returns `res.status(400).json({ message })`. The admin routes use `authMiddleware, adminMiddleware` from `./shared`.

- [ ] **Step 5: Run to see it pass**

Run: `.superpowers/tools/logo-api.sh` and the Task 1 unit command
Expected: `BRANDING-LOGO FAILED 0`, `NEW-FEATURES FAILED 0`, unit tests pass

- [ ] **Step 6: Type-check the backend**

Run: `docker run --rm --user $(id -u):$(id -g) -e HOME=/tmp -v "$PWD/backend":/app -w /app node:22-bookworm-slim npx tsc --noEmit -p .`
Expected: no output

- [ ] **Step 7: Rebuild the 8093 test copy's backend** so localhost:5173 sees the new routes (migration 043 runs on the copy of the user's data)

Run: `(. .superpowers/tools/ct.env; export LWA_TEST_PORT=8093 COMPOSE_PROFILES=; docker compose -p lwa-dash -f compose.yaml -f tests/e2e/compose.test.yaml up -d --build --no-deps backend)`, then `curl -s http://127.0.0.1:5173/api/branding`
Expected: JSON with `logoDarkUrl` and `iconBackground` keys

- [ ] **Step 8: Commit** — the server files, the two suites and `run.sh`: `git commit -m "Logo upload: storage, migration and branding API"`

---

### Task 3: Page head points at the server

**Files:**
- Modify: `frontend/index.html:12-14`
- Delete: `frontend/public/manifest.webmanifest`
- Modify: `frontend/public/sw.js:39` (drop `/manifest.webmanifest` from the static list)

- [ ] **Step 1: Change the three links** to `/api/branding/favicon` (no `type`), `/api/branding/apple-touch-icon` and `/api/branding/manifest.webmanifest`; delete the static manifest; update `sw.js`.

- [ ] **Step 2: Check through the dev server**

Run: `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://127.0.0.1:5173/api/branding/favicon; curl -s http://127.0.0.1:5173/api/branding/manifest.webmanifest | head -c 120; curl -s http://127.0.0.1:5173/ | grep -c '/api/branding/'`
Expected: `302 …/icon.svg`, JSON starting with `{"name":"MindWick"`, `3`

- [ ] **Step 3: Commit** — `git commit -m "Logo upload: favicon, touch icon and manifest come from the server"`

---

### Task 4: One branding store and `BrandLogo` everywhere (front end)

**Files:**
- Modify: `frontend/src/services/db.ts:860-870`
- Create: `frontend/src/hooks/useBranding.ts`
- Create: `frontend/src/components/BrandLogo.tsx`
- Modify: `frontend/src/styles.css` (two rules, next to `.sheen`)
- Modify: `frontend/src/components/Sidebar.tsx:101-132, 311-316, 430-434`, `AuthLayout.tsx:5-24`, `PublicHeader.tsx:10-12`, `LandingPage.tsx:255-263`

**Interfaces:**
- Consumes: Task 2 HTTP shapes. `IconBackground` is imported as a type from `frontend/src/lib/logoGeometry.ts` (Task 5). In this task, declare it in `logoGeometry.ts` as just that type export, so Task 5 extends the file.
- Produces:
  - `db.BrandingConfig` (the Task 2 shape)
  - `db.getBranding()`, with defaults `{ appName: 'Learning with AI', tagline: '', logoUrl: '', logoDarkUrl: '', iconBackground: 'white' }`
  - `db.saveBranding(input: { appName: string; tagline: string })`
  - `db.saveBrandLogo(input: BrandLogoUpload): Promise<BrandingConfig>`, where `BrandLogoUpload = { logo: string; favicon: string; icon192: string; icon512: string; logoDark?: string | null; iconBackground: IconBackground }`
  - `db.deleteBrandLogo(): Promise<BrandingConfig>`
  - `useBranding(): db.BrandingConfig`: a module-level store fetched once and updated by the `lwa:branding-changed` event (detail = new config). On every change it:
    - calls `setAppName(appName)` from `hooks/usePageTitle`;
    - sets `link[rel=icon]` href. When `logoUrl` matches `^/api/branding/logo\.png\?v=(\d+)$` (all five assets share one `updatedAt`), the href is `/api/branding/favicon.png?v=<that number>`; otherwise, with no logo or a legacy `/path` logo, it's `/api/branding/favicon`;
    - sets `meta[name=apple-mobile-web-app-title]` content to `appName`.
  - `<BrandLogo branding={b} className="h-8 w-8 rounded-lg" />` renders, in order:
    - `<img class="brand-logo-light …">`, plus `<img class="brand-logo-dark …">` when `logoDarkUrl` is set, both `alt=""` and `object-contain`;
    - or `<SiteLogoIcon className={className + ' text-brand-gold'} />` when there's no logo.

- [ ] **Step 1: Implement** the db changes, the hook, `BrandLogo` and the CSS:

```css
.brand-logo-dark { display: none; }
:root[data-theme='dark'] .brand-logo-dark, :root[data-theme='mixed'] [data-shell] .brand-logo-dark { display: inline-block; }
:root[data-theme='dark'] .brand-logo-light.has-dark, :root[data-theme='mixed'] [data-shell] .brand-logo-light.has-dark { display: none; }
```

(`has-dark` goes on the light image only when a dark one exists.) Replace the four fetches and the five logo spots with `useBranding()` and `BrandLogo`. PublicHeader shows `branding.appName` instead of the fixed text.

- [ ] **Step 2: Type-check**

Run: `docker run --rm --user $(id -u):$(id -g) -e HOME=/tmp -v "$PWD/frontend":/app -w /app node:22 npx tsc --noEmit -p .`
Expected: no output

- [ ] **Step 3: Check on 5173 with no logo** (the copy has none): the sidebar and landing header show the default icon and "MindWick", and the tab title ends in "MindWick".

Run in the pane: `document.querySelector('[data-shell=public] span, [data-shell=sidebar] a span')?.textContent` and `document.querySelector('link[rel=icon]').href`
Expected: `MindWick`, and an href ending `/api/branding/favicon`

- [ ] **Step 4: Commit** — `git commit -m "Logo upload: one branding store; BrandLogo in sidebar, sign-in and landing header"`

---

### Task 5: Crop maths and image drawing (front end)

**Files:**
- Modify: `frontend/src/lib/logoGeometry.ts` (pure, no imports, no DOM)
- Create: `frontend/src/lib/logoImage.ts` (DOM)
- Test: `frontend/tests/logoGeometry.test.ts` (outside `src`, so the app's `tsc` doesn't see `node:test`)

**Interfaces:**
- Produces in `logoGeometry.ts`:
  - `type IconBackground` (as in Task 4)
  - `interface Size { w: number; h: number }`, `interface Crop { zoom: number; cx: number; cy: number }`, `interface Rect { x: number; y: number; w: number; h: number }`
  - `MIN_ZOOM = 1`, `MAX_ZOOM = 4`, `ICON_INSET = 0.8`
  - `fitCrop(src: Size): Crop`, giving `{ zoom: 1, cx: w/2, cy: h/2 }`
  - `clampCrop(src: Size, c: Crop): Crop`: zoom clamped to [1, 4], `cx` to [0, w], `cy` to [0, h]
  - `placement(src: Size, c: Crop, size: number): Rect`, with `s = c.zoom * size / max(w, h)` → `{ x: size/2 - cx*s, y: size/2 - cy*s, w: w*s, h: h*s }`
  - `panBy(src: Size, c: Crop, dx: number, dy: number, frame: number): Crop`: the image follows the pointer, `cx - dx / s(frame)`, then clamped
  - `iconRect(size: number): Rect`, the 80% centred square
  - `rgbTripletToHex(triplet: string): string`
  - `backgroundFill(bg: IconBackground, accentTriplet: string): string | null`
- Produces in `logoImage.ts`:
  - `MAX_SOURCE_BYTES = 10 * 1024 * 1024`
  - `ACCEPTED = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'`
  - `interface LoadedImage { image: CanvasImageSource; size: Size }`
  - `loadImage(file: Blob): Promise<LoadedImage>`, rejecting with `That file is over 10 MB.` or `That file isn’t an image this browser can read.`
  - `renderLogo(src: LoadedImage, c: Crop, size: number): HTMLCanvasElement`: transparent background; scales down in halving steps when the source is over 2× the target
  - `renderIcon(logo: HTMLCanvasElement, size: number, fill: string | null): HTMLCanvasElement`
  - `accentTriplet(): string`, the `--accent` value from `document.documentElement`
  - `toPng(c: HTMLCanvasElement): string`, a data URL

- [ ] **Step 1: Write the failing tests** in `frontend/tests/logoGeometry.test.ts`

```ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundFill, clampCrop, fitCrop, iconRect, panBy, placement, rgbTripletToHex } from '../src/lib/logoGeometry.ts';

test('wide image fits inside the square, centred', () => {
  assert.deepEqual(placement({ w: 1200, h: 300 }, fitCrop({ w: 1200, h: 300 }), 512), { x: 0, y: 192, w: 512, h: 128 });
});
test('zoom 2 on a square image doubles it around the centre', () => {
  assert.deepEqual(placement({ w: 400, h: 400 }, { zoom: 2, cx: 200, cy: 200 }, 512), { x: -256, y: -256, w: 1024, h: 1024 });
});
test('clampCrop keeps zoom in 1..4 and the centre on the image', () => {
  const s = { w: 400, h: 300 };
  assert.deepEqual(clampCrop(s, { zoom: 9, cx: -10, cy: 500 }), { zoom: 4, cx: 0, cy: 300 });
  assert.equal(clampCrop(s, { zoom: 0.5, cx: 1, cy: 1 }).zoom, 1);
});
test('panBy moves the image with the pointer', () => {
  assert.equal(panBy({ w: 400, h: 400 }, fitCrop({ w: 400, h: 400 }), 50, 0, 200).cx, 100);
});
test('phone icon inset and colours', () => {
  assert.deepEqual(iconRect(192), { x: 19.2, y: 19.2, w: 153.6, h: 153.6 });
  assert.equal(rgbTripletToHex('9 117 227'), '#0975e3');
  assert.equal(backgroundFill('none', ''), null);
  assert.equal(backgroundFill('white', ''), '#ffffff');
  assert.equal(backgroundFill('accent', '0 113 237'), '#0071ed');
  assert.equal(backgroundFill('#AbCdEf', ''), '#abcdef');
});
```

- [ ] **Step 2: Run to see them fail**

Run: `docker run --rm -v "$PWD/frontend":/app -w /app node:22 node --experimental-strip-types --test tests/logoGeometry.test.ts`
Expected: FAIL (exports missing)

- [ ] **Step 3: Implement** `logoGeometry.ts`, then `logoImage.ts` (SVG: an `Image` from `URL.createObjectURL`, size from `naturalWidth/Height` or 512×512 when 0; others: `createImageBitmap`, falling back to `Image`; GIF draws its first frame).

- [ ] **Step 4: Run to see them pass** (same command; expected 5 pass) and type-check as in Task 4 Step 2.

- [ ] **Step 5: Commit** — `git commit -m "Logo upload: crop maths and canvas drawing"`

---

### Task 6: The branding panel (front end)

**Files:**
- Create: `frontend/src/components/branding/LogoCropper.tsx`, `frontend/src/components/branding/BrandPreview.tsx`
- Modify (rewrite): `frontend/src/components/BrandingPanel.tsx`
- Modify: `docs/MANUAL.md:518`

**Interfaces:**
- Consumes: Tasks 4 and 5.
- Produces:
  - `<LogoCropper source={LoadedImage} crop={Crop} onChange={(c: Crop) => void} label="Logo" />`:
    - a 220 px frame drawn with `renderLogo` at device pixel ratio, on a checkerboard;
    - a dashed circle over the middle 80%;
    - pointer drag calls `panBy`;
    - a slider, `<input type="range" min=1 max=4 step=0.01 aria-label="Logo zoom">`;
    - a **Fit** button (`btn-quiet`) that calls `fitCrop`;
    - the frame has `tabIndex=0` and `aria-label="Logo crop: arrow keys move, plus and minus zoom"`; arrows move 10 frame-px and `+`/`-` change zoom by 0.1.
  - `<BrandPreview appName logo logoDark favicon phoneIcon />` (data URLs or null) renders `data-preview` tiles:
    - sidebar, on the shell's dark colour, using `logoDark` or `logo`;
    - sign-in card;
    - landing header;
    - a browser tab with a 16 px favicon and the name;
    - a phone icon in a 60 px rounded square, or the default `/icon.svg` when null.

- [ ] **Step 1: Rewrite `BrandingPanel`.**
  - **Fields:** app name and tagline stay. The Logo URL box goes.
  - **Two slots**, each `{ source: LoadedImage | null; crop: Crop; removed: boolean; error: string }`:
    - On load, the stored `logoUrl` and `logoDarkUrl` are fetched (same origin) into the slots with `fitCrop`, so changing only the background or the dark slot can redraw every asset.
    - Each slot has a hidden `<input type="file" accept={ACCEPTED} data-slot="logo|logo-dark">`, behind **Upload logo** / **Upload** and **Remove** (`btn-quiet`).
    - The dark slot is disabled while the main slot has no source. Removing the main logo clears the dark one.
  - **Phone icon background:** buttons None / White / Accent / Custom with `aria-pressed` and `seg-on`; Custom shows `<input type="color" aria-label="Custom colour">`.
  - **Outputs:** while either slot or the background changes, redraw logo 512, favicon 64, logo-dark 512, and icon 192/512 via `renderIcon(logo512, n, backgroundFill(bg, accentTriplet()))`. They feed `BrandPreview`.
  - **Save branding:**
    - if the main slot was removed, `deleteBrandLogo()`;
    - else, if anything about the logo changed, `saveBrandLogo({ …, logoDark: dark source ? toPng : dark.removed ? null : undefined })`;
    - then `saveBranding({ appName, tagline })`;
    - then dispatch `lwa:branding-changed` with the final config, and `notify('Branding saved.')`.
  - **Errors** show under their slot.
  - **`beforeunload`** prompt while the logo is unsaved.
  - **Manual line:** "Customize **App name**, upload a **Logo** (crop, zoom, optional dark-background version, phone icon background, live preview of every place it appears), and **Login tagline** → **Save branding**."

- [ ] **Step 2: Type-check** (Task 4 Step 2 command). Expected: no output.

- [ ] **Step 3: Check on 5173.** The user signs in as admin in the browser pane (the copy has only their accounts). Then, under Admin → Branding & Features:
  - Upload `docs/logo.svg`: the crop frame and five preview tiles appear.
  - Change the background to Accent: the phone tile changes.
  - Upload a dark version.
  - **Save branding:** the sidebar logo changes, and the tab icon changes without a reload.
  - Reload: the panel shows the saved logo.
  - **Remove → Save:** the defaults are back.
  - Only Save branding is accent-filled.

Expected: each as described; `curl -s http://127.0.0.1:8093/api/branding` shows the logo URLs between Save and Remove.

- [ ] **Step 4: Commit** — `git commit -m "Logo upload: branding panel with crop, preview, dark version and phone background"`

---

### Task 7: Click-through step and full suites

**Files:**
- Modify: `tests/e2e/driver.js` (new step after `'admin: who can sign up'`)

- [ ] **Step 1: Add step `'admin: branding logo upload'`:**
  - `visit('/admin')`, `settingsTab('Branding & Features')`, `see('White-label branding')`.
  - Make a 4000×3000 PNG on a canvas in the page. Put it on `input[data-slot=logo]` through `DataTransfer` plus a `change` event. Wait until `[data-preview] img` count ≥ 5; `until` waits 10 s.
  - Then an SVG blob with only a `viewBox`, in the same way; the preview appears.
  - Check `input[data-slot=logo-dark]` is enabled and that removing the main logo disables it.
  - Upload again, `click('Save branding')`, then wait for `[data-shell=sidebar] img[src^="/api/branding/logo.png?v="]` and `link[rel=icon]` href containing `/api/branding/favicon.png?v=`.
  - Finally `click('Remove')`, `click('Save branding')`, and wait until the sidebar has no `img`, so later steps see the default.
  - `looks()` runs after the step as usual, which checks the one-accent rule and contrast on the panel.

- [ ] **Step 2: Check syntax** — `docker run --rm -v "$PWD/tests/e2e":/e:ro node:22 node --check /e/driver.js`. Expected: no output.

- [ ] **Step 3: Run every suite on a separate copy** (never on 8093). Run in the background:

```bash
TMPDIR=/home/william/.cache/learning-with-ai-tests LWA_TEST_PROJECT=lwa-full LWA_TEST_PORT=8097 CHROME=brave-browser tests/e2e/run.sh > .superpowers/tools/full.log 2>&1
```

Expected: exit 0; `BRANDING-LOGO FAILED 0`, `NEW-FEATURES FAILED 0`, no `FAIL` lines in the click-through, including the new step.

- [ ] **Step 4: Lint, types and ShellCheck**

Run: `docker run --rm --user $(id -u):$(id -g) -e HOME=/tmp -v "$PWD":/app -w /app node:22 sh -c 'npm ci --no-audit --no-fund >/dev/null && npm run check'`
Expected: exit 0

- [ ] **Step 5: Commit** — `git commit -m "Logo upload: click-through step"`. Stop the `lwa-full` copy (`docker compose -p lwa-full -f compose.yaml -f tests/e2e/compose.test.yaml down -v`). Don't push.
