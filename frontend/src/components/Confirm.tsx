import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { holdInert } from '../lib/inert';

export interface ConfirmOptions {
  title: string;
  body: string;
  action: string; // names the action: "Delete plan", not "OK"
  danger?: boolean; // red action button for things that can't be undone
  backup?: () => void; // offers "Export a backup first" (keeps the dialog open)
}
type Ask = (options: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<Ask>(async () => false);

// Ask before doing something that matters: `if (!(await confirm({...}))) return;`
export const useConfirm = () => useContext(Ctx);

// The app's own confirmation dialog, used instead of the browser's confirm() pop-up, which can't
// explain much or match the app. The page behind is blurred and unreachable; Cancel has focus.
const Dialog: React.FC<{ o: ConfirmOptions; onDone: (ok: boolean) => void }> = ({ o, onDone }) => {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const release = overlay.current ? holdInert(overlay.current) : () => {};
    cancel.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone(false); };
    document.addEventListener('keydown', key);
    return () => { release(); document.removeEventListener('keydown', key); };
  }, [onDone]);
  return createPortal(
    <div ref={overlay} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/30 backdrop-blur-md sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onDone(false); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={`${id}-t`} aria-describedby={`${id}-b`} className="appear w-full rounded-t-[14px] border border-brand-border bg-brand-surface p-5 text-brand-text shadow-float sm:max-w-md sm:rounded-[14px]">
        <h2 id={`${id}-t`} className="text-base font-semibold">{o.title}</h2>
        <p id={`${id}-b`} className="mt-2 text-sm text-brand-text-muted">{o.body}</p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {o.backup && <button type="button" onClick={o.backup} className="btn-quiet mr-auto px-3">Export a backup first</button>}
          <button ref={cancel} type="button" onClick={() => onDone(false)} className="btn-quiet">Cancel</button>
          <button type="button" onClick={() => onDone(true)} className={o.danger ? 'btn-danger' : 'btn-primary'}>{o.action}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  type Pending = { id: number; o: ConfirmOptions; resolve: (ok: boolean) => void; opener: HTMLElement | null };
  // The question on screen lives in a ref, so answering it has no side effects inside a state update.
  const current = useRef<Pending | null>(null);
  const [open, setOpen] = useState<Pending | null>(null);
  const ask = useCallback<Ask>(o => new Promise(resolve => {
    const before = current.current;
    before?.resolve(false); // a new question replaces one still open, which counts as Cancel
    const next = { id: (before?.id ?? 0) + 1, o, resolve, opener: before ? before.opener : (document.activeElement as HTMLElement | null) };
    current.current = next;
    setOpen(next);
  }), []);
  const done = useCallback((ok: boolean) => {
    const cur = current.current;
    if (!cur) return;
    current.current = null;
    setOpen(null);
    cur.resolve(ok);
    requestAnimationFrame(() => cur.opener?.focus?.());
  }, []);
  return <Ctx.Provider value={ask}>{children}{open && <Dialog key={open.id} o={open.o} onDone={done} />}</Ctx.Provider>;
};
