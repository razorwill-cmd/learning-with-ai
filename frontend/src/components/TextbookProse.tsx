import { useEffect, useMemo, useRef, useState } from 'react';
import { renderMarkdown } from '../lib/markdown';
import { getTextbookPage } from '../services/db';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';

const citations = /\b(?:pp?\.\s*|pages?\s+)(\d{1,4})\b(?:\s*[-–—]\s*(\d{1,4})\b)?/gi;

// Work on sanitized text nodes so links, code samples and the text offsets used by highlights stay intact.
function citePages(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (node.parentElement?.closest('a, code, pre, kbd, samp, textarea, select')) continue;
    const text = node.data;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    for (const match of text.matchAll(citations)) {
      const first = Number(match[1]), last = Number(match[2] ?? match[1]);
      if (first < 1 || last > 1000 || last < first) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.firstPage = String(first);
      button.dataset.lastPage = String(last);
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-label', `Read textbook ${match[0]}`);
      button.className = 'font-medium text-brand-gold-text underline underline-offset-2';
      button.textContent = match[0];
      fragment.append(text.slice(offset, match.index), button);
      offset = match.index! + match[0].length;
    }
    if (offset) {
      fragment.append(text.slice(offset));
      node.replaceWith(fragment);
    }
  }
  return template.innerHTML;
}

function PageText({ planId, page }: { planId: string; page: number }) {
  const [passage, setPassage] = useState<{ name: string; text: string }>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getTextbookPage(planId, page, controller.signal).then(value => {
      if (!controller.signal.aborted) setPassage(value);
    }).catch(e => {
      if (!controller.signal.aborted) setError(e.message || 'Could not load the textbook page.');
    });
    return () => controller.abort();
  }, [planId, page, attempt]);
  if (error) return <div role="status"><p>{error}</p><Button variant="link" onClick={() => { setError(''); setAttempt(n => n + 1); }}>Try again</Button></div>;
  if (!passage) return <p role="status">Loading textbook page…</p>;
  return <><DialogDescription>{passage.name}</DialogDescription><div tabIndex={0} aria-label={`Text from page ${page}`} className="min-h-0 overflow-y-auto whitespace-pre-wrap break-words leading-relaxed">{passage.text}</div></>;
}

export function TextbookProse({ text, planId, className, partIndex }: { text: string; planId?: string; className: string; partIndex?: number }) {
  const html = useMemo(() => {
    const safe = renderMarkdown(text);
    return { __html: planId ? citePages(safe) : safe };
  }, [text, planId]);
  const [range, setRange] = useState<{ first: number; last: number; page: number }>();
  const trigger = useRef<HTMLButtonElement | null>(null);
  return <>
    <div data-part={partIndex} className={className} dangerouslySetInnerHTML={html} onClick={planId ? e => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-first-page]');
      if (!button) return;
      trigger.current = button;
      const first = Number(button.dataset.firstPage);
      setRange({ first, last: Number(button.dataset.lastPage), page: first });
    } : undefined} />
    {range && planId && <Dialog open onOpenChange={open => { if (!open) setRange(undefined); }}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[85dvh] max-w-xl flex-col" onCloseAutoFocus={e => { e.preventDefault(); trigger.current?.focus({ preventScroll: true }); }}>
        <DialogTitle>Textbook page {range.page}</DialogTitle>
        <PageText key={`${planId}-${range.page}`} planId={planId} page={range.page} />
        {range.first !== range.last && <div className="flex justify-between">
          <Button variant="outline" disabled={range.page === range.first} onClick={() => setRange({ ...range, page: range.page - 1 })}>Previous page</Button>
          <Button variant="outline" disabled={range.page === range.last} onClick={() => setRange({ ...range, page: range.page + 1 })}>Next page</Button>
        </div>}
      </DialogContent>
    </Dialog>}
  </>;
}
