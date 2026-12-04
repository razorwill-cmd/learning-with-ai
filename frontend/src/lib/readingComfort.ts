export interface ReadingComfortPrefs {
  dyslexia: boolean;
  highContrast: boolean;
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  width: 'narrow' | 'normal' | 'wide';
}

const KEY = 'lwa:reading-comfort';

export const DEFAULT_READING_COMFORT: ReadingComfortPrefs = {
  dyslexia: false,
  highContrast: false,
  fontSize: 'md',
  width: 'normal',
};

export const loadReadingComfort = (): ReadingComfortPrefs => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      dyslexia: Boolean(raw.dyslexia),
      highContrast: Boolean(raw.highContrast),
      fontSize: ['sm', 'md', 'lg', 'xl'].includes(raw.fontSize) ? raw.fontSize : 'md',
      width: ['narrow', 'normal', 'wide'].includes(raw.width) ? raw.width : 'normal',
    };
  } catch {
    return { ...DEFAULT_READING_COMFORT };
  }
};

export const applyReadingComfort = (prefs: ReadingComfortPrefs = loadReadingComfort()) => {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  el.classList.toggle('lwa-dyslexia', prefs.dyslexia);
  el.classList.toggle('lwa-high-contrast', prefs.highContrast);
  el.dataset.fontSize = prefs.fontSize;
  el.dataset.readWidth = prefs.width;
};

export const saveReadingComfort = (next: ReadingComfortPrefs) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* ignore */ }
  applyReadingComfort(next);
};
