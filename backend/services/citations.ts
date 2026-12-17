// Checks the page references in a lesson against the learner's own book. No AI: a sentence and the page it points to
// should share their distinctive words. A reference that doesn't hold up is changed to the page that does say it, or
// taken out. Page numbers are the PDF's own count, as in the "[Page N]" marks and the page viewer.
export interface CheckResult { parts: any[]; kept: number; corrected: number; removed: number }

// Set by measuring on real lessons and documents: see docs/superpowers/plans/2026-12-16-bigger-imports-checks.md.
// Losing a right reference is worse than missing a wrong one, and lessons reword freely. So a page the lesson was
// written from is never taken out, and only changed on strong evidence.
const KEEP = 0.2; // this much of a sentence's distinctive words on a page the AI did not see is enough to believe it
const FIX = 0.4; // another page must have at least this much to take a page's place, and this much more than it:
const MORE_IF_SEEN = 0.4;
const MORE_IF_UNSEEN = 0.15;
const ENOUGH_WORDS = 6; // too short a sentence proves nothing
const ALIKE = 0.2; // below this, lesson and book share too few words to compare (another language, a poor scan)
const LONGEST_RANGE = 30;

// "p. 4", "page 4-6", and lists after a plural: "pp. 4, 6-8", "pages 4 and 5".
const NUMBER = '\\d{1,4}\\b(?:\\s*[-–—]\\s*\\d{1,4}\\b)?';
const CITE = new RegExp(`\\b(pp\\.\\s*|pages\\s+)(${NUMBER}(?:\\s*(?:,\\s*(?:and\\s+)?|&\\s*|\\band\\s+)${NUMBER})*)|\\b(p\\.\\s*|page\\s+)(${NUMBER})`, 'gi');
// The pages one reference names, or none if it can't be right (a page the book doesn't have, a range backwards).
const named = (list: string, book: Map<number, string>): number[] => {
  const out: number[] = [];
  for (const m of list.matchAll(/(\d+)(?:\s*[-–—]\s*(\d+))?/g)) {
    const first = Number(m[1]), last = Number(m[2] ?? m[1]);
    if (last < first || last - first > LONGEST_RANGE || !book.has(first) || !book.has(last)) return [];
    for (let n = first; n <= last; n++) out.push(n);
  }
  return out;
};
const words = (t: string) => new Set(t.toLowerCase().match(/\p{L}{4,}/gu) ?? []);

const pagesOf = (text: string): Map<number, string> => {
  const out = new Map<number, string>(), marks = [...text.matchAll(/^\[Page (\d+)\]$/gm)];
  marks.forEach((m, i) => {
    const n = Number(m[1]);
    out.set(n, `${out.get(n) ?? ''} ${text.slice(m.index + m[0].length, marks[i + 1]?.index)}`);
  });
  return out;
};

