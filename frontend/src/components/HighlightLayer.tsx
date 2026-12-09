import React, { RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as db from '../services/db';
import { describe, locate, paint, unpaint } from '../lib/highlights';
import { scrollBehavior } from '../lib/motion';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';

type Box = { top: number; bottom: number; left: number; width: number };
type Editor = { kind: 'new'; anchor: db.Anchor; box: Box } | { kind: 'edit'; id: string; box: Box };
const boxOf = (r: DOMRect): Box => ({ top: r.top, bottom: r.bottom, left: r.left, width: r.width });

// Below the passage (phones show their own menu above a selection), or above it when there's no room; on screen.
const place = (box: Box, w: number, h: number): React.CSSProperties => {
  const below = box.bottom + 8 + h < window.innerHeight;
  return { top: Math.max(8, below ? box.bottom + 8 : box.top - 8 - h), left: Math.min(Math.max(8, box.left + box.width / 2 - w / 2), window.innerWidth - w - 8) };
};

// Highlights in a lesson: select text to highlight it or add a note; click (or Enter on) a highlight to edit its
// note or remove it. `root` holds the lesson's parts; `parts` changes when the lesson's text does.
export const HighlightLayer: React.FC<{ planId: string; lessonId: string; root: RefObject<HTMLElement | null>; parts: unknown }> = ({ planId, lessonId, root, parts }) => {
  const [list, setList] = useState<db.Highlight[]>([]);
  const [bar, setBar] = useState<{ anchor: db.Anchor; box: Box } | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = useRef<string | null>(null);
  const painted = useRef<{ parts: unknown; sig: string }>({ parts: null, sig: '' });
  const noteBox = useRef<HTMLTextAreaElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    db.getLessonHighlights(planId, lessonId).then(l => { if (live) setList(l); }).catch(() => undefined);
    return () => { live = false; };
  }, [planId, lessonId]);

  // Paint after every render of the lesson's text; a passage that's gone (the lesson changed) is simply not shown.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // Only when the highlights or the lesson's text changed: repainting would drop a selection in progress, or the
    // focus on a highlight. Avoid JSON.stringify of the whole lesson body on every layout pass.
    const sig = list.map(h => `${h.id}:${h.note ? 1 : 0}`).join('|');
    const changed = painted.current.parts !== parts || painted.current.sig !== sig;
    const intact = !list.length || list.every(h => el.querySelector(`mark[data-highlight="${CSS.escape(h.id)}"]`) || !locate(el, h));
    if (changed || !intact) {
      if (list.length || painted.current.sig) unpaint(el);
      for (const h of list) { const r = locate(el, h); if (r) paint(r, h.id, Boolean(h.note)); }
      painted.current = { parts, sig };
    }
    // Arriving from Notes (?highlight=ID): bring it into view once, with a brief flash.
    const want = new URLSearchParams(window.location.search).get('highlight');
    if (want && shown.current !== want) {
      const m = el.querySelector<HTMLElement>(`mark[data-highlight="${CSS.escape(want)}"]`);
      if (m) { shown.current = want; m.scrollIntoView({ block: 'center', behavior: scrollBehavior() }); el.querySelectorAll(`mark[data-highlight="${CSS.escape(want)}"]`).forEach(x => x.classList.add('hl-flash')); }
    }
  }, [list, parts, root]);

  // A selection inside the lesson's text offers the bar.
  const update = useCallback(() => {
    const sel = window.getSelection(), el = root.current;
    if (!sel || !el || sel.isCollapsed || !sel.rangeCount || !el.contains(sel.anchorNode)) return setBar(prev => (prev === null ? prev : null));
    const range = sel.getRangeAt(0).cloneRange();
    // A triple-click on a part's last paragraph ends the selection just past its text: keep it to that part.
    const block = (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.closest('[data-part]');
    if (block && !block.contains(range.endContainer)) range.setEnd(block, block.childNodes.length);
    const anchor = describe(range);
    setBar(anchor ? { anchor, box: boxOf(range.getBoundingClientRect()) } : null);
  }, [root]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(t); t = setTimeout(update, 120); };
    document.addEventListener('selectionchange', soon);
    const el = root.current;
    el?.addEventListener('mouseup', update); el?.addEventListener('keyup', soon);
    return () => { clearTimeout(t); document.removeEventListener('selectionchange', soon); el?.removeEventListener('mouseup', update); el?.removeEventListener('keyup', soon); };
  }, [update, root]);

  // Only listen to global capture scroll while the selection toolbar is visible.
  const barVisible = bar !== null;
  useEffect(() => {
    if (!barVisible) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(t); t = setTimeout(update, 120); };
    window.addEventListener('scroll', soon, true);
    return () => { clearTimeout(t); window.removeEventListener('scroll', soon, true); };
  }, [barVisible, update]);

  // Clicking (or Enter on) a highlight opens its note.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const open = (target: EventTarget | null) => {
      const m = (target as Element | null)?.closest?.<HTMLElement>('mark[data-highlight]');
      if (!m || m.closest('a') || window.getSelection()?.isCollapsed === false) return false; // a link inside works as a link
      const h = list.find(x => x.id === m.dataset.highlight);
      if (!h) return false;
      setBar(null); setNote(h.note); setEditor({ kind: 'edit', id: h.id, box: boxOf(m.getBoundingClientRect()) });
      return true;
    };
    const click = (e: MouseEvent) => { open(e.target); };
    const key = (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && open(e.target)) e.preventDefault(); };
    el.addEventListener('click', click); el.addEventListener('keydown', key);
    return () => { el.removeEventListener('click', click); el.removeEventListener('keydown', key); };
  }, [list, root]);

  const close = useCallback(() => {
    const back = editor?.kind === 'edit' ? root.current?.querySelector<HTMLElement>(`mark[data-highlight="${CSS.escape(editor.id)}"][tabindex]`) : null;
    setEditor(null); setNote('');
    back?.focus();
  }, [editor, root]);
  useEffect(() => {
    if (!editor) return;
    noteBox.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    // A tap or click anywhere else closes it (phones have no Escape key); on a highlight it opens that one instead.
    const away = (e: MouseEvent) => { const t = e.target as Element | null; if (!pop.current?.contains(t) && !t?.closest?.('mark[data-highlight]')) close(); };
    document.addEventListener('keydown', key);
    document.addEventListener('mousedown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', away); };
  }, [editor, close]);

  const save = async (anchor: db.Anchor, withNote = '') => {
    setBusy(true);
    try {
      const h = await db.addHighlight(planId, lessonId, { ...anchor, note: withNote });
      setList(l => [...l, h]); setBar(null); setEditor(null); setNote('');
      window.getSelection()?.removeAllRanges();
    } catch (e: any) { notify(e?.message || 'The highlight wasn’t saved. Try again.', 'error'); }
    finally { setBusy(false); }
  };
  const saveNote = async () => {
    if (!editor) return;
    if (editor.kind === 'new') return save(editor.anchor, note);
    setBusy(true);
    try { const h = await db.setHighlightNote(editor.id, note); setList(l => l.map(x => (x.id === h.id ? h : x))); close(); }
    catch (e: any) { notify(e?.message || 'The note wasn’t saved. Try again.', 'error'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (editor?.kind !== 'edit') return;
    setBusy(true);
    try { await db.removeHighlight(editor.id); setList(l => l.filter(x => x.id !== editor.id)); setEditor(null); setNote(''); }
    catch (e: any) { notify(e?.message || 'The highlight wasn’t removed. Try again.', 'error'); }
    finally { setBusy(false); }
  };

  return createPortal(<>
    {bar && !editor && (
      <div role="toolbar" aria-label="Highlight" onMouseDown={e => e.preventDefault()} style={place(bar.box, 220, 44)}
        className="appear fixed z-40 flex gap-1 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md">
        <button type="button" disabled={busy} onClick={() => save(bar.anchor)} className="rounded-md px-3 py-1.5 font-medium hover:bg-brand-text/[.07]">Highlight</button>
        <button type="button" disabled={busy} onClick={() => { setNote(''); setEditor({ kind: 'new', anchor: bar.anchor, box: bar.box }); }} className="rounded-md px-3 py-1.5 font-medium hover:bg-brand-text/[.07]">Add note</button>
      </div>
    )}
    {editor && (
      <div ref={pop} role="dialog" aria-label={editor.kind === 'new' ? 'Highlight with a note' : 'Highlight'} style={place(editor.box, 320, 260)}
        className="sheen appear fixed z-40 w-[320px] max-w-[calc(100vw-16px)] rounded-xl border border-brand-border bg-brand-surface p-4 text-brand-text shadow-float">
        <label htmlFor="highlight-note" className="text-sm text-brand-text-muted">Note</label>
        <Textarea className="mt-1.5 resize-y" id="highlight-note" ref={noteBox} value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={4000} placeholder="Why this matters to you" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" className="px-4 py-2" type="button" disabled={busy} onClick={saveNote}>Save</Button>
          {editor.kind === 'edit' && <button type="button" disabled={busy} onClick={remove} className="rounded-md px-3 py-2 text-sm text-brand-bad hover:bg-brand-bad/10">Remove highlight</button>}
          <button type="button" onClick={close} className="ml-auto rounded-md px-3 py-2 text-sm text-brand-text-muted hover:text-brand-text">Cancel</button>
        </div>
      </div>
    )}
  </>, document.body);
};
