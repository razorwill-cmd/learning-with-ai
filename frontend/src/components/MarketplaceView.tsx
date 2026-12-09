import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';
import { paths } from '../lib/paths';
import * as db from '../services/db';

interface MarketplaceViewProps {
  onBack: () => void;
  onInstalled: () => Promise<void>;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({ onBack, onInstalled }) => {
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<db.MarketplaceCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [level, setLevel] = useState('All');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [installingSlug, setInstallingSlug] = useState<string | null>(null);

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const data = await db.getMarketplaceCatalog(refresh);
      setCatalog(data);
    } catch (e: any) {
      setError(e?.message || 'Could not load the course catalog.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  const filtered = useMemo(() => {
    if (!catalog) return [];
    const q = query.trim().toLowerCase();
    return catalog.courses.filter(c => {
      if (category !== 'All' && c.category !== category) return false;
      if (level !== 'All' && !c.level.toLowerCase().includes(level.toLowerCase())) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.tags.some(t => t.toLowerCase().includes(q))
      );
    });
  }, [catalog, query, category, level]);

  const handleInstall = async (course: db.MarketplaceCourse) => {
    if (installingSlug) return;
    setInstallingSlug(course.slug);
    try {
      const { planId } = await db.installMarketplaceCourse(course.slug);
      await onInstalled();
      notify(`Installed “${course.title}” — ready to study!`);
      navigate(paths.plan(planId));
    } catch (e: any) {
      notify(e?.message || 'Could not install that course.');
    } finally {
      setInstallingSlug(null);
    }
  };

  return (
    <div className="page space-y-6">
      <PageHeader
        title="Course Marketplace"
        intro="Ready-made, full-length interactive courses with lessons, diagrams, runnable code, quizzes & hands-on projects — 1-click install at zero AI cost."
        onBack={onBack}
      >
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://github.com/razorwill-cmd/learning-with-ai-catalog"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-quiet px-3 py-1.5 text-xs"
          >
            GitHub Catalog ↗
          </a>
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void load(true)}
            className="btn-quiet px-3 py-1.5 text-xs"
          >
            {refreshing ? 'Syncing…' : 'Sync catalog'}
          </button>
        </div>
      </PageHeader>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <div className="card p-6">
          <p className="notice-bad">{error}</p>
          <button type="button" onClick={() => void load(true)} className="btn-primary mt-4">Try again</button>
        </div>
      ) : catalog ? (
        <>
          {/* Search & Filters */}
          <div className="card space-y-4 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={`Search ${catalog.totalCourses} ready-made courses by title, topic, or tag…`}
                className="field flex-1"
              />
              <Dropdown
                aria-label="Filter by level"
                value={level}
                onChange={e => setLevel(e.target.value)}
                className="field sm:w-48"
              >
                <option value="All">All levels</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </Dropdown>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                aria-pressed={category === 'All'}
                type="button"
                onClick={() => setCategory('All')}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  category === 'All' ? 'border chip-on' : 'border border-brand-border text-brand-text-muted hover:text-brand-text'
                }`}
              >
                All ({catalog.totalCourses})
              </button>
              {catalog.categories.map(cat => (
                <button
                  aria-pressed={category === cat.name}
                  key={cat.name}
                  type="button"
                  onClick={() => setCategory(cat.name)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    category === cat.name ? 'border chip-on' : 'border border-brand-border text-brand-text-muted hover:text-brand-text'
                  }`}
                >
                  {cat.name} ({cat.count})
                </button>
              ))}
            </div>
          </div>

          {/* Course Grid */}
          {filtered.length === 0 ? (
            <div className="card p-8 text-center text-sm text-brand-text-muted">
              No courses match your current search or filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filtered.map(course => {
                const isOpen = expanded === course.slug;
                const isInstalling = installingSlug === course.slug;
                return (
                  <article key={course.slug} className="card flex flex-col justify-between gap-4 p-5 transition hover:border-brand-gold/50">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="secondary" className="bg-brand-gold/15 px-2.5 text-[11px] font-medium text-brand-gold-text">
                          {course.category}
                        </Badge>
                        <div className="flex items-center gap-1.5 text-[11px] text-brand-text-muted">
                          {course.featured && <span className="rounded-full border border-brand-gold/40 px-2 py-0.5 font-medium text-brand-gold-text">Flagship</span>}
                          <span>{course.level}</span>
                          <span>·</span>
                          <span>~{course.hours}h</span>
                        </div>
                      </div>

                      <h2 className="mt-2.5 text-xl font-semibold leading-snug">{course.title}</h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-brand-text-muted">{course.summary}</p>

                      <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-brand-text-muted">
                        <span className="chip py-0.5">{course.modulesCount} modules</span>
                        <span className="chip py-0.5">{course.lessonsCount} lessons</span>
                        {course.quizCount > 0 && <span className="chip py-0.5">{course.quizCount} quiz Qs</span>}
                        {course.projectsCount > 0 && <span className="chip py-0.5">{course.projectsCount} projects</span>}
                        {course.hasCode && <span className="chip py-0.5">Runnable code</span>}
                        {course.hasDiagrams && <span className="chip py-0.5">Diagrams</span>}
                      </div>

                      {isOpen && course.modules.length > 0 && (
                        <ol className="mt-4 space-y-1.5 rounded-lg border border-brand-border/70 bg-brand-surface-light/40 p-3 text-xs">
                          {course.modules.map((m, i) => (
                            <li key={i} className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium text-brand-text">{i + 1}. {m.title}</span>
                              <span className="flex-shrink-0 text-brand-text-muted">{m.lessonsCount} lessons</span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/60 pt-3">
                      <button
                        type="button"
                        onClick={() => setExpanded(isOpen ? null : course.slug)}
                        className="text-xs font-medium text-brand-text-muted hover:text-brand-text"
                      >
                        {isOpen ? 'Hide syllabus' : 'Preview syllabus'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(installingSlug)}
                        onClick={() => void handleInstall(course)}
                        className="btn-primary px-4 py-2 text-xs"
                      >
                        {isInstalling ? 'Installing…' : 'Install free (0 AI cost)'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
