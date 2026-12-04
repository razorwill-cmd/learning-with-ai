import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { paths } from '../lib/paths';
import * as db from '../services/db';

export const ProjectsLibraryView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [items, setItems] = useState<db.ProjectLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'submitted' | 'in_progress'>('all');

  useEffect(() => {
    let live = true;
    db.getProjectsLibrary()
      .then(list => { if (live) setItems(list); })
      .catch(() => undefined)
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const filtered = items.filter(it => {
    if (filter === 'submitted') return it.submissionCount > 0;
    if (filter === 'in_progress') return it.submissionCount === 0;
    return true;
  });

  return (
    <div className="page">
      <PageHeader
        title="Projects"
        intro="Quick access to every hands-on module project you've opened or submitted across your courses."
        onBack={onBack}
      >
        <div className="inline-flex rounded-full border border-brand-border bg-brand-surface-light p-0.5 text-xs">
          {([
            ['all', `All (${items.length})`],
            ['submitted', `Submitted (${items.filter(i => i.submissionCount > 0).length})`],
            ['in_progress', `In progress (${items.filter(i => i.submissionCount === 0).length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full px-3 py-1 font-medium transition ${filter === key ? 'bg-brand-gold text-brand-ink shadow-sm' : 'text-brand-text-muted hover:text-brand-text'}`}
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
          <p className="font-medium">No projects here yet</p>
          <p className="mt-1 text-sm text-brand-text-muted">
            Open any module in a course and click <strong>Project</strong> to generate a hands-on brief — it will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map(item => (
            <Link
              key={item.moduleId}
              to={paths.project(item.planId, item.moduleId)}
              className="card group flex flex-col justify-between gap-3 p-5 transition hover:border-brand-gold/60"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-medium text-brand-text-muted">{item.planTitle}</p>
                  <span
                    className={`flex-shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      item.submissionCount > 0
                        ? 'bg-brand-good/15 text-brand-good'
                        : 'bg-brand-surface-light text-brand-text-muted'
                    }`}
                  >
                    {item.submissionCount > 0
                      ? `${item.verdict || 'Submitted'} (${item.submissionCount})`
                      : 'In progress'}
                  </span>
                </div>
                <h2 className="mt-1.5 text-lg font-semibold group-hover:text-brand-gold-text">{item.projectTitle}</h2>
                <p className="mt-0.5 text-xs text-brand-text-muted">Module: {item.moduleTitle}</p>
                {item.deliverable && (
                  <p className="mt-2 line-clamp-2 text-sm text-brand-text-muted">{item.deliverable}</p>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-brand-border/60 pt-3 text-xs text-brand-text-muted">
                <span>
                  {item.lastSubmittedAt
                    ? `Last submitted ${new Date(item.lastSubmittedAt).toLocaleDateString()}`
                    : 'Not submitted yet'}
                </span>
                <span className="font-semibold text-brand-gold-text">Open project →</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
