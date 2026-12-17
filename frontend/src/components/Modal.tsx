import React from 'react';
import { useReturnFocus } from '@/src/hooks/use-return-focus';
import { Dialog, DialogContent, DialogTitle } from '@/src/components/ui/dialog';
import { cn } from '@/src/lib/utils';

interface ModalProps {
  label: string; // names the window for screen readers
  onClose: () => void;
  className?: string; // the window's size and layout
  outside?: boolean; // a click outside closes it (false: the window holds work in progress)
  escape?: boolean; // Escape closes it (false: the window handles Escape itself, or holds work in progress)
  closeButton?: boolean; // shadcn's X in the corner (off: the window has its own Close)
  children: React.ReactNode;
}

// The app's pop-up windows, on shadcn/ui's Dialog: the dimmed page behind, focus kept inside, back to where it was after.
export const Modal: React.FC<ModalProps> = ({ label, onClose, className, outside = true, escape = true, closeButton = false, children }) => {
  const returnFocus = useReturnFocus();
  return (
  <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent
      onCloseAutoFocus={returnFocus}
      aria-describedby={undefined}
      showCloseButton={closeButton}
      onInteractOutside={e => { if (!outside || (e.target as HTMLElement | null)?.closest('[data-toasts]')) e.preventDefault(); }} // a notice over the window isn't outside it
      onEscapeKeyDown={escape ? undefined : e => e.preventDefault()}
      className={cn('block max-h-[90dvh] w-[calc(100%-1.5rem)] gap-0 overflow-y-auto rounded-lg p-0', className)}
    >
      <DialogTitle className="sr-only">{label}</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>
  );
};
