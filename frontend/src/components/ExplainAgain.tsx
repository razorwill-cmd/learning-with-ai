import React, { useState } from 'react';
import * as db from '../services/db';
import { renderMarkdown } from '../lib/markdown';
import { Menu, menuItem } from './Menu';
import { Diagram } from './LessonMedia';
import { LightBulbIcon } from './icons/LightBulbIcon';

const WAYS = [
  { way: 'simpler', label: 'Simpler' },
  { way: 'example', label: 'With an example' },
  { way: 'analogy', label: 'Another analogy' },
  { way: 'visual', label: 'Visually (diagram)' },
] as const;

const splitMermaid = (text: string) => text.split(/(```mermaid\n[\s\S]*?\n```)/g);

// Under a lesson section: one small menu to ask for the same idea explained another way. Not saved; about 1 cent each.
export const ExplainAgain: React.FC<{ planTitle: string; lessonTitle: string; header?: string; content: string }> = ({ planTitle, lessonTitle, header, content }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [answer, setAnswer] = useState<{ way: string; text: string } | null>(null);
  const [error, setError] = useState('');
  const ask = async (way: string) => {
    setBusy(way); setError('');
    try {
      const r = await db.aiTask<{ explanation: string }>('explain', { planTitle, lessonTitle, header, content, way });
      setAnswer({ way, text: r.explanation });
    } catch (e: any) {
      setError(e?.message || 'That did not work. Please try again.');
    } finally { setBusy(null); }
  };
  return (
    <div className="mt-3 max-w-[75ch]">
      <Menu place="below-start" panelClassName="w-56" buttonClassName="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
        label={busy ? <span className="shimmer">Thinking…</span> : <><LightBulbIcon className="h-4 w-4" />Explain differently</>}>
        {WAYS.map(w => <button key={w.way} onClick={() => ask(w.way)} disabled={!!busy} aria-pressed={answer?.way === w.way} className={menuItem}>{w.label}</button>)}
      </Menu>
      {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
      {answer && (
        <div className="mt-3 space-y-3 rounded-xl border border-brand-border border-l-4 border-l-brand-gold bg-brand-well p-5" aria-live="polite">
          {splitMermaid(answer.text).map((part, i) => {
            const m = part.match(/^```mermaid\n([\s\S]*?)\n```$/);
            if (m) return <Diagram key={i} code={m[1].trim()} />;
            return part.trim() ? <div key={i} className="prose max-w-none text-[16px] leading-[1.7]" dangerouslySetInnerHTML={{ __html: renderMarkdown(part) }} /> : null;
          })}
          <button onClick={() => setAnswer(null)} className="mt-1 text-sm text-brand-text-muted hover:text-brand-text">Hide</button>
        </div>
      )}
    </div>
  );
};
