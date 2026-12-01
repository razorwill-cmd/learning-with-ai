# Mixed look and four more accents

Approved 2026-12-01: "add more accents colors and can you make a bi-dark-light theme", then "Mixed" (from a mockup of the Appearance pop-up showing Mixed and Auto, and the accents Indigo, Red, Yellow and Teal). Same process: failing click-through checks first, the code, a fresh review, then merge, push and update the running app.

## I. What changes
- I1. **Mixed** (`data-theme="mixed"`): the app's frame is dark and the pages are light. The frame is the sidebar, the top bar, the phone menu drawer and the signed-out header (everything marked `data-shell`), plus the menus that open from it. Lessons, cards and dialogs opened from the page stay light. The frame uses the accent's dark shades, so buttons and selected items there read well.
- I2. Mixed is saved like Light and Dark: in this browser (applied before first paint by `public/theme.js`) and on the account (`defaultTheme: 'mixed'`), so it follows you to other devices. Backups carry it.
- I3. The Appearance pop-up offers **Light, Dark, Mixed** in one row. Mixed's thumbnail has a dark sidebar and top strip around a light page.
- I4. **Ten accents** in spectrum order: Blue, Indigo, Purple, Pink, Red, Orange, Yellow, Green, Teal, Graphite. Each new one has light and dark shades, and every pair the click-through checks passes 4.5:1 (computed before writing):

  | accent | light fill / hover / text on fill / text shade | dark fill / hover / text on fill / text shade |
  |---|---|---|
  | indigo | 88 86 214 / 79 77 193 / white / 84 83 205 | 94 92 230 / 82 80 206 / white / 168 166 243 |
  | red | 215 40 40 / 194 36 36 / white / 187 35 35 | 255 69 58 / 255 88 78 / dark / 255 127 119 |
  | yellow | 240 190 0 / 216 171 0 / dark / 134 106 0 | 255 214 10 / 255 218 34 / dark / 255 214 10 |
  | teal | 0 128 145 / 0 115 131 / white / 0 104 119 | 64 200 224 / 83 206 227 / dark / 64 200 224 |

  The accent list lives in four places that must match: `frontend/src/lib/theme.ts`, `frontend/public/theme.js`, `backend/types.ts` with `backend/services/mysqlService.ts`, and the click-through.
- I5. All ten swatches fit the pop-up on a 390 px phone.

## Rulings
- Auto (follow the device) was offered and not chosen; it isn't built.
- Review fixes: code numbers, types and built-ins use the deep shade on every light background (Light and Mixed pages, and the printable book in any look; the book's was wrong in Dark before this change too). Answer buttons in quizzes, Review and exercises hover in neutral grey, so the red accent never looks like a wrong answer. Mixed is described for screen readers ("a dark sidebar and top bar, with light pages").
- Not changed: yellow's fill is faint as a progress stroke on white (1.74:1), as orange and green already are; progress always has its number or count beside it, and a yellow deep enough for 3:1 would read as ochre. In Mixed the swatches show the page's shade of each accent, not the frame's. Importing a backup that says "mixed" is checked by reading (the import accepts light, dark and mixed).

