import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { labels, reorderTiles, type Tile, type Widget } from '../lib/dashboard';

type Drag = { id: Widget; items: Tile[]; x: number; y: number };

export function useDashboardDrag(items: Tile[], commit: (items: Tile[]) => void) {
  const [drag, setDrag] = useState<Drag>();
  const [announcement, setAnnouncement] = useState('');
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  function move(id: Widget, next: Tile[], list: boolean) {
    if (next === items) return;
    commit(next);
    const shown = list ? next : next.filter(t => !t.hidden);
    setAnnouncement(labels[id] + ' moved to position ' + (shown.findIndex(t => t.id === id) + 1) + ' of ' + shown.length);
  }

  function start(event: PointerEvent<HTMLElement>, id: Widget, list: boolean) {
    if (!event.isPrimary || event.button !== 0 || cleanup.current) return;
    const group = event.currentTarget.closest<HTMLElement>('[data-sort-group]')!;
    const scroll = group.closest<HTMLElement>('.layout-list, .layout-preview, .page')!;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const initialScroll = scroll.scrollTop;
    // Use stable slots. Re-measuring after a full row moves can swap the same pair back and forth.
    const slots = Array.from(group.querySelectorAll<HTMLElement>(':scope > [data-widget]'))
      .filter(el => el.offsetHeight)
      .map(el => ({ id: el.dataset.widget as Widget, box: el.getBoundingClientRect() }));
    if (slots.length < 2) return;
    event.preventDefault();
    group.setPointerCapture(pointerId);
    let moving = false, frame = 0, x = startX, y = startY;
    let next = items;
    const controller = new AbortController();
    const { signal } = controller;
    function stop() {
      controller.abort();
      cancelAnimationFrame(frame);
      if (group.hasPointerCapture(pointerId)) group.releasePointerCapture(pointerId);
      cleanup.current = null;
    }
    cleanup.current = stop;
    function cancel() {
      stop();
      setDrag(undefined);
    }
    function update() {
      cancelAnimationFrame(frame);
      const bounds = scroll.getBoundingClientRect();
      const top = Math.max(0, bounds.top), bottom = Math.min(window.innerHeight, bounds.bottom);
      const inside = x >= bounds.left && x <= bounds.right && y >= top && y <= bottom;
      if (inside) {
        const edge = Math.min(56, (bottom - top) / 5);
        const speed = Math.max(0, y - bottom + edge) - Math.max(0, top + edge - y);
        if (speed) {
          const before = scroll.scrollTop;
          scroll.scrollTop += Math.sign(speed) * Math.ceil(Math.abs(speed) / 4);
          if (before !== scroll.scrollTop) frame = requestAnimationFrame(update);
        }
      }
      const localY = y + scroll.scrollTop - initialScroll;
      let target = id, nearest = Infinity;
      if (inside) for (const slot of slots) {
        const b = slot.box;
        const distance = Math.hypot(Math.max(0, b.left - x, x - b.right), Math.max(0, b.top - localY, localY - b.bottom));
        if (distance < nearest) { nearest = distance; target = slot.id; }
      }
      next = reorderTiles(items, id, target, list);
      setDrag({ id, items: next, x, y });
    }
    group.addEventListener('pointermove', e => {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (!moving && Math.hypot(x - startX, y - startY) < 5) return;
      moving = true;
      update();
    }, { signal });
    group.addEventListener('pointerup', e => {
      if (e.pointerId !== pointerId) return;
      if (moving) move(id, next, list);
      cancel();
    }, { signal });
    group.addEventListener('lostpointercapture', e => { if (e.pointerId === pointerId) cancel(); }, { signal });
    group.addEventListener('pointercancel', e => { if (e.pointerId === pointerId) cancel(); }, { signal });
    window.addEventListener('blur', cancel, { signal });
    window.addEventListener('resize', cancel, { signal });
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }, { signal, capture: true });
  }

  function handle(id: Widget, list = false) {
    return {
      'aria-label': 'Drag ' + labels[id],
      title: 'Drag to move or use the arrow keys',
      onPointerDown: (event: PointerEvent<HTMLElement>) => start(event, id, list),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        const shown = list ? items : items.filter(t => !t.hidden);
        const i = shown.findIndex(t => t.id === id);
        const offsets: Record<string, number> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1, Home: -i, End: shown.length - 1 - i };
        if (!Object.prototype.hasOwnProperty.call(offsets, e.key) || cleanup.current) return;
        e.preventDefault();
        const target = shown[i + offsets[e.key]];
        if (!target) return;
        const grip = e.currentTarget;
        move(id, reorderTiles(items, id, target.id, list), list);
        requestAnimationFrame(() => {
          if (grip.isConnected) {
            grip.focus({ preventScroll: true });
            grip.scrollIntoView({ block: 'nearest' });
          }
        });
      },
    };
  }
  return { handle, drag, announcement, move };
}
