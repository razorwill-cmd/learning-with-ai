// Listen to a lesson: with a Kokoro voice when the site runs the speech service, or the device's own voice (free,
// no AI). The lesson is read in order: headings and text; code, diagrams, pictures and videos are skipped with a
// short spoken note.
import * as db from '../services/db';

export interface Piece { el: HTMLElement; text: string }

// The site's Kokoro voices, asked for once per visit; none (or a failure) is asked again next time, as the speech
// service may still have been starting.
let voicesOnce: Promise<db.Voice[]> | null = null;
export const kokoroVoices = (): Promise<db.Voice[]> =>
  (voicesOnce ??= db.getVoices().then(r => { if (!r.voices?.length) voicesOnce = null; return r.voices || []; }).catch(() => { voicesOnce = null; return []; }));

// One audio element for the whole visit: iPhones and iPads only let a page play sound it started in a tap, so the
// Listen tap plays a moment of silence on it, and the paragraphs then play on the same element.
let audioEl: HTMLAudioElement | null = null;
export const sharedAudio = () => (audioEl ??= new Audio());
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
export const primeAudio = () => { try { const a = sharedAudio(); a.src = SILENCE; a.play().catch(() => { /* nothing to unlock */ }); } catch { /* no audio */ } };

export const speechAvailable = () =>
  typeof window !== 'undefined' && typeof window.speechSynthesis?.speak === 'function' && typeof window.SpeechSynthesisUtterance === 'function';

const SKIP: Record<string, string> = { code: 'Code example, skipped.', diagram: 'Diagram, skipped.', image: 'Picture, skipped.', video: 'Video, skipped.' };
const squash = (t: string) => t.replace(/\s+/g, ' ').trim();

// The lesson's readable pieces, in order. `root` holds the lesson's parts (each marked with data-kind).
export const readable = (root: HTMLElement): Piece[] => {
  const out: Piece[] = [];
  const add = (el: HTMLElement, text: string) => { const t = squash(text); if (t) out.push({ el, text: t }); };
  root.querySelectorAll<HTMLElement>('[data-kind]').forEach(part => {
    const kind = part.dataset.kind || '';
    if (kind !== 'text') return add(part, SKIP[kind] || '');
    const heading = part.querySelector<HTMLElement>(':scope > h2');
    if (heading) add(heading, heading.textContent || '');
    const prose = part.querySelector<HTMLElement>('[data-part]');
    for (const block of Array.from(prose?.children || []) as HTMLElement[]) {
      const tag = block.tagName;
      if (tag === 'UL' || tag === 'OL') block.querySelectorAll<HTMLElement>(':scope > li').forEach(li => add(li, li.textContent || ''));
      else if (tag === 'PRE') add(block, SKIP.code);
      else if (tag === 'TABLE') add(block, 'Table, skipped.');
      else add(block, block.textContent || '');
    }
  });
  return out;
};

// A long passage in pieces that end at a sentence (some voices stop part-way through long ones); a sentence that
// is itself too long is cut between words, and a word too long for a piece (a link) is cut too.
export const chunks = (text: string, max = 220): string[] => {
  const out: string[] = [];
  let cur = '';
  const push = (s: string) => {
    if (cur && (cur + s).length > max) { out.push(cur.trim()); cur = ''; }
    cur += s;
  };
  for (const s of text.match(/[^.!?]+[.!?]*\s*/g) || [text]) {
    if (s.length <= max) { push(s); continue; }
    for (const w of s.match(/\S+\s*/g) || [s]) {
      if (w.length <= max) { push(w); continue; }
      for (let i = 0; i < w.length; i += max) push(w.slice(i, i + max)); // a "word" too long to say whole (a link)
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};

// Phones and tablets (iOS) only let a page speak after a tap: start the voice inside the tap with a silent piece.
export const primeSpeech = () => {
  if (!speechAvailable()) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  window.speechSynthesis.speak(u);
};
