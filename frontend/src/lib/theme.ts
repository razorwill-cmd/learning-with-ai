// The look: light, dark or mixed (a dark frame around light pages), and one of ten accent colors. Saved in this browser (and, signed in, on the account;
// see below); public/theme.js applies the browser's copy before first paint, so keep the defaults (light, blue)
// in step with it. The accent list is also in public/theme.js, backend/types.ts and backend/services/mysqlService.ts.
export const MODES = ['light', 'dark', 'mixed'] as const;
export type Mode = typeof MODES[number];
export const ACCENTS = ['blue', 'indigo', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'graphite'] as const;
export type Accent = typeof ACCENTS[number];

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private window */ } };
const changed = () => window.dispatchEvent(new Event('themechange'));

export const isMode = (m: unknown): m is Mode => (MODES as readonly unknown[]).includes(m);
export const getMode = (): Mode => { const m = read('theme'); return isMode(m) ? m : 'light'; };
export const getAccent = (): Accent => { const a = read('accent'); return (ACCENTS as readonly string[]).includes(a || '') ? (a as Accent) : 'blue'; };

export const setMode = (mode: Mode) => {
  write('theme', mode);
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', mode === 'dark' ? 'dark' : 'light'); // Mixed pages are light
  changed();
};
export const setAccent = (accent: Accent) => { write('accent', accent); document.documentElement.dataset.accent = accent; changed(); };

export const isDark = () => document.documentElement.dataset.theme === 'dark';

// Signed in, the look also belongs to the account, so it follows you to other devices. The app registers how
// to save it for the signed-in account; signed out there is no saver and a choice stays in this browser.
type Look = { defaultTheme?: Mode; accent?: Accent };
type Pending = { id: string; look: Look };
const UNSAVED = 'look-unsaved'; // a choice the account hasn't confirmed yet, kept across reloads
let saver: ((look: Look) => Promise<unknown>) | null = null;
let account: string | null = null;
let waiting: Look = {};
let timer: ReturnType<typeof setTimeout> | null = null;

const readUnsaved = (): Pending | null => { try { const p = JSON.parse(localStorage.getItem(UNSAVED) || 'null'); return p && typeof p.id === 'string' ? p : null; } catch { return null; } };
const writeUnsaved = (p: Pending | null) => { try { if (p && Object.keys(p.look).length) localStorage.setItem(UNSAVED, JSON.stringify(p)); else localStorage.removeItem(UNSAVED); } catch { /* private window */ } };

// Saves are gathered for half a second, so arrowing through the accents sends one save with the final choice.
const flush = () => {
  timer = null;
  const look = waiting, id = account;
  waiting = {};
  if (!saver || !id || !Object.keys(look).length) return;
  saver(look).then(() => {
    const left = readUnsaved();
    if (left?.id !== id) return;
    for (const k of Object.keys(look) as (keyof Look)[]) if (left.look[k] === look[k]) delete left.look[k];
    writeUnsaved(left);
  }).catch(() => undefined); // stays in UNSAVED and is saved the next time the app opens for this account
};
const queue = (look: Look) => {
  if (!saver || !account) return;
  waiting = { ...waiting, ...look };
  const before = readUnsaved();
  writeUnsaved({ id: account, look: { ...(before?.id === account ? before.look : {}), ...look } });
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 500);
};

export const saveLookWith = (save: ((look: Look) => Promise<unknown>) | null, id: string | null = null) => {
  if (timer) { clearTimeout(timer); flush(); } // a choice still waiting goes to the account it was made for
  saver = save; account = save ? id : null;
};

// A choice made in the Appearance pop-up: shown at once, then saved to the account if signed in.
export const chooseMode = (mode: Mode) => { setMode(mode); queue({ defaultTheme: mode }); };
export const chooseAccent = (accent: Accent) => { setAccent(accent); queue({ accent }); };

// On sign-in and whenever the app opens signed in: what the account saved wins over this browser, one value at a
// time, except a choice this browser made for this account that couldn't be saved last time; that is kept and saved
// now. Nothing saved yet ('system', no accent) leaves this browser's look as it is.
export const applyAccountLook = (user: { id: string; defaultTheme?: string; accent?: string | null }) => {
  const pending = readUnsaved();
  const mine = pending?.id === user.id ? pending.look : {};
  if (pending && pending.id !== user.id) writeUnsaved(null); // another account's, on a shared browser
  if (!mine.defaultTheme && isMode(user.defaultTheme)) setMode(user.defaultTheme);
  if (!mine.accent && (ACCENTS as readonly string[]).includes(user.accent || '')) setAccent(user.accent as Accent);
  if (Object.keys(mine).length && saver && account === user.id) { waiting = { ...mine, ...waiting }; flush(); }
};
