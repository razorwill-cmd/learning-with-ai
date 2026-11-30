import React, { useEffect, useState } from 'react';
import { getTheme, isDark, setTheme } from '../lib/theme';
import { SunIcon } from './icons/SunIcon';
import { MoonIcon } from './icons/MoonIcon';

export const ThemeToggle: React.FC = () => {
  const [dark, setDark] = useState(isDark());
  useEffect(() => {
    const sync = () => setDark(isDark());
    window.addEventListener('themechange', sync);
    return () => window.removeEventListener('themechange', sync);
  }, []);
  return (
    <button className="icon-btn" onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={dark ? 'Use light theme' : 'Use dark theme'}>
      {dark ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
    </button>
  );
};

export const ThemePicker: React.FC = () => {
  const [value, setValue] = useState(getTheme());
  useEffect(() => {
    const sync = () => setValue(getTheme());
    window.addEventListener('themechange', sync);
    return () => window.removeEventListener('themechange', sync);
  }, []);
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-xl border border-brand-border bg-brand-well p-1">
      {(['system', 'light', 'dark'] as const).map(t => (
        <button key={t} role="radio" aria-checked={value === t} onClick={() => setTheme(t)}
          className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${value === t ? 'bg-brand-surface-light text-brand-text' : 'text-brand-text-muted hover:text-brand-text'}`}>{t}</button>
      ))}
    </div>
  );
};
