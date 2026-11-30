import React, { useEffect, useId, useRef, useState } from 'react';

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
export const Menu: React.FC<MenuProps> = ({ label, ariaLabel, place = 'below-end', buttonClassName = 'btn-quiet', panelClassName = 'w-60', children }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button ref={button} type="button" className={buttonClassName} aria-label={ariaLabel} aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>{label}</button>
      {open && (
        <div id={id} className={`card absolute z-40 p-2 shadow-float ${PLACE[place]} ${panelClassName}`} onClick={e => { if ((e.target as HTMLElement).closest('a, button')) setOpen(false); }}>
          {children}
        </div>
      )}
    </div>
  );
};
