import React from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Toaster } from '@/src/components/ui/sonner';

// Short messages in the app's own style, instead of the browser's alert() pop-up: shadcn/ui's Sonner toasts.
// notify() can be called from anywhere (hooks, helpers); the host shows the newest three.
type Kind = 'error' | 'info';
export const notify = (text: string, kind: Kind = 'error') => {
  if (kind === 'error') toast.error(text, { id: text, duration: 8000 });
  else toast(text, { id: text, duration: 5000 });
};

// Notices stay audible while a dialog hides the rest of the page from screen readers (Radix skips this marker), and
// can still be closed while it keeps the rest from being clicked.
export const ToastHost: React.FC = () =>
  createPortal(<div data-radix-aria-hidden-exclude="" data-toasts className="pointer-events-auto"><Toaster position="bottom-center" visibleToasts={3} closeButton /></div>, document.body);
