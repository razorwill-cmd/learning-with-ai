// Highlights live in a lesson's rendered text. Each is described by the part it is in, the exact text (quote) and a
// little text either side, so it can be found again after a reload, and never lands on other words after a rewrite.
import type { Anchor } from '../services/db';

const CONTEXT = 32;
const partOf = (n: Node | null): HTMLElement | null => (n instanceof Element ? n : n?.parentElement ?? null)?.closest<HTMLElement>('[data-part]') ?? null;

// Characters from the start of `block` to (node, offset): the same counting as block.textContent.
const offsetIn = (block: HTMLElement, node: Node, offset: number) => {
  const r = document.createRange();
  r.setStart(block, 0); r.setEnd(node, offset);
  return r.toString().length;
};

// The selection as an anchor, or null unless it is all inside one part's text (and not just spaces).
export const describe = (range: Range): Anchor | null => {
  const block = partOf(range.startContainer);
  if (!block || block !== partOf(range.endContainer) || range.collapsed) return null;
  const full = block.textContent || '';
  let start = offsetIn(block, range.startContainer, range.startOffset), end = offsetIn(block, range.endContainer, range.endOffset);
  while (start < end && /\s/.test(full[start])) start++;
  while (end > start && /\s/.test(full[end - 1])) end--;
  if (end - start < 1) return null;
  return { part: Number(block.dataset.part), quote: full.slice(start, end).slice(0, 2000), prefix: full.slice(Math.max(0, start - CONTEXT), start), suffix: full.slice(end, end + CONTEXT) };
};

// How well the text around an occurrence matches what was saved (the longer the match, the better).
const fit = (full: string, at: number, a: Anchor) => {
  let p = 0, s = 0;
  while (p < a.prefix.length && full[at - 1 - p] === a.prefix[a.prefix.length - 1 - p]) p++;
  while (s < a.suffix.length && full[at + a.quote.length + s] === a.suffix[s]) s++;
  return p + s;
};

// A text position as a (text node, offset) pair.
const point = (block: HTMLElement, at: number): [Node, number] | null => {
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const len = (n as Text).data.length;
    if (at <= seen + len) return [n, at - seen];
    seen += len;
  }
  return null;
};

// Where an anchor is in the lesson now, or null if its text is gone (the lesson changed).
export const locate = (root: HTMLElement, a: Anchor): Range | null => {
  const block = root.querySelector<HTMLElement>(`[data-part="${a.part}"]`);
  const full = block?.textContent || '';
  if (!block || !a.quote) return null;
  let best = -1, bestFit = -1;
  for (let at = full.indexOf(a.quote); at !== -1; at = full.indexOf(a.quote, at + 1)) {
    const f = fit(full, at, a);
    if (f > bestFit) { best = at; bestFit = f; }
  }
  if (best === -1) return null;
  const s = point(block, best), e = point(block, best + a.quote.length);
  if (!s || !e) return null;
  const r = document.createRange();
  r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]);
  return r;
};

// Wraps the text of a range in <mark> elements (one per text node it crosses).
export const paint = (range: Range, id: string, hasNote: boolean) => {
  const nodes: Text[] = [];
  const walk = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  for (let n = walk.currentNode instanceof Text ? walk.currentNode : walk.nextNode(); n; n = walk.nextNode()) if (range.intersectsNode(n)) nodes.push(n as Text);
  nodes.forEach((n, i) => {
    let t = n;
    if (t === range.endContainer && range.endOffset < t.data.length) t.splitText(range.endOffset);
    if (t === range.startContainer && range.startOffset > 0) t = t.splitText(range.startOffset);
    if (!t.data.length) return;
    const m = document.createElement('mark');
    m.dataset.highlight = id;
    m.className = 'hl';
    if (i === 0) { m.tabIndex = 0; m.setAttribute('aria-label', hasNote ? 'Highlight with a note' : 'Highlight'); }
    t.replaceWith(m); m.append(t);
  });
};

// Takes every mark out again, leaving the text as it was.
export const unpaint = (root: HTMLElement) => {
  const blocks = new Set<HTMLElement>();
  root.querySelectorAll<HTMLElement>('mark[data-highlight]').forEach(m => {
    const b = partOf(m); if (b) blocks.add(b);
    m.replaceWith(...m.childNodes);
  });
  blocks.forEach(b => b.normalize());
};
