import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/src/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/src/components/ui/button';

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

// The app's own confirmation dialog (shadcn/ui AlertDialog), used instead of the browser's confirm() pop-up,
// which can't explain much or match the app. The page behind is unreachable; Cancel has focus.
const Dialog: React.FC<{ o: ConfirmOptions; onDone: (ok: boolean) => void }> = ({ o, onDone }) => {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open onOpenChange={open => { if (!open) onDone(false); }}>
      <AlertDialogContent onOpenAutoFocus={e => { e.preventDefault(); cancel.current?.focus(); }} onCloseAutoFocus={e => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle>{o.title}</AlertDialogTitle>
          <AlertDialogDescription>{o.body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {o.backup && <Button type="button" variant="outline" className="sm:mr-auto" onClick={o.backup}>Export a backup first</Button>}
          <AlertDialogCancel ref={cancel} onClick={() => onDone(false)}>Cancel</AlertDialogCancel>
          <AlertDialogAction className={o.danger ? buttonVariants({ variant: 'destructive' }) : undefined} onClick={() => onDone(true)}>{o.action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
