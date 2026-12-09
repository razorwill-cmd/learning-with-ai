import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { PageHeader, Panel } from './Page';
import { LoadingSpinner } from './LoadingSpinner';

// Choose which courses go on a new official transcript; all of them are selected by default.
export const IssueTranscript: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<{ id: string; title: string; percent: number }[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    db.transcriptCourses()
      .then(c => {
        setCourses(c);
        setChosen(new Set(c.map(x => x.id)));
      })
      .catch((e: any) => setError(e?.message || 'Could not load your courses.'));
  }, []);

  const toggle = (id: string) =>
    setChosen(s => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const selectedCourses = useMemo(
    () => (courses || []).filter(c => chosen.has(c.id)),
    [courses, chosen],
  );

  const avgPercent = useMemo(() => {
    if (!selectedCourses.length) return 0;
    return Math.round(selectedCourses.reduce((s, c) => s + c.percent, 0) / selectedCourses.length);
  }, [selectedCourses]);

  const completedCount = useMemo(
    () => (courses || []).filter(c => c.percent >= 100).length,
    [courses],
  );

  const issue = async () => {
    setBusy(true);
    setError('');
    try {
      const t = await db.issueTranscript(selectedCourses.map(c => c.id));
      navigate(paths.transcript(t.code));
    } catch (e: any) {
      setError(e?.message || 'That did not work.');
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Issue an Official Transcript"
        intro="Creates a tamper-evident snapshot of your courses and assessment scores as they stand today."
        onBack={onBack}
      />

      {/* Live Preview KPI Strip */}
      {courses && courses.length > 0 && (
        <div className="mb-5 grid max-w-3xl grid-cols-3 gap-3">
          <div className="card p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Selected</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {selectedCourses.length} <span className="text-sm font-normal text-brand-text-muted">/ {courses.length}</span>
            </p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Avg Completion</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{avgPercent}%</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Privacy</p>
            <p className="mt-1 text-sm font-semibold text-brand-good">Email hidden</p>
            <p className="text-[11px] text-brand-text-muted">Name &amp; scores only</p>
          </div>
        </div>
      )}

      <Panel className="max-w-3xl">
        {error && <p className="notice-bad mb-3">{error}</p>}
        {courses === null ? (
          !error && <LoadingSpinner />
        ) : courses.length === 0 ? (
          <p className="text-sm text-brand-text-muted">
            Finish a lesson or take a quiz first — then there will be verified progress to include on a transcript.
          </p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-brand-text-muted">
                Choose which courses appear on your public transcript link.
              </p>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setChosen(new Set(courses.map(c => c.id)))}
                  className="rounded-full border border-brand-border px-2.5 py-1 text-brand-text-muted transition hover:text-brand-text"
                >
                  Select all
                </button>
                {completedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setChosen(new Set(courses.filter(c => c.percent >= 100).map(c => c.id)))}
                    className="rounded-full border border-brand-border px-2.5 py-1 text-brand-text-muted transition hover:text-brand-text"
                  >
                    Completed only ({completedCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setChosen(new Set())}
                  className="rounded-full border border-brand-border px-2.5 py-1 text-brand-text-muted transition hover:text-brand-text"
                >
                  Clear
                </button>
              </div>
            </div>

            <ul className="space-y-2.5">
              {courses.map(c => {
                const isSelected = chosen.has(c.id);
                const isDone = c.percent >= 100;
                return (
                  <li key={c.id}>
                    <label
                      className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-3.5 transition ${
                        isSelected
                          ? 'border-brand-gold/70 bg-brand-gold/5'
                          : 'border-brand-border bg-brand-well hover:border-brand-text/25'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggle(c.id)}
                          className="h-4 w-4 flex-shrink-0 accent-brand-gold"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium">{c.title}</span>
                            {isDone && (
                              <Badge variant="secondary" className="bg-brand-good/15 text-[10px] font-semibold text-brand-good">
                                Completed
                              </Badge>
                            )}
                          </div>
                          <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-brand-border/60">
                            <div
                              className="h-full rounded-full bg-brand-gold transition-[width]"
                              style={{ width: `${c.percent}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <span className="flex-shrink-0 font-mono text-xs font-semibold tabular-nums text-brand-text-muted">
                        {c.percent}%
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-4">
              <p className="text-xs text-brand-text-muted">
                You can withdraw a transcript link at any time from Settings.
              </p>
              <button
                onClick={issue}
                disabled={busy || chosen.size === 0}
                className="btn-primary px-5 text-xs"
              >
                {busy ? 'Issuing…' : `Issue Official Transcript (${chosen.size})`}
              </button>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
};
