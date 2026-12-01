import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ACCENTS, Accent, MODES, Mode, chooseAccent as saveAccent, chooseMode as saveMode, getAccent, getMode, isMode } from '../lib/theme';
import { AppearanceIcon } from './icons/AppearanceIcon';
import { XIcon } from './icons/XIcon';
import { holdInert } from '../lib/inert';

const NAMES: Record<Accent, string> = { blue: 'Blue', indigo: 'Indigo', purple: 'Purple', pink: 'Pink', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', teal: 'Teal', graphite: 'Graphite' };
// The swatch colors people pick from (light, dark). Buttons may use a slightly deeper shade; see styles.css.
const SWATCH: Record<Accent, [string, string]> = {
  blue: ['#007aff', '#0a84ff'], indigo: ['#5856d6', '#5e5ce6'], purple: ['#a550a7', '#bf5af2'], pink: ['#f74f9e', '#ff6ab5'],
  red: ['#d72828', '#ff453a'], orange: ['#f7821b', '#ff9f0a'], yellow: ['#f0be00', '#ffd60a'], green: ['#62ba46', '#32d74b'],
  teal: ['#008091', '#40c8e0'], graphite: ['#8c8c8c', '#98989d'],
};
const LABEL: Record<Mode, string> = { light: 'Light', dark: 'Dark', mixed: 'Mixed' };

// A small window in that look: sidebar, a line of text and a button in the accent. Mixed: a dark sidebar and top
// strip around a light page.
const Thumb: React.FC<{ mode: Mode; accent: Accent }> = ({ mode, accent }) => {
  const dark = mode === 'dark', frame = mode !== 'light';
  return (
    <span className="grid h-[68px] w-full grid-cols-[30%_1fr] overflow-hidden rounded-md border" style={{ background: dark ? '#1e1e1e' : '#ffffff', borderColor: dark ? '#3d3d40' : '#dcdce0' }} aria-hidden="true">
      <span style={{ background: frame ? '#2a2a2c' : '#ebebed' }} />
      <span className="flex flex-col gap-1.5 p-2" style={mode === 'mixed' ? { borderTop: '10px solid #262628' } : undefined}>
        <span className="h-1.5 w-4/5 rounded-full" style={{ background: dark ? '#48484a' : '#d1d1d6' }} />
        <span className="h-1.5 w-3/5 rounded-full" style={{ background: dark ? '#48484a' : '#d1d1d6' }} />
        <span className="mt-auto h-2.5 w-1/2 rounded-sm" style={{ background: SWATCH[accent][dark ? 1 : 0] }} />
      </span>
    </span>
  );
};

// Arrow keys move the choice within a radio group, as in any native radio group.
const arrows = <T extends string>(e: React.KeyboardEvent<HTMLElement>, list: readonly T[], current: T, choose: (v: T) => void) => {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const next = list[(list.indexOf(current) + step + list.length) % list.length];
  choose(next);
  e.currentTarget.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
};

// The one place to change the look: light, dark or mixed, and an accent color. Changes apply and save at once;
// Done and Close only close it. The app behind is blurred, dimmed and can't be reached while it's open.
const AppearanceDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  // Start from what the page shows (set before first paint), so it's right even if storage is blocked.
  const shown = document.documentElement.dataset;
  const [mode, setM] = useState<Mode>(isMode(shown.theme) ? shown.theme : getMode());
  const [accent, setA] = useState<Accent>((ACCENTS as readonly string[]).includes(shown.accent || '') ? (shown.accent as Accent) : getAccent());
  const panel = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const chooseMode = (m: Mode) => { setM(m); saveMode(m); };
  const chooseAccent = (a: Accent) => { setA(a); saveAccent(a); };
  // The account's look can arrive while this is open (just signed in): keep the choices in step with the page.
  useEffect(() => {
    const sync = () => {
      const d = document.documentElement.dataset;
      setM(isMode(d.theme) ? d.theme : 'light');
      if ((ACCENTS as readonly string[]).includes(d.accent || '')) setA(d.accent as Accent);
    };
    window.addEventListener('themechange', sync);
    return () => window.removeEventListener('themechange', sync);
  }, []);

  useEffect(() => {
    const release = overlay.current ? holdInert(overlay.current) : () => {};
    panel.current?.querySelector<HTMLElement>('[role=radio][aria-checked=true]')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { release(); document.removeEventListener('keydown', key); };
  }, [onClose]);

  return createPortal(
    <div ref={overlay} className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 backdrop-blur-md sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Appearance" className="appear w-full rounded-t-[14px] sm:max-w-sm border border-brand-border bg-brand-surface p-5 text-brand-text shadow-float sm:rounded-[14px]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Appearance</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-full bg-brand-surface-light text-brand-text-muted hover:text-brand-text"><XIcon className="h-4 w-4" /></button>
        </div>

        <div role="radiogroup" aria-label="Light, dark or mixed" className="mt-4 grid grid-cols-3 gap-2" onKeyDown={e => arrows(e, MODES, mode, chooseMode)}>
          {MODES.map(m => (
            <button key={m} role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1} data-value={m} onClick={() => chooseMode(m)} aria-describedby={m === 'mixed' ? 'look-mixed-about' : undefined}
              className={`flex flex-col items-center gap-2 rounded-[10px] border-2 p-1.5 text-sm transition ${mode === m ? 'border-brand-gold-text font-semibold' : 'border-transparent hover:bg-brand-text/[.05]'}`}>
              <Thumb mode={m} accent={accent} />{LABEL[m]}
            </button>
          ))}
        </div>

        <span id="look-mixed-about" className="sr-only">A dark sidebar and top bar, with light pages.</span>
        <p className="mt-5 flex items-baseline justify-between text-sm text-brand-text-muted">Accent color<span aria-hidden="true">{NAMES[accent]}</span></p>
        <div className="mt-2">
          <div role="radiogroup" aria-label="Accent color" className="flex flex-wrap gap-2.5" onKeyDown={e => arrows(e, ACCENTS, accent, chooseAccent)}>
            {ACCENTS.map(a => (
              <button key={a} role="radio" data-swatch data-value={a} aria-label={NAMES[a]} aria-checked={accent === a} tabIndex={accent === a ? 0 : -1} onClick={() => chooseAccent(a)}
                className={`h-6 w-6 rounded-full outline-offset-2 transition focus-visible:ring-2 focus-visible:ring-brand-gold-text focus-visible:ring-offset-4 focus-visible:ring-offset-brand-surface ${accent === a ? 'outline outline-2 outline-brand-text' : 'hover:scale-110'}`} style={{ background: SWATCH[a][mode === 'dark' ? 1 : 0] }} />
            ))}
          </div>
        </div>

        <div className="mt-6 flex justify-end"><button onClick={onClose} className="btn-primary px-5 py-2">Done</button></div>
      </div>
    </div>,
    document.body,
  );
};

// Opens the Appearance pop-up: an icon in the top bars, or a "Change appearance" button in Settings.
// Focus goes back to it when the pop-up closes.
export const AppearanceButton: React.FC<{ variant: 'icon' | 'text' }> = ({ variant }) => {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); requestAnimationFrame(() => opener.current?.focus()); }, []);
  return (
    <>
      {variant === 'icon'
        ? <button ref={opener} onClick={() => setOpen(true)} className="icon-btn" aria-label="Appearance" title="Appearance" aria-haspopup="dialog"><AppearanceIcon className="h-5 w-5" /></button>
        : <button ref={opener} onClick={() => setOpen(true)} className="btn-quiet" aria-haspopup="dialog"><AppearanceIcon className="h-4 w-4" />Change appearance</button>}
      {open && <AppearanceDialog onClose={close} />}
    </>
  );
};
