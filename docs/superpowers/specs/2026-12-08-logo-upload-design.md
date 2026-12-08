# Logo upload for white-label branding

Date: 2026-12-08. Status: draft for approval.

## Intent

The admin wants to brand the app as their own (today "MindWick") by uploading a logo on Admin → Branding & Features,
instead of typing a Logo URL. The logo should show everywhere people meet the app, and the upload should feel
premium: crop, preview, a version for dark backgrounds, and a proper phone icon.

Today the logo is a typed URL shown only in the sidebar and on the sign-in screens. The page's security rules
(`img-src 'self' data: blob:`) block images from other sites, so a `https://…` logo never shows: uploading is the
only practical way to get one in.

## Goals

The logo, once uploaded and saved, appears in five places:

1. The sidebar (desktop and the phone drawer), next to the app name.
2. The sign-in, sign-up and reset screens (the branding block above the form).
3. The landing page header, which also takes the app name (it says "Learning with AI" today, whatever the branding).
4. The browser tab icon.
5. The phone home-screen icon and installed-app name (web app manifest and Apple touch icon).

Premium options, all agreed:

- **Crop and zoom** before saving: drag the image inside a square frame, zoom with a slider, with a guide circle for
  the part a phone's round icon mask keeps.
- **Live preview** of all five places, updating while cropping, before anything is saved.
- **Dark-background version** (optional): a second logo used on dark surfaces (the dark sidebar and top bar of the
  Mixed and Dark looks, and the Dark look's sign-in card and header). Without it the main logo is used everywhere.
- **Phone icon background**: None, White, Accent or a custom colour behind the logo on phone icons, with padding so
  round or squircle masks don't clip it.

## Non-goals

- A separate wide logo (wordmark) for headers.
- "Restore previous logo" (uploading the old file again does it).
- Server-side image processing, per-cohort branding, and offline caching of logo images by the service worker.
- Changing the browser chrome colour (`theme_color` stays as it is).

## Anti-goals (a failure even if it works)

- Any way for an uploaded file to run script on the app's own address.
- A phone icon that comes out clipped, blurry or on a black square.
- Any change to how the app looks for someone who never uploads a logo.
- More than three steps for the admin: choose file, adjust, Save branding.

## Constraints

- Work on branch `edits` in `~/learning-with-ai-dash`, viewed at localhost:5173 (live reload, API from the test copy
  that holds a copy of the admin's data). Nothing is pushed or deployed until the user says so.
- Code goes in the existing TypeScript server and React front end: it extends them, and adds no service, so the
  Rust-by-default rule for new code does not apply here.
- One accent-filled action in view: **Save branding** stays the only accent button in the panel; Upload, Remove and
  the background choices are quiet controls (`btn-quiet`, `seg-on` on a `bg-brand-text/[.06]` track).
- Don't touch any chart.

## Approaches considered

- **A. Resize in the browser at upload (chosen).** The page decodes the chosen file, the admin crops it, and the page
  draws fixed-size PNGs on a canvas and uploads those. The server only checks and stores PNGs of known sizes. No new
  server dependency; SVG and other formats never reach the server.
- B. Store the original and resize on the server: better control of resampling, but needs an image library (a large
  native package, or a new Rust service) for one upload control.
- C. Store the original and use it as-is: least work, but phones want fixed-size square icons (odd sizes can break
  install or look wrong), and serving uploaded SVG needs extra hardening.

## Design

### Images the browser makes

From the admin's crop (a square region of the source, possibly with empty margins when zoomed out):

| Asset       | Size    | Content                                                                 |
|-------------|---------|-------------------------------------------------------------------------|
| `logo`      | 512×512 | the crop, transparent where the source is                               |
| `logo-dark` | 512×512 | the dark version's own crop (optional)                                  |
| `favicon`   | 64×64   | the main crop, transparent                                              |
| `icon-192`  | 192×192 | phone icon: background fill, crop drawn at 80% centred (mask-safe)      |
| `icon-512`  | 512×512 | same as icon-192                                                        |

The background starts as White, the safest on phones. With "None" the phone icons are transparent and still padded. "Accent" uses the accent colour at the
time of saving (baked into the PNG); changing the accent later doesn't change the icon until the logo is saved again.

Accepted input: PNG, JPEG, WebP, GIF (first frame) and SVG, up to 10 MB. SVG is decoded through an `<img>` from a
`blob:` URL (scripts and external resources don't run there) and only its rasterised PNG is uploaded. An SVG
without a size is drawn at 512.

### Storage

New table, created by an idempotent migration in `backend/services/migrations.ts`:

```sql
CREATE TABLE IF NOT EXISTS brand_assets (
  name VARCHAR(32) PRIMARY KEY,   -- logo, logo-dark, favicon, icon-192, icon-512
  data MEDIUMBLOB NOT NULL,       -- PNG
  width INT NOT NULL, height INT NOT NULL,
  updatedAt BIGINT NOT NULL
)
```

It is in the database, so every backup and update keeps it. The phone background choice is a plain setting,
`brand_icon_bg` (`none`, `white`, `accent` or `#rrggbb`) in `app_settings`, so the panel can show it again.

The old `brand_logo_url` setting is still honoured when no logo is uploaded (back-compat for a `/path` someone set),
but the panel no longer offers the URL box. Removing the logo clears it too.

### Server

- `GET /api/branding` (public, as now) returns `{ appName, tagline, logoUrl, logoDarkUrl, iconBackground }`.
  The URLs are versioned, e.g. `/api/branding/logo.png?v=<updatedAt>`, or empty.
- `GET /api/branding/{logo,logo-dark,favicon,icon-192,icon-512}.png` (public): the stored PNG with
  `Content-Type: image/png`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`,
  and a long cache, since the URL changes with every save. 404 when missing.
- `GET /api/branding/favicon` and `GET /api/branding/apple-touch-icon` (stable addresses for `index.html`): the
  favicon or icon-192 PNG, or a 302 to `/icon.svg` when no logo is set. `Cache-Control: no-cache` with an ETag.
- `GET /api/branding/manifest.webmanifest`: today's manifest, with `name` and `short_name` set to the app name, and
  `icons` listing icon-192 and icon-512 (purpose `any`, plus `maskable` entries when a background is set), or the
  default `/icon.svg` entry when none. `Content-Type: application/manifest+json`, `no-cache`.
- `PUT /api/admin/branding/logo` (admin only): JSON with base64 PNGs `{ logo, favicon, icon192, icon512,
  logoDark?, iconBackground }`. The server checks each is a PNG (signature, IHDR) of exactly the size in the table
  and at most 1 MB, then writes all rows in one transaction. Five images at that cap stay near 7 MB as base64, under
  the 10 MB JSON limit the server applies to every route (a larger per-route limit would never be reached). Like
  the other admin routes it has no rate limit. A missing `logoDark` leaves the stored one as is; `logoDark: null`
  deletes it.
- `DELETE /api/admin/branding/logo` (admin only): deletes all five assets and `brand_logo_url`.

### Page head

`frontend/index.html` points at the server: `<link rel="icon" href="/api/branding/favicon">`,
`<link rel="apple-touch-icon" href="/api/branding/apple-touch-icon">`,
`<link rel="manifest" href="/api/branding/manifest.webmanifest">`. `public/manifest.webmanifest` goes.
After a save, the open page swaps the icon link to the new versioned favicon URL and sets
`apple-mobile-web-app-title` to the app name, so the change shows without a reload.

### Front end

- A shared `useBranding()` hook (one fetch, updated by the existing `lwa:branding-changed` event) replaces the four
  separate fetches in Sidebar, AuthLayout, LandingPage and BrandingPanel; PublicHeader uses it too.
- A `BrandLogo` component draws the logo in all on-page places: the main logo, plus the dark version when there is
  one, switched by CSS on the same selectors the theme uses (`:root[data-theme='dark']` everywhere, and
  `:root[data-theme='mixed'] [data-shell]` for the shell). Without a logo it draws today's `SiteLogoIcon`, so an
  unbranded app looks exactly as now.
- PublicHeader shows the app name and logo instead of the fixed "Learning with AI".

### The panel (Admin → Branding & Features → White-label branding)

```
App name [MindWick                    ]   Login tagline [                         ]

Logo                                          For dark backgrounds (optional)
┌────────────┐ [Upload logo] [Remove]         ┌────────────┐ [Upload] [Remove]
│   crop     │ Zoom ──●────── [Fit]           │   crop     │ Zoom ──●──────
└────────────┘                                └────────────┘
Phone icon background  ( None | White | Accent | Custom ▢ )

Preview  [sidebar] [sign-in] [landing header] [browser tab] [phone icon]

                                                              [Save branding]
```

- Choosing a file opens it in the crop frame (about 220 px). Dragging pans; the slider zooms from fit-inside to
  4×; arrow keys pan and +/− zoom when the frame has focus. A dashed circle marks the phone-safe area.
- The preview tiles redraw from the current crop: sidebar on the shell colour (using the dark version on dark
  shells), sign-in card, landing header, a browser tab with the 16 px icon and the name, and a rounded phone icon
  with its background.
- Nothing is stored until **Save branding**, which sends the logo (when changed) and then the name and tagline.
  Remove empties the frame; the deletion happens on Save. With unsaved logo changes, closing or reloading the tab
  brings up the browser's own "leave site?" prompt (my call: a careful crop is work to lose; the app has no such
  guard elsewhere, and switching admin tabs still drops an unsaved crop).
- Errors (not an image, over 10 MB, server refused) show under the logo slot in plain words.

### Tests

- A new suite in `tests/e2e/` alongside the others: an admin uploads valid PNGs and gets them back; wrong size, not a
  PNG, too large and non-admin uploads are refused; the manifest carries the name and icons; the favicon address
  redirects to `/icon.svg` with no logo and serves the PNG with one; DELETE restores the defaults; the asset
  responses carry `nosniff` and `default-src 'none'`.
- The click-through (`driver.js`) visits the Branding tab with the new panel, so the look rules check it.
- Both run before shipping, with the rest of the batch.

## Left to the builder

Resampling method for the canvas (stepwise halving for large sources is fine), the exact crop frame and tile sizes,
component and file names, and the migration's id (next in sequence, e.g. `043-brand-assets`).

Calls made in writing this up (not discussed): the five asset sizes; phone icons drawn at 80% for the mask; "Accent"
baked in at save; the default phone background is White; SVG accepted but only ever stored as PNG; the old
`brand_logo_url` honoured until a logo is uploaded; everything in the panel applies on Save branding; the browser's
leave-page prompt for unsaved logo changes.
