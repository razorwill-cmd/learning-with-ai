import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

type Place = 'below-start' | 'below-end' | 'above-start';
const PLACE: Record<Place, string> = { 'below-start': 'left-0 top-full mt-2', 'below-end': 'right-0 top-full mt-2', 'above-start': 'left-0 bottom-full mb-2' };

// Shared look for a link or button inside a Menu.
export const menuItem = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-surface-light';

interface MenuProps {
  label: React.ReactNode;
  ariaLabel?: string;
  place?: Place;
  buttonClassName?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

// A button that shows a small panel below or above it. Escape or a click outside closes it
// and puts focus back on the button; choosing a link or button inside closes it too.
// The panel never runs off the side of the window: it slides back in, and is never wider than the window.
export const Menu: React.FC<MenuProps> = ({ label, ariaLabel, place = 'below-end', buttonClassName = 'btn-quiet', panelClassName = 'w-60', children }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  // Before it paints: slide the panel back inside the window if it would cross an edge.
  useLayoutEffect(() => {
    const p = panel.current;
    if (!open || !p) return;
    p.style.transform = '';
    const r = p.getBoundingClientRect(), edge = 8, width = document.documentElement.clientWidth;
    const dx = r.right > width - edge ? Math.max(edge - r.left, width - edge - r.right) : r.left < edge ? edge - r.left : 0;
    if (dx) p.style.transform = `translateX(${dx}px)`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  return (
    <div ref={root} className="relative" onBlur={e => { if (open && e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button ref={button} type="button" className={buttonClassName} aria-label={ariaLabel} aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>{label}</button>
      {open && (
        <div ref={panel} id={id} className={`card absolute z-40 max-w-[calc(100vw-1rem)] p-2 shadow-float ${PLACE[place]} ${panelClassName}`} onClick={e => { if ((e.target as HTMLElement).closest('a, button')) { setOpen(false); requestAnimationFrame(() => button.current?.focus()); } }}>
          {children}
        </div>
      )}
    </div>
  );
};
