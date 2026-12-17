// Which concepts in different courses are about the same thing, judged by their names alone.
export interface Linkable { id: string; planId: string; label: string }
export interface ConceptLink { from: string; to: string; sharedTerm: string }

const MAX_LINKS = 60, MAX_PER_CONCEPT = 3;
const TOO_COMMON = 60; // a word in more concepts than this says nothing about any two of them

const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+[+#]*/gu) ?? [];

/** The same for two names that differ only in capitals, spaces or punctuation. Empty when nothing is left. */
export const conceptKey = (label: string) => wordsOf(label).join(' ');

// Words that join others or could be about anything, so sharing one means nothing.
const VAGUE = new Set(('a an and are as at by for from how in into is it its of on or that the this to via vs what when why with your '
  + 'advanced application approach basic building concept creating data design example fundamental getting guide idea introduction intro key learning '
  + 'method model overview pattern practice principle process project simple started step strategy structure system technique tool type understanding '
  + 'use using value work working').split(' '));
const singular = (w: string) => (/^[a-z]{4,}$/.test(w) && w.endsWith('s') && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
const isVague = (w: string) => VAGUE.has(w) || VAGUE.has(singular(w));

export const linkConcepts = (concepts: Linkable[]): ConceptLink[] => {
  const words = concepts.map(({ label }) => {
    const all = wordsOf(label).map(singular), telling = all.filter(w => !isVague(w));
    // "Design patterns" is made of vague words only, so it matches just the same name.
    return new Set(telling.length ? telling : all.length > 1 ? [all.join(' ')] : []);
  });
  const byWord = new Map<string, number[]>();
  words.forEach((set, i) => set.forEach(w => {
    const at = byWord.get(w);
    if (at) at.push(i); else byWord.set(w, [i]);
  }));

  const seen = new Set<string>();
  const found: { a: number; b: number; score: number }[] = [];
  for (const at of byWord.values()) {
    if (at.length > TOO_COMMON) continue;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const [a, b] = [at[i], at[j]];
      if (concepts[a].planId === concepts[b].planId || seen.has(`${a} ${b}`)) continue;
      seen.add(`${a} ${b}`);
      const shared = [...words[a]].filter(w => words[b].has(w)).length;
      if (shared < 2 && shared < Math.min(words[a].size, words[b].size)) continue;
      found.push({ a, b, score: shared / (words[a].size + words[b].size - shared) });
    }
  }
  found.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b);

  const used = new Map<number, number>();
  const links: ConceptLink[] = [];
  for (const { a, b } of found) {
    if (links.length >= MAX_LINKS) break;
    if ((used.get(a) ?? 0) >= MAX_PER_CONCEPT || (used.get(b) ?? 0) >= MAX_PER_CONCEPT) continue;
    used.set(a, (used.get(a) ?? 0) + 1);
    used.set(b, (used.get(b) ?? 0) + 1);
    // Shown as the first concept writes them.
    const term = concepts[a].label.split(/\s+/).filter(w => wordsOf(w).some(x => words[b].has(singular(x)))).join(' ').replace(/[,;:.]+$/, '');
    links.push({ from: concepts[a].id, to: concepts[b].id, sharedTerm: term || concepts[a].label });
  }
  return links;
};
