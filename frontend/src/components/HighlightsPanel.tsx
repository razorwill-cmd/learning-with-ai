import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { LearningPlan } from '../types';
import { renderMarkdown } from '../lib/markdown';
import { findIn } from '../lib/highlights';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { notify } from './Toast';

// The text a lesson part shows, as the lesson page renders it (parsed without loading any pictures); null when
// the lesson isn't loaded here, so nothing is guessed. Worked out once per part, however many highlights it has.
const partTexts = (plans: LearningPlan[]) => {
  const lessons = new Map(plans.flatMap(p => p.modules.flatMap(m => m.lessons.map(l => [l.id, l] as const))));
  const cache = new Map<string, string>();
  return (lessonId: string, part: number): string | null => {
    const l = lessons.get(lessonId);
    if (!l) return null;
    const key = `${lessonId}:${part}`;
    if (!cache.has(key)) {
      const c = l.contentParts?.[part];
      cache.set(key, !c || c.type !== 'explanation' ? '' : new DOMParser().parseFromString(renderMarkdown(c.content || ''), 'text/html').body.textContent || '');
    }
    return cache.get(key)!;
  };
};

// Notes → Highlights: every passage marked in a lesson, by course and lesson, each opening the lesson at it.
export const HighlightsPanel: React.FC<{ plans: LearningPlan[] }> = ({ plans }) => {
  const [list, setList] = useState<db.ListedHighlight[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    db.getHighlights().then(l => { if (live) setList(l); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  const groups = useMemo(() => {
    const out = new Map<string, { plan: string; lessons: Map<string, { title: string; items: db.ListedHighlight[] }> }>();
    for (const h of list || []) {
      const g = out.get(h.planId) || { plan: h.planTitle, lessons: new Map() };
      const l = g.lessons.get(h.lessonId) || { title: h.lessonTitle, items: [] };
      l.items.push(h); g.lessons.set(h.lessonId, l); out.set(h.planId, g);
    }
    return [...out.entries()];
  }, [list]);
  const textOf = useMemo(() => partTexts(plans), [plans]);
  const remove = async (h: db.ListedHighlight) => {
    try { await db.removeHighlight(h.id); setList(l => (l || []).filter(x => x.id !== h.id)); }
    catch (e: any) { notify(e?.message || 'The highlight wasn’t removed. Try again.', 'error'); }
  };

  if (failed) return <p className="notice-bad">Your highlights couldn’t be loaded. Try again in a moment.</p>;
  if (!list) return <p className="text-sm text-brand-text-muted">Loading your highlights…</p>;
  if (!list.length) return (
    <div className="card max-w-xl p-6">
      <h2 className="font-semibold">No highlights yet</h2>
      <p className="mt-1 text-sm text-brand-text-muted">Select text in a lesson to highlight it or add a note. Everything you mark collects here.</p>
    </div>
  );
  return (
    <div className="space-y-8">
      {groups.map(([planId, g]) => (
        <section key={planId} aria-label={shortTitle(g.plan)}>
          <h2 className="text-lg font-semibold">{shortTitle(g.plan)}</h2>
          {[...g.lessons.entries()].map(([lessonId, l]) => (
            <div key={lessonId} className="mt-3">
              <h3 className="text-sm text-brand-text-muted">{l.title}</h3>
              <ul className="mt-2 space-y-3">
                {l.items.map(h => {
                  const now = textOf(h.lessonId, h.part), changed = now !== null && findIn(now, h) === -1; // the lesson page's own rule
                  return (
                    <li key={h.id} className="card p-4">
                      <blockquote className="line-clamp-4 border-l-2 border-brand-gold pl-3 text-[15px]">{h.quote}</blockquote>
                      {h.note && <p className="mt-2 whitespace-pre-wrap text-sm">{h.note}</p>}
                      {changed && <p className="mt-2 text-xs text-brand-amber">This passage changed when the lesson was rewritten.</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link to={`${paths.lesson(h.planId, h.lessonId)}?highlight=${encodeURIComponent(h.id)}`} className="btn-quiet px-3 py-1.5">Open in lesson</Link>
                        <button type="button" onClick={() => remove(h)} className="rounded-md px-3 py-1.5 text-sm text-brand-text-muted hover:text-brand-bad">Remove</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
};
