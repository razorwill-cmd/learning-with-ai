// The look: light or dark, and one of six accent colors. Saved in this browser (and, signed in, on the account;
// see below); public/theme.js applies the browser's copy before first paint, so keep the defaults (light, blue)
// in step with it.
export type Mode = 'light' | 'dark';
export const ACCENTS = ['blue', 'purple', 'pink', 'orange', 'green', 'graphite'] as const;
export type Accent = typeof ACCENTS[number];

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private window */ } };
const changed = () => window.dispatchEvent(new Event('themechange'));

export const getMode = (): Mode => (read('theme') === 'dark' ? 'dark' : 'light');
export const getAccent = (): Accent => { const a = read('accent'); return (ACCENTS as readonly string[]).includes(a || '') ? (a as Accent) : 'blue'; };

export const setMode = (mode: Mode) => {
  write('theme', mode);
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', mode);
  changed();
};
export const setAccent = (accent: Accent) => { write('accent', accent); document.documentElement.dataset.accent = accent; changed(); };

export const isDark = () => document.documentElement.dataset.theme === 'dark';

// Signed in, the look also belongs to the account, so it follows you to other devices. The app registers how
// to save it for the signed-in account; signed out there is no saver and a choice stays in this browser.
type Look = { defaultTheme?: Mode; accent?: Accent };
let saver: ((look: Look) => void) | null = null;
export const saveLookWith = (save: ((look: Look) => void) | null) => { saver = save; };

// A choice made in the Appearance pop-up: shown at once, then saved to the account if signed in.
export const chooseMode = (mode: Mode) => { setMode(mode); saver?.({ defaultTheme: mode }); };
export const chooseAccent = (accent: Accent) => { setAccent(accent); saver?.({ accent }); };

// On sign-in and whenever the app opens signed in: what the account saved wins over this browser, one value
// at a time. Nothing saved yet ('system', no accent) leaves this browser's look as it is.
export const applyAccountLook = (account: { defaultTheme?: string; accent?: string | null }) => {
  if (account.defaultTheme === 'light' || account.defaultTheme === 'dark') setMode(account.defaultTheme);
  if ((ACCENTS as readonly string[]).includes(account.accent || '')) setAccent(account.accent as Accent);
};
