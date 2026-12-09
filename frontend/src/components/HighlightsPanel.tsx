import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { LearningPlan } from '../types';
import { renderMarkdown } from '../lib/markdown';
import { findIn } from '../lib/highlights';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { DownloadIcon } from './icons/DownloadIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert, Search } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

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
      cache.set(
        key,
        !c || c.type !== 'explanation'
          ? ''
          : new DOMParser().parseFromString(renderMarkdown(c.content || ''), 'text/html').body.textContent || '',
      );
    }
    return cache.get(key)!;
  };
};

// Notes → Highlights: every passage marked in a lesson, searchable, filterable, exportable, and flashcard-ready.
export const HighlightsPanel: React.FC<{ plans: LearningPlan[] }> = ({ plans }) => {
  const [list, setList] = useState<db.ListedHighlight[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [notesOnly, setNotesOnly] = useState(false);
  const [savedCards, setSavedCards] = useState<Set<string>>(new Set());
  const [savingCardId, setSavingCardId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');

  useEffect(() => {
    let live = true;
    db.getHighlights()
      .then(l => {
        if (live) setList(l);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const stats = useMemo(() => {
    const items = list || [];
    const withNotes = items.filter(h => Boolean(h.note?.trim())).length;
    const courseIds = new Set(items.map(h => h.planId));
    return { total: items.length, withNotes, courses: courseIds.size };
  }, [list]);

  const courseOptions = useMemo(() => {
    const counts = new Map<string, { title: string; count: number }>();
    for (const h of list || []) {
      const cur = counts.get(h.planId);
      if (cur) cur.count += 1;
      else counts.set(h.planId, { title: shortTitle(h.planTitle), count: 1 });
    }
    return [...counts.entries()];
  }, [list]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list || []).filter(h => {
      if (courseFilter !== 'all' && h.planId !== courseFilter) return false;
      if (notesOnly && !h.note?.trim()) return false;
      if (q) {
        const hay = `${h.quote} ${h.note || ''} ${h.lessonTitle} ${h.planTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [list, courseFilter, notesOnly, query]);

  const groups = useMemo(() => {
    const out = new Map<string, { plan: string; lessons: Map<string, { title: string; items: db.ListedHighlight[] }> }>();
    for (const h of filtered) {
      const g = out.get(h.planId) || { plan: h.planTitle, lessons: new Map() };
      const l = g.lessons.get(h.lessonId) || { title: h.lessonTitle, items: [] };
      l.items.push(h);
      g.lessons.set(h.lessonId, l);
      out.set(h.planId, g);
    }
    return [...out.entries()];
  }, [filtered]);

  const textOf = useMemo(() => partTexts(plans), [plans]);
  const firstPlan = plans[0] || null;

  const remove = async (h: db.ListedHighlight) => {
    try {
      await db.removeHighlight(h.id);
      setList(l => (l || []).filter(x => x.id !== h.id));
      notify('Highlight removed.');
    } catch (e: any) {
      notify(e?.message || 'The highlight wasn’t removed. Try again.', 'error');
    }
  };

  const makeFlashcard = async (h: db.ListedHighlight) => {
    if (savingCardId === h.id || savedCards.has(h.id)) return;
    setSavingCardId(h.id);
    try {
      const front = h.note?.trim()
        ? `${shortTitle(h.planTitle)} — ${h.lessonTitle}\n\n${h.note.trim()}`
        : `Key passage from "${h.lessonTitle}" (${shortTitle(h.planTitle)}): Explain this concept`;
      const back = h.quote.trim();
      await db.addFlashcard({ front, back, planId: h.planId, lessonId: h.lessonId });
      setSavedCards(prev => new Set(prev).add(h.id));
      notify('Added highlight to your Flashcards deck.');
    } catch (e: any) {
      notify(e?.message || 'Could not create flashcard.', 'error');
    } finally {
      setSavingCardId('');
    }
  };

  const copyQuote = async (h: db.ListedHighlight) => {
    const text = h.note?.trim() ? `"${h.quote.trim()}"\n\nNote: ${h.note.trim()}` : `"${h.quote.trim()}"`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(h.id);
      setTimeout(() => setCopiedId(''), 1600);
    } catch {
      notify('Could not copy to clipboard.', 'error');
    }
  };

  const exportMarkdown = () => {
    if (!groups.length) return;
    const lines: string[] = [
      '# Study Highlights',
      '',
      `Exported ${new Date().toLocaleDateString()} · ${filtered.length} ${filtered.length === 1 ? 'highlight' : 'highlights'}`,
      '',
    ];
    for (const [, g] of groups) {
      lines.push(`## ${shortTitle(g.plan)}`, '');
      for (const [, l] of g.lessons.entries()) {
        lines.push(`### ${l.title}`, '');
        for (const h of l.items) {
          lines.push(`> ${h.quote.trim().replace(/\n+/g, '\n> ')}`);
          if (h.note?.trim()) lines.push('', `**Note:** ${h.note.trim()}`);
          lines.push('');
        }
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'learning-with-ai-highlights.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Exported highlights (.md).');
  };

  return (
    <div className="space-y-5">
      {/* 3-Stat KPI Strip (mirrors Notes tab) */}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <dt className="text-xs font-medium text-brand-text-muted">Highlights</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{list ? stats.total : '—'}</dd>
        </div>
        <div className="card p-4">
          <dt className="text-xs font-medium text-brand-text-muted">With notes</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{list ? stats.withNotes : '—'}</dd>
        </div>
        <div className="card p-4">
          <dt className="text-xs font-medium text-brand-text-muted">Courses marked</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{list ? stats.courses : '—'}</dd>
        </div>
      </dl>

      {failed ? (
        <Alert variant="destructive"><CircleAlert /><AlertDescription>Your highlights couldn’t be loaded. Try again in a moment.</AlertDescription></Alert>
      ) : !list ? (
        <div className="card p-8 text-center text-sm text-brand-text-muted">Loading your highlights…</div>
      ) : !list.length ? (
        /* Rich Empty State (full-width, matching Notes tab) */
        <div className="card px-6 py-10 text-center sm:px-10">
          <h2 className="text-lg font-semibold">Build your highlight library</h2>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-brand-text-muted">
            Select any passage while reading a lesson to highlight it or attach a note. Everything you mark collects here so you can search, export to Markdown, or turn quotes into Flashcards.
          </p>

          <div className="mx-auto mt-6 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
            {[
              { step: '01', title: 'Select text in a lesson', desc: 'Drag across any key sentence or definition while studying.' },
              { step: '02', title: 'Highlight & add a note', desc: 'Tap Highlight in the floating bar to save it with your own takeaway.' },
              { step: '03', title: 'Review or export', desc: 'Jump back to the exact paragraph, export .md, or create a Flashcard.' },
            ].map(item => (
              <div key={item.step} className="rounded-xl border border-brand-border/70 bg-brand-well p-3.5">
                <span className="font-mono text-[11px] font-semibold text-brand-gold-text">{item.step}</span>
                <p className="mt-1 text-xs font-semibold text-brand-text">{item.title}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-brand-text-muted">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {firstPlan ? (
              <Button asChild className="px-4 py-2 text-xs"><Link to={paths.plan(firstPlan.id)}>
                Open “{shortTitle(firstPlan.title)}” →
              </Link></Button>
            ) : (
              <Button asChild className="px-4 py-2 text-xs"><Link to={paths.home}>
                Go to Dashboard →
              </Link></Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filter & Export Toolbar */}
          <div className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <InputGroup className="h-8 w-full sm:w-72"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search quotes, notes, or lessons…"
              /></InputGroup>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNotesOnly(v => !v)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    notesOnly
                      ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text'
                      : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  With notes only ({stats.withNotes})
                </button>
                <Button variant="outline" className="px-3 py-1.5 text-xs"
                  type="button"
                  onClick={exportMarkdown}
                  disabled={!filtered.length}
                >
                  <DownloadIcon className="h-3.5 w-3.5" />
                  Export .md
                </Button>
              </div>
            </div>

            {courseOptions.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCourseFilter('all')}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    courseFilter === 'all'
                      ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text'
                      : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  All courses ({stats.total})
                </button>
                {courseOptions.map(([id, info]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCourseFilter(id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      courseFilter === id
                        ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text'
                        : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                    }`}
                  >
                    {info.title} ({info.count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {!groups.length ? (
            <div className="card p-8 text-center">
              <p className="text-sm font-semibold">No highlights match your filters</p>
              <Button variant="outline" className="mt-3 px-3 py-1.5 text-xs"
                type="button"
                onClick={() => {
                  setQuery('');
                  setCourseFilter('all');
                  setNotesOnly(false);
                }}
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <div className="space-y-7">
              {groups.map(([planId, g]) => (
                <section key={planId} aria-label={shortTitle(g.plan)} className="space-y-3">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <h2 className="text-base font-semibold">{shortTitle(g.plan)}</h2>
                    <span className="text-xs text-brand-text-muted">
                      {[...g.lessons.values()].reduce((s, l) => s + l.items.length, 0)} highlights
                    </span>
                  </div>

                  {[...g.lessons.entries()].map(([lessonId, l]) => (
                    <div key={lessonId} className="space-y-2.5">
                      <h3 className="px-1 text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                        {l.title}
                      </h3>
                      <ul className="space-y-3">
                        {l.items.map(h => {
                          const now = textOf(h.lessonId, h.part);
                          const changed = now !== null && findIn(now, h) === -1;
                          const isSaved = savedCards.has(h.id);
                          const isSaving = savingCardId === h.id;
                          return (
                            <li key={h.id} className="card p-4 sm:p-5">
                              <blockquote className="rounded-r-lg border-l-[3px] border-brand-gold bg-brand-gold/5 py-2 pl-3.5 pr-3 text-[15px] leading-relaxed">
                                {h.quote}
                              </blockquote>

                              {h.note && (
                                <div className="mt-3 rounded-lg border border-brand-border/70 bg-brand-well px-3.5 py-2.5 text-sm">
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-brand-text-muted">
                                    Your note
                                  </span>
                                  <p className="mt-1 whitespace-pre-wrap leading-relaxed">{h.note}</p>
                                </div>
                              )}

                              {changed && (
                                <p className="mt-2.5 text-xs text-brand-amber">
                                  This passage changed when the lesson was rewritten.
                                </p>
                              )}

                              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/60 pt-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><Link
                                    to={`${paths.lesson(h.planId, h.lessonId)}?highlight=${encodeURIComponent(h.id)}`}
                                  >
                                    Open in lesson →
                                  </Link></Button>
                                  <Button variant="outline" className="px-3 py-1.5 text-xs"
                                    type="button"
                                    onClick={() => void makeFlashcard(h)}
                                    disabled={isSaving || isSaved}
                                  >
                                    {isSaved ? 'Saved to Flashcards ✓' : isSaving ? 'Saving…' : '+ Flashcard'}
                                  </Button>
                                  <Button variant="outline" className="px-3 py-1.5 text-xs"
                                    type="button"
                                    onClick={() => void copyQuote(h)}
                                  >
                                    {copiedId === h.id ? 'Copied ✓' : 'Copy'}
                                  </Button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => remove(h)}
                                  className="rounded-md px-2.5 py-1.5 text-xs text-brand-text-muted transition hover:text-brand-bad"
                                >
                                  Remove
                                </button>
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
          )}
        </>
      )}
    </div>
  );
};
