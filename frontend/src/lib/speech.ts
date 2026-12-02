// Listen to a lesson with the device's own voices (free, no AI). The lesson is read in order: headings and text;
// code, diagrams, pictures and videos are skipped with a short spoken note.
export interface Piece { el: HTMLElement; text: string }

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
// is itself too long is cut between words.
export const chunks = (text: string, max = 220): string[] => {
  const out: string[] = [];
  let cur = '';
  const push = (s: string) => {
    if (cur && (cur + s).length > max) { out.push(cur.trim()); cur = ''; }
    cur += s;
  };
  for (const s of text.match(/[^.!?]+[.!?]*\s*/g) || [text]) {
    if (s.length <= max) { push(s); continue; }
    for (const w of s.match(/\S+\s*/g) || [s]) push(w);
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
