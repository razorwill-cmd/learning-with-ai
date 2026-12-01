// While a pop-up, dialog or drawer is open, nothing behind it may be reached: every other child of <body>
// (the app, and pages like the transcript that render outside it) is marked inert. Several overlays can be
// open at once and close in any order, so each element counts how many overlays hold it and is only freed
// when the last one lets go. Release in the overlay's effect cleanup, so leaving the page always frees it.
const holds = new Map<Element, number>();

export const holdInert = (overlay: Element): (() => void) => {
  // Notices (data-live-layer) stay live: an error raised inside a dialog must still be heard and dismissable.
  const others = [...document.body.children].filter(e => !e.contains(overlay) && e.tagName !== 'SCRIPT' && !e.hasAttribute('data-live-layer'));
  for (const e of others) {
    const n = holds.get(e) || 0;
    if (!n) e.setAttribute('inert', '');
    holds.set(e, n + 1);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const e of others) {
      const n = (holds.get(e) || 1) - 1;
      if (n <= 0) { holds.delete(e); e.removeAttribute('inert'); } else holds.set(e, n);
    }
  };
};