// Places where a page number is not a reference: code, formulas and links.
const hidden = (t: string): [number, number][] => [...t.matchAll(/```[\s\S]*?(?:```|$)|`[^`\n]*`|\$\$[\s\S]*?\$\$|\$[^$\n]+\$|\[[^\]\n]*\]\([^)\n]*\)/g)].map(m => [m.index, m.index + m[0].length]);

// The sentence around a reference, the one before it if that says next to nothing, and at last the paragraph.
const about = (text: string, from: number, to: number): Set<string> => {
  const start = text.lastIndexOf('\n\n', from) + 1, end = text.indexOf('\n\n', to);
  // References are blanked out, so "p. 4" doesn't end a sentence and "pages" isn't one of its words.
  const para = text.slice(start, end < 0 ? undefined : end).replace(CITE, m => ' '.repeat(m.length));
  const stops = [0, ...[...para.matchAll(/[.!?][)"'”’*_]*\s+|\n/g)].map(m => m.index + m[0].length), para.length];
  const i = stops.findIndex((s, k) => k > 0 && s > from - start);
  for (const back of [1, 2]) {
    const found = words(para.slice(stops[Math.max(0, i - back)], stops[i]));
    if (found.size >= 3) return found;
  }
  return words(para);
};

// Takes a reference out so that the sentence still reads well.
const without = (text: string, from: number, to: number, english: boolean): string => {
  const before = text.slice(0, from), after = text.slice(to);
  const open = before.match(/\s*[([]\s*(?:see\s+|cf\.\s*|e\.g\.,?\s*|from\s+|on\s+|in\s+)?$/i);
  if (open && /^\s*[)\]]/.test(after)) return before.slice(0, -open[0].length) + after.replace(/^\s*[)\]]/, '');
  if (/[,;]\s*$/.test(before) && /^\s*[,;)\].]/.test(after)) return before.replace(/\s*[,;]\s*$/, '') + after;
  if (open || /^\s*[,;]\s*pp?\./i.test(after)) return before + after.replace(/^\s*[,;]\s*/, '');
  if (!english || (/[,;–—-]\s*$/.test(before) && /^p?p\./i.test(text.slice(from)))) return before.replace(/[ ,;–—-]*$/, '') + after;
  const at = before.match(/\b(?:on|at|from|in|around|near|about)\s+$/i);
  if (at) return `${before.slice(0, -at[0].length)}in the material${after}`;
  return `${before}${/(?:^|[.!?]\s+|\n)[*_#>|\-\s]*$/.test(before) ? 'The' : 'the'} material${after}`;
};

export const checkReferences = (parts: any[], material: string, given: string): CheckResult => {
  const none = { parts, kept: 0, corrected: 0, removed: 0 };
  const book = pagesOf(material);
  const prose = (p: any) => p?.type === 'explanation' && typeof p.content === 'string';
  if (!book.size || !parts.some(p => prose(p) && p.content.match(CITE))) return none;

  const sets = new Map([...book].map(([n, t]) => [n, words(t)]));
  const common = new Map<string, number>();
  for (const s of sets.values()) for (const w of s) common.set(w, (common.get(w) ?? 0) + 1);
  const weight = (w: string) => Math.log(1 + sets.size / (common.get(w) ?? 1));
  const share = (said: Set<string>, n: number): number => {
    const page = sets.get(n);
    if (!page) return 0;
    let on = 0, all = 0;
    for (const w of said) { const v = weight(w); all += v; if (page.has(w)) on += v; }
    return all ? on / all : 0;
  };

  const offered = [...pagesOf(given).keys()];
  const lesson = words(parts.filter(prose).map(p => p.content).join('\n'));
  const comparable = [...lesson].filter(w => common.has(w)).length >= lesson.size * ALIKE;
  const counts = { kept: 0, corrected: 0, removed: 0 };

  const check = (text: string): string => {
    const skip = hidden(text);
    // From the end, so earlier positions stay right. `text` itself stays as written for finding sentences.
    let out = text;
    const refs = [...text.matchAll(CITE)];
    for (const m of [...refs].reverse()) {
      const from = m.index, to = from + m[0].length;
      if (skip.some(([a, b]) => from < b && to > a)) continue;
      const label = m[1] ?? m[3];
      const cited = named(m[2] ?? m[4], book);
      if (!comparable) {
        if (cited.some(n => offered.includes(n))) { counts.kept++; continue; }
        counts.removed++;
        out = without(out, from, to, false);
        continue;
      }
      const said = about(text, from, to);
      const here = Math.max(0, ...cited.map(n => share(said, n)));
      let best = 0, score = 0;
      for (const n of offered) { const s = share(said, n); if (s > score) { best = n; score = s; } }
      // "(p. 3, p. 99)" must not become "(p. 3, p. 3)".
      const alreadyThere = refs.some(o => o !== m && Math.abs(o.index - from) < 40 && named(o[2] ?? o[4], book).includes(best));
      const seen = cited.some(n => offered.includes(n));
      if (said.size >= ENOUGH_WORDS && score >= FIX && score - here >= (seen ? MORE_IF_SEEN : MORE_IF_UNSEEN) && !alreadyThere) {
        counts.corrected++;
        out = out.slice(0, from) + (/^pa/i.test(label) ? `${label[0]}age ` : 'p. ') + best + out.slice(to);
      } else if (seen || here >= KEEP) counts.kept++;
      else {
        counts.removed++;
        out = without(out, from, to, true);
      }
    }
    return out;
  };
  const checked = parts.map(p => {
    if (!prose(p)) return p;
    const content = check(p.content);
    return content === p.content ? p : { ...p, content };
  });
  return { parts: checked, ...counts };
};
