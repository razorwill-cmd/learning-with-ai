import React, { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Piece, chunks, kokoroVoices, readable, sharedAudio, speechAvailable } from '../lib/speech';
import { getAudioTap, VisemeFrame, visemeForWord } from '../lib/audioTap';
import * as db from '../services/db';
import { scrollBehavior } from '../lib/motion';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { XIcon } from './icons/XIcon';
import { TeacherAvatar } from './TeacherAvatar';
import { Button } from '@/src/components/ui/button';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

const RATES = [0.75, 1, 1.25, 1.5];
const RATE_KEY = 'listen-rate', VOICE_KEY = 'listen-voice', AVATAR_KEY = 'listen-avatar', DEVICE = 'device';
const savedRate = () => { try { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : 1; } catch { return 1; } };
const savedAvatar = () => { try { return localStorage.getItem(AVATAR_KEY) === 'on'; } catch { return false; } };
const KOKORO_PART = 160, AHEAD = 2; // characters per spoken part (a sentence or two); parts fetched ahead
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
  const [preparing, setPreparing] = useState(false); // the part to be heard is still being made
  const [spokenChunk, setSpokenChunk] = useState(''); // exact sentence chunk currently playing on audio
  const [showAvatar, setShowAvatar] = useState(savedAvatar);
  const speaking = useRef<SpeechSynthesisUtterance | null>(null); // held, or some browsers drop it before it ends
  const deviceViseme = useRef<VisemeFrame>({ energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 });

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
      const chosen = saved === DEVICE && device ? DEVICE : list.some(v => v.id === saved) ? saved : list[0]?.id || (device ? DEVICE : '');
      if (!chosen) {
        setProblem('No voice is available for reading aloud on this device.');
        setPlaying(false);
        return;
      }
      setVoice(chosen);
    });
    return () => { live = false; };
  }, [device]);

  // Kokoro reads a passage in sentence-sized parts, so the first sound comes within seconds (the server makes speech
  // about as fast as it is heard, one part at a time for everyone). The part to be heard is asked for first, then the
  // next two, one after another; parts skipped past are given up, so the server doesn't make them.
  const parts = useRef(new Map<number, string[]>());
  const partsOf = useCallback((i: number) => {
    let list = parts.current.get(i);
    if (!list) { list = chunks(pieces.current[i].text, KOKORO_PART); parts.current.set(i, list); }
    return list;
  }, []);
  type Clip = { url: Promise<string>; stop: AbortController; settled: boolean };
  const clips = useRef(new Map<string, Clip>());
  const clip = useCallback((i: number, k: number, v: string) => {
    const key = `${v} ${i}.${k}`;
    let made = clips.current.get(key);
    if (!made) {
      const stop = new AbortController(), c: Clip = { stop, settled: false, url: db.speakAloud(partsOf(i)[k], v, stop.signal).then(b => URL.createObjectURL(b)) };
      c.url.then(() => { c.settled = true; }, () => { c.settled = true; if (clips.current.get(key) === c) clips.current.delete(key); }); // a failure is tried again next time
      clips.current.set(key, c);
      made = c;
    }
    return made.url;
  }, [partsOf]);
  const giveUp = useCallback((keep: Set<string>) => {
    clips.current.forEach((c, key) => {
      if (!c.settled && !keep.has(key)) {
        c.stop.abort();
        c.url.then(u => URL.revokeObjectURL(u), () => undefined);
        clips.current.delete(key);
      }
    });
  }, []);
  const resume = useRef({ at: -1, k: 0 }); // the part being heard, to carry on from after a pause
  useEffect(() => () => {
    const audio = sharedAudio(); // the element outlives this player: leave it empty for the next one
    audio.pause(); audio.dataset.clip = ''; audio.removeAttribute('src'); audio.load();
    clips.current.forEach(c => { if (!c.settled) c.stop.abort(); c.url.then(u => URL.revokeObjectURL(u), () => undefined); });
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
        const seg = parts[k++];
        setSpokenChunk(seg);
        const u = new SpeechSynthesisUtterance(seg);
        u.rate = rate; // the device's own voice and language
        u.onboundary = e => {
          const word = seg.slice(e.charIndex, e.charIndex + (e.charLength || 8)).split(/\s+/)[0] || '';
          deviceViseme.current = visemeForWord(word);
        };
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
      const chunkText = partsOf(at)[k] || '';
      resume.current = { at, k };
      // Wanted now: this part and the next few. Anything else still being made is given up.
      const want: [number, number][] = [[at, k]];
      for (let [i, j] = [at, k]; want.length <= AHEAD;) {
        if (++j >= partsOf(i).length) { i++; j = 0; }
        if (!pieces.current[i]) break;
        want.push([i, j]);
      }
      giveUp(new Set(want.map(([i, j]) => `${voice} ${i}.${j}`)));
      if (!clips.current.get(key)?.settled) setPreparing(true);
      clip(at, k, voice).then(url => {
        if (!live) return;
        setPreparing(false);
        setSpokenChunk(chunkText);
        if (audio.dataset.clip !== key) { audio.src = url; audio.dataset.clip = key; } // else: carry on where it was paused
        audio.playbackRate = rate;
        audio.onended = () => { k++; playPart(); };
        // Then the next parts, one after another, while this one plays.
        want.slice(1).reduce<Promise<unknown>>((before, [i, j]) => before.then(() => (live ? clip(i, j, voice) : undefined)), Promise.resolve()).catch(() => undefined);
        return audio.play();
      }).catch((e: { name?: string; status?: number }) => {
        if (!live) return;
        setPreparing(false);
        if (e?.name === 'AbortError') return; // stopped on purpose
        if (e?.name === 'NotAllowedError') { setPlaying(false); return; } // the browser wants a tap: Play
        const why = e?.status === 429 ? 'Kokoro is busy' : 'Kokoro voices aren’t answering';
        if (device) { setNote(`${why}, so the device voice is reading.`); setVoice(DEVICE); }
        else { setProblem(`${why}, and this device has no voice of its own.`); setPlaying(false); }
      });
    };
    playPart();
    return () => { live = false; audio.onended = null; audio.pause(); delete piece.el.dataset.reading; };
  }, [ready, voice, playing, at, rate, clip, giveUp, partsOf, device]);

  const finished = ready && at >= pieces.current.length;
  const go = (step: number) => { if (showAvatar) getAudioTap(); setNote(''); setAt(a => Math.min(Math.max(0, a + step), Math.max(0, pieces.current.length - 1))); setPlaying(true); };
  const toggle = () => { if (showAvatar) getAudioTap(); setProblem(''); setNote(''); if (finished) { setAt(0); setPlaying(true); } else setPlaying(p => !p); };
  const speed = (r: number) => { setRate(r); try { localStorage.setItem(RATE_KEY, String(r)); } catch { /* private window */ } };
  const choose = (v: string) => { if (showAvatar) getAudioTap(); setVoice(v); setProblem(''); setNote(''); setPlaying(true); try { localStorage.setItem(VOICE_KEY, v); } catch { /* private window */ } };
  const toggleAvatar = () => setShowAvatar(prev => {
    const next = !prev;
    if (next) getAudioTap();
    try { localStorage.setItem(AVATAR_KEY, next ? 'on' : 'off'); } catch { /* private window */ }
    return next;
  });
  const voiceLabel = voice === DEVICE ? 'Teacher' : (voices.find(v => v.id === voice)?.name || 'Teacher');
  const now = pieces.current[at]?.text;
  const select = 'rounded-md border border-brand-border bg-brand-surface px-1.5 py-1 text-sm';

  const btn = 'max-sm:size-10 flex-shrink-0 text-muted-foreground order-4 sm:order-none';
  return (
    <>
      {showAvatar && (
        <TeacherAvatar
          playing={playing && !finished && !preparing}
          active={playing && !finished}
          preparing={preparing && playing}
          finished={finished}
          voiceId={voice}
          voiceLabel={voiceLabel}
          rate={rate}
          caption={now}
          spokenText={spokenChunk || now}
          currentIndex={Math.min(at, Math.max(0, pieces.current.length - 1))}
          totalCount={pieces.current.length}
          useDeviceSpeech={voice === DEVICE}
          deviceVisemeRef={deviceViseme}
          onTogglePlay={toggle}
          onPrev={() => go(-1)}
          onNext={() => go(1)}
          onClose={toggleAvatar}
        />
      )}
      <div role="region" aria-label="Listening" className="gutter flex-shrink-0 border-t border-brand-border/70 bg-brand-bar py-2">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-1.5 gap-y-1 sm:flex-nowrap sm:gap-2">
          <SpeakerIcon className="hidden h-4 w-4 flex-shrink-0 text-brand-gold-text sm:block" />
          <p className="order-1 min-w-0 flex-1 truncate text-sm text-brand-text-muted sm:order-none" role={problem ? 'alert' : undefined}>{problem || note || (finished ? 'Finished. Play to start again.' : !voice ? 'Getting ready…' : preparing && playing ? 'Preparing the voice…' : now || 'Getting ready…')}</p>
          <span className="sr-only" aria-live="polite">{note}</span>
          <span className="order-3 basis-full sm:hidden" aria-hidden="true" />
          <Button type="button" variant="ghost" size="icon" disabled={!voice} onClick={() => go(-1)} aria-label="Previous paragraph" className={btn}><ArrowLeftIcon className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="icon" disabled={!voice} onClick={toggle} aria-label={playing && !finished ? 'Pause' : 'Play'} className={btn}>{playing && !finished ? <PauseGlyph /> : <PlayGlyph />}</Button>
          <Button type="button" variant="ghost" size="icon" disabled={!voice} onClick={() => go(1)} aria-label="Next paragraph" className={btn}><ArrowRightIcon className="h-4 w-4" /></Button>
          {voices.length > 0 && <>
            <label htmlFor="listen-voice" className="sr-only">Voice</label>
            <Dropdown id="listen-voice" value={voice} onChange={e => choose(e.target.value)} className={`${select} order-4 max-w-[8.5rem] sm:order-none`}>
              {voices.map(v => <option key={v.id} value={v.id}>{v.accent ? `${v.name} · ${v.accent}` : v.name}</option>)}
              {device && <option value={DEVICE}>Device voice</option>}
            </Dropdown>
          </>}
          <label htmlFor="listen-speed" className="sr-only">Speed</label>
          <Dropdown id="listen-speed" value={String(rate)} onChange={e => speed(Number(e.target.value))} className={`${select} order-4 flex-shrink-0 sm:order-none`}>
            {RATES.map(r => <option key={r} value={String(r)}>{r}×</option>)}
          </Dropdown>
          <Tooltip><TooltipTrigger asChild><Toggle pressed={showAvatar} size="auto"
           
            onClick={toggleAvatar}
           
           
            className="order-4 flex-shrink-0 rounded-md border px-2 py-1 text-xs font-medium sm:order-none border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text data-[state=on]:border-brand-accent data-[state=on]:bg-brand-accent/15 data-[state=on]:text-brand-accent"
          >
            Avatar
          </Toggle></TooltipTrigger><TooltipContent>Show or hide the talking teacher</TooltipContent></Tooltip>
          <Button variant="ghost" size="icon" className="max-sm:size-10 text-muted-foreground order-2 flex-shrink-0 sm:order-none" type="button" onClick={onClose} aria-label="Stop listening"><XIcon className="h-4 w-4" /></Button>
        </div>
      </div>
    </>
  );
};
