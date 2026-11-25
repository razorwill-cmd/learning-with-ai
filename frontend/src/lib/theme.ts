import { DefaultTheme } from '../types';

const media = window.matchMedia('(prefers-color-scheme: dark)');

export const getTheme = (): DefaultTheme => {
  try {
    const t = localStorage.getItem('theme');
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch { return 'system'; }
};

const apply = () => {
  const t = getTheme();
  document.documentElement.dataset.theme = t === 'system' ? (media.matches ? 'dark' : 'light') : t;
};

export const setTheme = (t: DefaultTheme) => {
  try { localStorage.setItem('theme', t); } catch { /* private window */ }
  apply();
  window.dispatchEvent(new Event('themechange'));
};

export const isDark = () => document.documentElement.dataset.theme !== 'light';
media.addEventListener('change', apply);
