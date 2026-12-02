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

// The one part's text a selection touches, or null when it touches none or more than one. A selection that starts
// or ends just outside that text (on the section's heading, say) counts as the text it covers.
const blockOf = (range: Range): HTMLElement | null => {
  const start = partOf(range.startContainer);
  if (start && start === partOf(range.endContainer)) return start;
  const common = range.commonAncestorContainer;
  const within = (common instanceof Element ? common : common.parentElement)?.querySelectorAll<HTMLElement>('[data-part]') ?? [];
  const touched = [...within].filter(b => range.intersectsNode(b) && (b.textContent || '').trim());
  return touched.length === 1 ? touched[0] : null; // (a part holding either end is always among those touched)
};

// The selection as an anchor, or null unless it covers one part's text (and not just spaces); what lies outside that
// text, such as the heading above it, is left out.
export const describe = (range: Range): Anchor | null => {
  if (range.collapsed) return null;
  const block = blockOf(range);
  if (!block) return null;
  const inside = document.createRange();
  inside.selectNodeContents(block);
  const r = range.cloneRange();
  if (r.compareBoundaryPoints(Range.START_TO_START, inside) < 0) r.setStart(block, 0);
  if (r.compareBoundaryPoints(Range.END_TO_END, inside) > 0) r.setEnd(block, block.childNodes.length);
  const full = block.textContent || '';
  let start = offsetIn(block, r.startContainer, r.startOffset), end = offsetIn(block, r.endContainer, r.endOffset);
  while (start < end && /\s/.test(full[start])) start++;
  while (end > start && /\s/.test(full[end - 1])) end--;
  if (end - start < 1) return null;
  const clampedEnd = Math.min(end, start + 2000);
  return { part: Number(block.dataset.part), quote: full.slice(start, clampedEnd), prefix: full.slice(Math.max(0, start - CONTEXT), start), suffix: full.slice(clampedEnd, clampedEnd + CONTEXT) };
};

// How well the text around an occurrence matches what was saved (the longer the match, the better).
const fit = (full: string, at: number, a: Anchor) => {
  let p = 0, s = 0;
  while (p < a.prefix.length && full[at - 1 - p] === a.prefix[a.prefix.length - 1 - p]) p++;
  while (s < a.suffix.length && full[at + a.quote.length + s] === a.suffix[s]) s++;
  return p + s;
};

// Where the passage is in a part's text now, or -1 when it's gone. The same words elsewhere don't count: some of
// the text saved around it must still be there too (all of it when it was short), so a rewrite never moves a
// highlight onto other words. The Notes page uses this as well, to say a passage changed.
export const findIn = (full: string, a: Anchor): number => {
  if (!a.quote) return -1;
  const need = Math.min(12, a.prefix.length + a.suffix.length);
  let best = -1, bestFit = -1;
  for (let at = full.indexOf(a.quote); at !== -1; at = full.indexOf(a.quote, at + 1)) {
    const f = fit(full, at, a);
    if (f > bestFit) { best = at; bestFit = f; }
  }
  return bestFit >= need ? best : -1;
};

// A text position as a (text node, offset) pair. A start between two nodes goes at the start of the next one, so
// the first mark painted holds text (and can take keyboard focus).
const point = (block: HTMLElement, at: number, start: boolean): [Node, number] | null => {
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let seen = 0, last: Node | null = null;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const len = (n as Text).data.length;
    if (start ? at < seen + len : at <= seen + len) return [n, at - seen];
    seen += len; last = n;
  }
  return start || !last ? null : [last, (last as Text).data.length];
};

// Where an anchor is in the lesson now, or null if its text is gone (the lesson changed).
export const locate = (root: HTMLElement, a: Anchor): Range | null => {
  const block = root.querySelector<HTMLElement>(`[data-part="${a.part}"]`);
  if (!block) return null;
  const best = findIn(block.textContent || '', a);
  if (best === -1) return null;
  const s = point(block, best, true), e = point(block, best + a.quote.length, false);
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
  let first = true;
  nodes.forEach(n => {
    let t = n;
    if (t === range.endContainer && range.endOffset < t.data.length) t.splitText(range.endOffset);
    if (t === range.startContainer && range.startOffset > 0) t = t.splitText(range.startOffset);
    if (!t.data.length) return;
    const m = document.createElement('mark');
    m.dataset.highlight = id;
    m.className = 'hl';
    // The first piece is the one keyboard users reach (Enter opens the note).
    if (first) { m.tabIndex = 0; m.title = hasNote ? 'Highlight with a note (Enter to open)' : 'Highlight (Enter to add a note)'; first = false; }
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
