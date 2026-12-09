import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { LoadingSpinner } from './LoadingSpinner';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';

const KIND_META: Record<db.NextPathItem['kind'], { label: string; badge: string }> = {
  next_level: { label: 'Next Level', badge: 'border-brand-gold/40 bg-brand-gold/15 text-brand-gold-text' },
  specialization: { label: 'Hands-On Specialty', badge: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400' },
  adjacent: { label: 'Adjacent Skill', badge: 'border-sky-500/35 bg-sky-500/15 text-sky-400' },
};

export const NextPathsPanel: React.FC<{ planId: string; planTitle: string; autoLoad?: boolean }> = ({
  planId,
  planTitle,
  autoLoad = false,
}) => {
  const [items, setItems] = useState<db.NextPathItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await db.getNextPaths(planId);
      setItems(res.paths || []);
    } catch (e: any) {
      setError(e?.message || 'Could not generate next-course recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoLoad) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, autoLoad]);

  return (
    <section className="card mt-6 border-brand-gold/35 bg-gradient-to-br from-brand-surface-light/60 via-brand-surface to-brand-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
            What&apos;s next?
          </p>
          <h2 className="mt-0.5 text-lg font-semibold text-brand-text">
            Recommended next courses after {planTitle}
          </h2>
          <p className="mt-0.5 text-xs text-brand-text-muted">
            Keep your momentum going with a tailored next-level, applied specialization, or complementary skill path.
          </p>
        </div>
        {!items && !loading && (
          <Button className="text-xs" type="button" onClick={load}>
            Suggest next courses →
          </Button>
        )}
      </div>

      {loading && (
        <div className="py-8 text-center">
          <LoadingSpinner />
          <p className="mt-2 text-xs text-brand-text-muted">Mapping your next-level skill paths…</p>
        </div>
      )}

      {error && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-brand-bad/40 bg-brand-bad/10 px-3.5 py-2.5 text-xs text-brand-bad">
          <span>{error}</span>
          <button type="button" onClick={load} className="underline">Retry</button>
        </div>
      )}

      {items && items.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {items.map((item, idx) => {
            const meta = KIND_META[item.kind] || KIND_META.next_level;
            return (
              <div
                key={idx}
                className="sheen flex flex-col justify-between gap-3 rounded-xl border border-brand-border bg-brand-surface p-4 transition hover:border-brand-gold/50"
              >
                <div>
                  <Badge variant="outline" className={`text-[10px] font-semibold ${meta.badge}`}>
                    {meta.label}
                  </Badge>
                  <h3 className="mt-2 text-sm font-semibold text-brand-text">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-brand-text-muted">{item.pitch}</p>
                </div>
                <div className="flex items-center justify-between border-t border-brand-border/60 pt-2.5 text-xs">
                  <span className="capitalize text-brand-text-muted">{item.depth} · {item.level}</span>
                  <Link
                    to={paths.start(item.topic)}
                    className="font-semibold text-brand-gold-text hover:underline"
                  >
                    Start course →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
