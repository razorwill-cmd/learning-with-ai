import { useState } from 'react';

// For a pop-up: remembers what had focus when it opened, and its onCloseAutoFocus sends focus back there. Radix does
// this itself, but under React's StrictMode (development) its second mount records a spot inside the pop-up instead,
// so focus fell to the page body on close. Pass `open` when the component stays mounted while closed.
export const useReturnFocus = (open = true) => {
  const [opener, setOpener] = useState<HTMLElement | null>(() => (open ? (document.activeElement as HTMLElement | null) : null));
  const [was, setWas] = useState(open);
  if (open !== was) { setWas(open); if (open) setOpener(document.activeElement as HTMLElement | null); } // read while rendering, before focus moves
  return (e: Event) => {
    if (!opener || opener === document.body || !opener.isConnected) return;
    e.preventDefault();
    opener.focus({ preventScroll: true });
  };
};
