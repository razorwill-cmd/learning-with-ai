import React, { useState, useRef, useEffect } from 'react';
import {
  DEFAULT_READING_COMFORT,
  loadReadingComfort,
  ReadingComfortPrefs,
  saveReadingComfort,
} from '../lib/readingComfort';

export const ReadingComfortMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<ReadingComfortPrefs>(() => loadReadingComfort());
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const update = (patch: Partial<ReadingComfortPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveReadingComfort(next);
  };

  const activeCount =
    (prefs.dyslexia ? 1 : 0) +
    (prefs.highContrast ? 1 : 0) +
    (prefs.fontSize !== 'md' ? 1 : 0) +
    (prefs.width !== 'normal' ? 1 : 0);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className={`btn-quiet px-3 py-1.5 ${activeCount > 0 ? 'border-brand-accent/60 text-brand-gold-text' : ''}`}
        title="Accessibility & reading comfort"
      >
        <span className="font-serif text-sm font-semibold">Aa</span>
        <span>Reading</span>
      </button>

      {open && (
        <div className="card absolute right-0 top-full z-40 mt-2 w-72 space-y-4 p-4 shadow-float">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
              Reading comfort
            </span>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => update(DEFAULT_READING_COMFORT)}
                className="text-xs text-brand-gold-text hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          {/* Font size */}
          <div>
            <p className="mb-1.5 text-xs text-brand-text-muted">Text size</p>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-brand-text/[.06] p-0.5 text-xs">
              {([['sm', 'S'], ['md', 'M'], ['lg', 'L'], ['xl', 'XL']] as const).map(([k, lbl]) => (
                <button
                  aria-pressed={prefs.fontSize === k}
                  key={k}
                  type="button"
                  onClick={() => update({ fontSize: k })}
                  className={`rounded-md py-1 font-medium transition ${
                    prefs.fontSize === k ? 'seg-on' : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Column width */}
          <div>
            <p className="mb-1.5 text-xs text-brand-text-muted">Line width</p>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-brand-text/[.06] p-0.5 text-xs">
              {([['narrow', 'Narrow'], ['normal', 'Default'], ['wide', 'Wide']] as const).map(([k, lbl]) => (
                <button
                  aria-pressed={prefs.width === k}
                  key={k}
                  type="button"
                  onClick={() => update({ width: k })}
                  className={`rounded-md py-1 font-medium transition ${
                    prefs.width === k ? 'seg-on' : 'text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2 border-t border-brand-border pt-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <div>
                <span className="font-medium text-brand-text">Dyslexia-friendly spacing</span>
                <p className="text-[11px] text-brand-text-muted">Wider letters, words &amp; line height</p>
              </div>
              <input
                type="checkbox"
                checked={prefs.dyslexia}
                onChange={e => update({ dyslexia: e.target.checked })}
                className="h-4 w-4 accent-brand-gold"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <div>
                <span className="font-medium text-brand-text">High-contrast mode</span>
                <p className="text-[11px] text-brand-text-muted">Crisper borders and brighter text</p>
              </div>
              <input
                type="checkbox"
                checked={prefs.highContrast}
                onChange={e => update({ highContrast: e.target.checked })}
                className="h-4 w-4 accent-brand-gold"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
