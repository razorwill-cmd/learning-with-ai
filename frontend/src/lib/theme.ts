// The look: light or dark, and one of six accent colors. Saved in this browser; public/theme.js applies
// the same values before first paint, so keep the defaults (light, blue) in step with it.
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
