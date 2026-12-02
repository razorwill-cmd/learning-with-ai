import React, { RefObject, useEffect, useRef, useState } from 'react';
import { Piece, chunks, readable } from '../lib/speech';
import { scrollBehavior } from '../lib/motion';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { XIcon } from './icons/XIcon';

const RATES = [0.75, 1, 1.25, 1.5];
const RATE_KEY = 'listen-rate';
const savedRate = () => { try { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : 1; } catch { return 1; } };

const PlayGlyph = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 001.5.86l10.4-6.5a1 1 0 000-1.72L9.5 4.64A1 1 0 008 5.5z" /></svg>;
const PauseGlyph = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1" /><rect x="13.5" y="5" width="4" height="14" rx="1" /></svg>;

// The lesson read aloud, from the passage on screen. The passage being read is marked (data-reading) and kept in
// view; leaving the lesson or closing the player stops the voice.
export const ListenPlayer: React.FC<{ root: RefObject<HTMLElement | null>; onClose: () => void }> = ({ root, onClose }) => {
  const pieces = useRef<Piece[]>([]);
  const [ready, setReady] = useState(false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [failed, setFailed] = useState(false);
  const [rate, setRate] = useState(savedRate);
  const speaking = useRef<SpeechSynthesisUtterance | null>(null); // held, or some browsers drop it before it ends

  useEffect(() => {
    if (root.current) pieces.current = readable(root.current);
    const top = (document.querySelector('[data-shell="bar"]')?.getBoundingClientRect().bottom || 0) + 8;
    setAt(Math.max(0, pieces.current.findIndex(p => p.el.getBoundingClientRect().bottom > top)));
    setReady(true);
  }, [root]);

  // Speak the current piece (in sentence-sized chunks), then go on to the next. Anything that changes the piece,
  // the speed or play/pause cancels what is being said first.
  useEffect(() => {
    if (!ready || !playing) return;
    const synth = window.speechSynthesis, piece = pieces.current[at];
    if (!piece) { setPlaying(false); return; }
    let live = true;
    piece.el.dataset.reading = '';
    const r = piece.el.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 140) piece.el.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    const parts = chunks(piece.text);
    let k = 0;
    const next = () => {
      if (!live) return;
      if (k >= parts.length) { setAt(a => a + 1); return; }
      const u = new SpeechSynthesisUtterance(parts[k++]);
      u.rate = rate; // the device's own voice and language
      u.onend = next;
      // A voice that fails (none installed, not allowed) stops here and says so, rather than racing to the end.
      u.onerror = e => { if (live && e.error !== 'interrupted' && e.error !== 'canceled') { setFailed(true); setPlaying(false); } };
      speaking.current = u;
      synth.speak(u);
    };
    next();
    return () => { live = false; speaking.current = null; synth.cancel(); delete piece.el.dataset.reading; };
  }, [ready, playing, at, rate]);

  const finished = ready && at >= pieces.current.length;
  const go = (step: number) => { setAt(a => Math.min(Math.max(0, a + step), Math.max(0, pieces.current.length - 1))); setPlaying(true); };
  const toggle = () => { setFailed(false); if (finished) { setAt(0); setPlaying(true); } else setPlaying(p => !p); };
  const speed = (r: number) => { setRate(r); try { localStorage.setItem(RATE_KEY, String(r)); } catch { /* private window */ } };
  const now = pieces.current[at]?.text;

  return (
    <div role="region" aria-label="Listening" className="gutter flex-shrink-0 border-t border-brand-border/70 bg-brand-bar py-2">
      <div className="mx-auto flex max-w-[1180px] items-center gap-1.5 sm:gap-2">
        <SpeakerIcon className="hidden h-4 w-4 flex-shrink-0 text-brand-gold-text sm:block" />
        <p className="min-w-0 flex-1 truncate text-sm text-brand-text-muted" role={failed ? 'alert' : undefined}>{failed ? 'No voice is available for reading aloud on this device.' : finished ? 'Finished. Play to start again.' : now || 'Getting ready…'}</p>
        <button type="button" onClick={() => go(-1)} aria-label="Previous paragraph" className="icon-btn"><ArrowLeftIcon className="h-4 w-4" /></button>
        <button type="button" onClick={toggle} aria-label={playing && !finished ? 'Pause' : 'Play'} className="icon-btn">{playing && !finished ? <PauseGlyph /> : <PlayGlyph />}</button>
        <button type="button" onClick={() => go(1)} aria-label="Next paragraph" className="icon-btn"><ArrowRightIcon className="h-4 w-4" /></button>
        <label htmlFor="listen-speed" className="sr-only">Speed</label>
        <select id="listen-speed" value={String(rate)} onChange={e => speed(Number(e.target.value))} className="rounded-md border border-brand-border bg-brand-surface px-1.5 py-1 text-sm">
          {RATES.map(r => <option key={r} value={String(r)}>{r}×</option>)}
        </select>
        <button type="button" onClick={onClose} aria-label="Stop listening" className="icon-btn"><XIcon className="h-4 w-4" /></button>
      </div>
    </div>
  );
};
