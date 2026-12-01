import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from './icons/XIcon';

// Short messages in the app's own style, instead of the browser's alert() pop-up. notify() can be called from
// anywhere (hooks, helpers); the host shows the newest three for a few seconds each.
type Item = { id: number; text: string; kind: 'error' | 'info' };
let push: ((text: string, kind: Item['kind']) => void) | null = null;
export const notify = (text: string, kind: Item['kind'] = 'error') => { if (push) push(text, kind); else console.error(text); };

export const ToastHost: React.FC = () => {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    let n = 0;
    push = (text, kind) => {
      const id = ++n;
      setItems(xs => [...xs.filter(x => x.text !== text).slice(-2), { id, text, kind }]);
      setTimeout(() => setItems(xs => xs.filter(x => x.id !== id)), kind === 'error' ? 8000 : 5000);
    };
    return () => { push = null; };
  }, []);
  const close = (id: number) => setItems(xs => xs.filter(x => x.id !== id));
  return createPortal(
    <div data-live-layer className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4">
      {items.map(t => (
        <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className="appear pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-[12px] border border-brand-border bg-brand-surface px-4 py-3 text-sm text-brand-text shadow-float">
          <span className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${t.kind === 'error' ? 'bg-brand-bad' : 'bg-brand-gold'}`} aria-hidden="true" />
          <p className="min-w-0 flex-1 break-words">{t.text}</p>
          <button type="button" onClick={() => close(t.id)} aria-label="Dismiss" className="-mr-1 grid h-6 w-6 flex-shrink-0 place-items-center rounded-full text-brand-text-muted hover:text-brand-text"><XIcon className="h-4 w-4" /></button>
        </div>
      ))}
    </div>,
    document.body,
  );
};
