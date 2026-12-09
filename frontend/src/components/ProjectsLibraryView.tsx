import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Link } from 'react-router-dom';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { FolderKanban, Search } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

type ProjectFilter = 'all' | 'great' | 'submitted' | 'in_progress';

const verdictMeta = (item: db.ProjectLibraryItem) => {
  if (item.submissionCount === 0) {
    return { label: 'In progress', cls: 'border-brand-border bg-brand-text/[.05] text-brand-text-muted' };
  }
  if (item.verdict === 'great') {
    return { label: 'Great work', cls: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400' };
  }
  if (item.verdict === 'good') {
    return { label: 'Good', cls: 'border-amber-500/35 bg-amber-500/15 text-amber-400' };
  }
  if (item.verdict === 'not-yet') {
    return { label: 'Needs revision', cls: 'border-red-500/35 bg-red-500/15 text-red-400' };
  }
  return { label: 'Submitted', cls: 'border-brand-accent/35 bg-brand-accent/15 text-brand-gold-text' };
};

export const ProjectsLibraryView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [items, setItems] = useState<db.ProjectLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let live = true;
    db.getProjectsLibrary()
      .then(list => { if (live) setItems(list); })
      .catch(() => undefined)
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  const courses = useMemo(() => {
    const map = new Map<string, string>();
    items.forEach(it => map.set(it.planId, shortTitle(it.planTitle)));
    return [...map.entries()];
  }, [items]);

  const greatCount = useMemo(() => items.filter(i => i.verdict === 'great').length, [items]);
  const submittedCount = useMemo(() => items.filter(i => i.submissionCount > 0).length, [items]);
  const inProgressCount = items.length - submittedCount;

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return items.filter(it => {
      if (filter === 'great' && it.verdict !== 'great') return false;
      if (filter === 'submitted' && it.submissionCount === 0) return false;
      if (filter === 'in_progress' && it.submissionCount > 0) return false;
      if (courseFilter !== 'all' && it.planId !== courseFilter) return false;
      if (q && !`${it.projectTitle} ${it.planTitle} ${it.moduleTitle} ${it.deliverable || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, courseFilter, q]);

  return (
    <div className="page space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="Projects"
          intro="Hands-on module builds, AI-graded feedback, and proof-of-work across your courses."
          onBack={onBack}
        />
        <Button asChild variant="outline" className="px-3.5 py-2 text-xs"><Link to={paths.profile}>
          Public Portfolio →
        </Link></Button>
      </div>

      {/* 4-Stat KPI Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Total projects</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-text">{items.length}</span>
            <span className="text-xs text-brand-text-muted">{courses.length} {courses.length === 1 ? 'course' : 'courses'}</span>
          </dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-brand-text-muted">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Great work
          </dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-brand-text">{greatCount}</dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Submitted</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-brand-text">{submittedCount}</dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">In progress</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-brand-text">{inProgressCount}</dd>
        </div>
      </dl>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['all', `All (${items.length})`],
            ['great', `Great work (${greatCount})`],
            ['submitted', `Submitted (${submittedCount})`],
            ['in_progress', `In progress (${inProgressCount})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                filter === key
                  ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
                  : 'border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {courses.length > 1 && (
            <Dropdown
              aria-label="Filter by course"
              value={courseFilter}
              onChange={e => setCourseFilter(e.target.value)}
              className="rounded-lg border border-brand-border bg-brand-surface px-2.5 py-1.5 text-xs text-brand-text"
            >
              <option value="all">All courses</option>
              {courses.map(([id, title]) => (
                <option key={id} value={id}>{title}</option>
              ))}
            </Dropdown>
          )}
          <InputGroup className="h-8 flex-1 sm:w-56"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search projects…"
          /></InputGroup>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <Empty className="card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><FolderKanban /></EmptyMedia>
            <EmptyTitle>{items.length === 0 ? 'No projects started yet' : 'No projects match your filters'}</EmptyTitle>
            <EmptyDescription>{items.length === 0
              ? 'Open any module inside a course and click Project to generate a real-world hands-on brief with AI teacher feedback.'
              : 'Try clearing your search or status filter.'}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{items.length > 0 && (
            <Button variant="outline" className="px-4 py-2 text-xs"
              type="button"
              onClick={() => { setFilter('all'); setCourseFilter('all'); setQuery(''); }}
            >
              Reset filters
            </Button>
          )}</EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map(item => {
            const badge = verdictMeta(item);
            return (
              <Link
                key={item.moduleId}
                to={paths.project(item.planId, item.moduleId)}
                className="card group flex flex-col justify-between gap-4 p-5 transition hover:border-brand-accent/60 hover:bg-brand-surface-light/60"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="secondary" className="bg-brand-text/[.06] px-2.5 text-[11px] font-medium text-brand-text-muted">
                      {shortTitle(item.planTitle)}
                    </Badge>
                    <Badge variant="outline" className={`flex-shrink-0 text-[11px] font-semibold ${badge.cls}`}>
                      {badge.label}{item.submissionCount > 1 ? ` · ${item.submissionCount}×` : ''}
                    </Badge>
                  </div>
                  <h2 className="mt-2.5 text-lg font-semibold leading-snug text-brand-text group-hover:text-brand-gold-text">
                    {item.projectTitle}
                  </h2>
                  <p className="mt-0.5 text-xs text-brand-text-muted">Module: {item.moduleTitle}</p>
                  {item.deliverable && (
                    <p className="mt-2.5 line-clamp-2 text-sm leading-relaxed text-brand-text-muted">{item.deliverable}</p>
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-brand-border/60 pt-3 text-xs text-brand-text-muted">
                  <span>
                    {item.lastSubmittedAt
                      ? `Updated ${new Date(item.lastSubmittedAt).toLocaleDateString()}`
                      : 'Ready to build'}
                  </span>
                  <span className="font-semibold text-brand-gold-text">Open studio →</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};
