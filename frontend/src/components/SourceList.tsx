import React from 'react';
import { Source } from '../types';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

const safeUrl = (url: string): string | undefined => { try { const u = new URL(url); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; } };
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

export const SourceList: React.FC<{ sources: Source[] }> = ({ sources }) => (
  <ol className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
    {sources.map((s, i) => {
      const href = safeUrl(s.url);
      return (
        <li key={s.url} id={`source-${i + 1}`} className="flex scroll-mt-6 gap-3 text-sm leading-snug">
          <span className="w-4 flex-shrink-0 text-right tabular-nums text-brand-text-muted">{i + 1}</span>
          {href
            ? <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words hover:underline">{s.title}<span className="block truncate text-brand-text-muted">{host(href)}</span></a>
            : <span className="min-w-0 break-words">{s.title}</span>}
        </li>
      );
    })}
  </ol>
);

// Links under a section to the pages that support it.
export const Cites: React.FC<{ numbers?: number[]; sources: Source[] }> = ({ numbers = [], sources }) => {
  const good = numbers.filter(n => sources[n - 1] && safeUrl(sources[n - 1].url));
  if (!good.length) return null;
  return <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-brand-text-muted">Sources{good.map(n => <Tooltip key={n}><TooltipTrigger asChild><a href={safeUrl(sources[n - 1].url)} target="_blank" rel="noopener noreferrer" aria-label={`Source ${n}: ${sources[n - 1].title}`} className="chip tabular-nums hover:bg-brand-text/20 hover:text-brand-text">{n}</a></TooltipTrigger><TooltipContent>{sources[n - 1].title}</TooltipContent></Tooltip>)}</p>;
};
