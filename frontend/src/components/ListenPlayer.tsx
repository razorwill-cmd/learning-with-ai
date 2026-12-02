import React, { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Piece, chunks, kokoroVoices, readable, sharedAudio, speechAvailable } from '../lib/speech';
import * as db from '../services/db';
import { scrollBehavior } from '../lib/motion';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { XIcon } from './icons/XIcon';

const RATES = [0.75, 1, 1.25, 1.5];
const RATE_KEY = 'listen-rate', VOICE_KEY = 'listen-voice', DEVICE = 'device';
const savedRate = () => { try { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : 1; } catch { return 1; } };
const KOKORO_PART = 160, AHEAD = 3; // characters per spoken part (a sentence or two); parts fetched ahead
const savedVoice = () => { try { return localStorage.getItem(VOICE_KEY) || ''; } catch { return ''; } };

const PlayGlyph = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 001.5.86l10.4-6.5a1 1 0 000-1.72L9.5 4.64A1 1 0 008 5.5z" /></svg>;
const PauseGlyph = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1" /><rect x="13.5" y="5" width="4" height="14" rx="1" /></svg>;

// The lesson read aloud, from the passage on screen, with a Kokoro voice (when the site runs the speech service) or
// the device's own. The passage being read is marked (data-reading) and kept in view; leaving the lesson or closing
// the player stops the voice.
export const ListenPlayer: React.FC<{ root: RefObject<HTMLElement | null>; onClose: () => void }> = ({ root, onClose }) => {
  const pieces = useRef<Piece[]>([]);
  const [ready, setReady] = useState(false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [rate, setRate] = useState(savedRate);
  const [device] = useState(speechAvailable);
  const [voices, setVoices] = useState<db.Voice[]>([]);
  const [voice, setVoice] = useState(''); // '' while the voices are being looked up
  const speaking = useRef<SpeechSynthesisUtterance | null>(null); // held, or some browsers drop it before it ends

  useEffect(() => {
    if (root.current) pieces.current = readable(root.current);
    const top = (document.querySelector('[data-shell="bar"]')?.getBoundingClientRect().bottom || 0) + 8;
    setAt(Math.max(0, pieces.current.findIndex(p => p.el.getBoundingClientRect().bottom > top)));
    setReady(true);
  }, [root]);

  // The voice: the one chosen before (if it's still there), else the first Kokoro voice, else the device's.
  useEffect(() => {
    let live = true;
    kokoroVoices().then(list => {
      if (!live) return;
      setVoices(list);
      const saved = savedVoice();
      setVoice(saved === DEVICE && device ? DEVICE : list.some(v => v.id === saved) ? saved : list[0]?.id || DEVICE);
    });
    return () => { live = false; };
  }, [device]);

  // Kokoro reads a passage in sentence-sized parts, so the first sound comes within seconds (the server makes speech
  // at about the pace it is heard); each part's audio is fetched once per voice, and the next few ahead of time.
  const parts = useRef(new Map<number, string[]>());
  const partsOf = useCallback((i: number) => {
    let list = parts.current.get(i);
    if (!list) { list = chunks(pieces.current[i].text, KOKORO_PART); parts.current.set(i, list); }
    return list;
  }, []);
  const clips = useRef(new Map<string, Promise<string>>());
  const clip = useCallback((i: number, k: number, v: string) => {
    const key = `${v} ${i}.${k}`;
    let made = clips.current.get(key);
    if (!made) {
      made = db.speakAloud(partsOf(i)[k], v).then(b => URL.createObjectURL(b));
      clips.current.set(key, made);
      made.catch(() => clips.current.delete(key)); // a failure is tried again next time
    }
    return made;
  }, [partsOf]);
  const ahead = useCallback((i: number, k: number, v: string) => {
    for (let n = 0; n < AHEAD; n++) {
      if (++k >= partsOf(i).length) { i++; k = 0; }
      if (!pieces.current[i]) return;
      clip(i, k, v).catch(() => undefined);
    }
  }, [clip, partsOf]);
  const resume = useRef({ at: -1, k: 0 }); // the part being heard, to carry on from after a pause
  useEffect(() => () => {
    const audio = sharedAudio(); // the element outlives this player: leave it empty for the next one
    audio.pause(); audio.dataset.clip = ''; audio.removeAttribute('src');
    clips.current.forEach(p => p.then(u => URL.revokeObjectURL(u), () => undefined));
  }, []);

  // Read the current piece, then go on to the next. Anything that changes the piece, the voice, the speed or
  // play/pause stops what is being said first.
  useEffect(() => {
    if (!ready || !voice || !playing) return;
    const piece = pieces.current[at];
    if (!piece) { setPlaying(false); return; }
    let live = true;
    piece.el.dataset.reading = '';
    const r = piece.el.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 140) piece.el.scrollIntoView({ block: 'center', behavior: scrollBehavior() });

    if (voice === DEVICE) {
      const synth = window.speechSynthesis, parts = chunks(piece.text);
      let k = 0;
      const next = () => {
        if (!live) return;
        if (k >= parts.length) { setAt(a => a + 1); return; }
        const u = new SpeechSynthesisUtterance(parts[k++]);
        u.rate = rate; // the device's own voice and language
        u.onend = next;
        // A voice that fails (none installed, not allowed) stops here and says so, rather than racing to the end.
        u.onerror = e => { if (live && e.error !== 'interrupted' && e.error !== 'canceled') { setProblem('No voice is available for reading aloud on this device.'); setPlaying(false); } };
        speaking.current = u;
        synth.speak(u);
      };
      next();
      return () => { live = false; speaking.current = null; synth.cancel(); delete piece.el.dataset.reading; };
    }

    const audio = sharedAudio();
    let k = resume.current.at === at ? resume.current.k : 0;
    const playPart = () => {
      if (!live) return;
      if (k >= partsOf(at).length) { resume.current = { at: -1, k: 0 }; audio.dataset.clip = ''; setAt(a => a + 1); return; }
      const key = `${voice} ${at}.${k}`;
      resume.current = { at, k };
      ahead(at, k, voice);
      clip(at, k, voice).then(url => {
        if (!live) return;
        if (audio.dataset.clip !== key) { audio.src = url; audio.dataset.clip = key; } // else: carry on where it was paused
        audio.playbackRate = rate;
        audio.onended = () => { k++; playPart(); };
        return audio.play();
      }).catch((e: { name?: string }) => {
        if (!live) return;
        if (e?.name === 'AbortError') return; // stopped on purpose
        if (e?.name === 'NotAllowedError') { setPlaying(false); return; } // the browser wants a tap: Play
        if (device) { setNote('Kokoro voices aren’t answering, so the device voice is reading.'); setVoice(DEVICE); }
        else { setProblem('Kokoro voices aren’t answering, and this device has no voice of its own.'); setPlaying(false); }
      });
    };
    playPart();
    return () => { live = false; audio.onended = null; audio.pause(); delete piece.el.dataset.reading; };
  }, [ready, voice, playing, at, rate, clip, ahead, partsOf, device]);

  const finished = ready && at >= pieces.current.length;
  const go = (step: number) => { setNote(''); setAt(a => Math.min(Math.max(0, a + step), Math.max(0, pieces.current.length - 1))); setPlaying(true); };
  const toggle = () => { setProblem(''); setNote(''); if (finished) { setAt(0); setPlaying(true); } else setPlaying(p => !p); };
  const speed = (r: number) => { setRate(r); try { localStorage.setItem(RATE_KEY, String(r)); } catch { /* private window */ } };
  const choose = (v: string) => { setVoice(v); setProblem(''); setNote(''); setPlaying(true); try { localStorage.setItem(VOICE_KEY, v); } catch { /* private window */ } };
  const now = pieces.current[at]?.text;
  const select = 'rounded-md border border-brand-border bg-brand-surface px-1.5 py-1 text-sm';

  return (
    <div role="region" aria-label="Listening" className="gutter flex-shrink-0 border-t border-brand-border/70 bg-brand-bar py-2">
      <div className="mx-auto flex max-w-[1180px] items-center gap-1.5 sm:gap-2">
        <SpeakerIcon className="hidden h-4 w-4 flex-shrink-0 text-brand-gold-text sm:block" />
        <p className="min-w-0 flex-1 truncate text-sm text-brand-text-muted" role={problem ? 'alert' : undefined} aria-live={note ? 'polite' : undefined}>{problem || note || (finished ? 'Finished. Play to start again.' : (voice && now) || 'Getting ready…')}</p>
        <button type="button" onClick={() => go(-1)} aria-label="Previous paragraph" className="icon-btn"><ArrowLeftIcon className="h-4 w-4" /></button>
        <button type="button" onClick={toggle} aria-label={playing && !finished ? 'Pause' : 'Play'} className="icon-btn">{playing && !finished ? <PauseGlyph /> : <PlayGlyph />}</button>
        <button type="button" onClick={() => go(1)} aria-label="Next paragraph" className="icon-btn"><ArrowRightIcon className="h-4 w-4" /></button>
        {voices.length > 0 && <>
          <label htmlFor="listen-voice" className="sr-only">Voice</label>
          <select id="listen-voice" value={voice} onChange={e => choose(e.target.value)} className={`${select} max-w-[8.5rem]`}>
            {voices.map(v => <option key={v.id} value={v.id}>{v.accent ? `${v.name} · ${v.accent}` : v.name}</option>)}
            {device && <option value={DEVICE}>Device voice</option>}
          </select>
        </>}
        <label htmlFor="listen-speed" className="sr-only">Speed</label>
        <select id="listen-speed" value={String(rate)} onChange={e => speed(Number(e.target.value))} className={select}>
          {RATES.map(r => <option key={r} value={String(r)}>{r}×</option>)}
        </select>
        <button type="button" onClick={onClose} aria-label="Stop listening" className="icon-btn"><XIcon className="h-4 w-4" /></button>
      </div>
    </div>
  );
};
