import { useEffect, useRef } from 'react';

const script = (html: string) => html.match(/assets\/index-[\w-]+\.js/)?.[0];
const mine = script(document.documentElement.innerHTML);

// When a newer version of the app is on the server, loads it the next time you move to another page.
// `isSafe` is false while something only this tab knows about, such as a conversation, would be lost.
export const useAutoUpdate = (pathname: string, isSafe: boolean) => {
  const safe = useRef(isSafe);
  safe.current = isSafe;
  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return; }
    if (!mine) return;
    let moved = false;
    fetch('/index.html', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(html => {
      const latest = script(html);
      if (!moved && safe.current && latest && latest !== mine && window.location.pathname === pathname) window.location.reload();
    }).catch(() => undefined);
    return () => { moved = true; };
  }, [pathname]);
};
