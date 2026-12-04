import React, { useEffect, useState } from 'react';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { AudioOverviewModal } from './AudioOverviewModal';
import * as db from '../services/db';

const STYLE_LABEL: Record<db.PodcastStyle, string> = {
  deep_dive: 'Deep Dive',
  debate: 'Debate',
  cram: 'Rapid Cram',
  eli5: 'ELI5 Story',
};

export const PodcastsLibraryView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [items, setItems] = useState<db.PodcastLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<db.PodcastLibraryItem | null>(null);
  const [styleFilter, setStyleFilter] = useState<'all' | db.PodcastStyle>('all');

  const load = () => {
    setLoading(true);
    db.getPodcastsLibrary()
      .then(setItems)
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = styleFilter === 'all' ? items : items.filter(i => i.style === styleFilter);

  return (
    <div className="page">
      {active && (
        <AudioOverviewModal
          planId={active.planId}
          moduleId={active.moduleId}
          moduleTitle={active.moduleId ? active.moduleTitle : active.planTitle}
          initialStyle={active.style}
          onClose={() => { setActive(null); load(); }}
        />
      )}

      <PageHeader
        title="Podcasts"
        intro="Every recorded 2-host episode across your courses — ready to play, call in, or download instantly."
        onBack={onBack}
      >
        <div className="inline-flex flex-wrap rounded-full border border-brand-border bg-brand-surface-light p-0.5 text-xs">
          {([
            ['all', `All (${items.length})`],
            ['deep_dive', 'Deep Dive'],
            ['debate', 'Debate'],
            ['cram', 'Rapid Cram'],
            ['eli5', 'ELI5 Story'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStyleFilter(key)}
              className={`rounded-full px-3 py-1 font-medium transition ${styleFilter === key ? 'bg-brand-gold text-brand-ink shadow-sm' : 'text-brand-text-muted hover:text-brand-text'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </PageHeader>

      {loading ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="font-medium">No recorded podcasts yet</p>
          <p className="mt-1 text-sm text-brand-text-muted">
            Click <strong>Course podcast</strong> or <strong>Podcast</strong> on any module to generate your first episode — it will be saved right here for instant replay.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map(ep => (
            <button
              key={ep.cacheKey}
              type="button"
              onClick={() => setActive(ep)}
              className="card group flex flex-col justify-between gap-3 p-5 text-left transition hover:border-brand-gold/60"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-xs font-medium text-brand-text-muted">{ep.planTitle}</p>
                  <span className="flex-shrink-0 rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-[11px] font-medium text-brand-gold-text">
                    {STYLE_LABEL[ep.style] || 'Deep Dive'}
                  </span>
                </div>
                <h2 className="mt-1.5 text-lg font-semibold group-hover:text-brand-gold-text">{ep.title}</h2>
                <p className="mt-0.5 text-xs text-brand-text-muted">
                  {ep.moduleId ? `Module: ${ep.moduleTitle}` : 'Full-Course Master Recap'}
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-brand-border/60 pt-3 text-xs text-brand-text-muted">
                <span>
                  {ep.turnCount} turns · {new Date(ep.createdAt).toLocaleDateString()}
                </span>
                <span className="font-semibold text-brand-gold-text">Play episode →</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
