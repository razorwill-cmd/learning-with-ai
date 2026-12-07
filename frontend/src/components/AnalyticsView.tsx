import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { PageHeader } from './Page';
import { LoadingSpinner } from './LoadingSpinner';

export const AnalyticsView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [data, setData] = useState<db.LearningAnalytics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    db.getLearningAnalytics()
      .then(setData)
      .catch((e: any) => setError(e?.message || 'Could not load learning analytics.'));
  }, []);

  const exportReport = () => {
    if (!data) return;
    const o = data.overview;
    const lines = [
      `# Learning Performance Report`,
      `Generated: ${new Date().toLocaleDateString()}`,
      '',
      '## Overview',
      `- **Estimated Retention:** ${o.retentionRate === null ? 'Not enough learning data yet' : `${o.retentionRate}%`}`,
      `- **Measured Quiz Average:** ${o.quizAverage === null ? 'N/A' : `${o.quizAverage}%`}`,
      `- **Lessons Completed:** ${o.lessonsCompleted} / ${o.totalLessons}`,
      `- **Modules Passed:** ${o.modulesPassed} / ${o.totalModules}`,
      `- **Active Days (last 30d):** ${o.activeDays30d}`,
      `- **Weak Spots:** ${o.weakCount}`,
      '',
      '## Courses',
      ...data.courseBreakdown.map(
        c => `- **${shortTitle(c.title)}** — ${c.percent}% (${c.lessonsDone}/${c.lessonsTotal} lessons, ${c.modulesPassed}/${c.modulesTotal} modules passed${c.quizAvg !== null ? `, quiz avg ${c.quizAvg}%` : ''})`,
      ),
      '',
      '## Concepts Predicted to Fade (Next 7 Days)',
      ...(data.atRisk.length
        ? data.atRisk.map(a => `- **${a.label}** (${shortTitle(a.planTitle)}) — ${a.reason}`)
        : ['- None! Your retention is in great shape.']),
    ];
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/markdown;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `learning-report-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(u);
  };

  if (error) {
    return (
      <div className="page">
        <PageHeader title="Learning Analytics" intro="Retention, velocity, and forgetting-curve forecast." onBack={onBack} />
        <p className="notice-bad">{error}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <PageHeader title="Learning Analytics" intro="Retention, velocity, and forgetting-curve forecast." onBack={onBack} />
        <LoadingSpinner />
      </div>
    );
  }

  const { overview, velocity, atRisk, courseBreakdown, quizHistory } = data;
  const maxVel = Math.max(1, ...velocity.map(v => v.lessons + v.quizzes));

  return (
    <div className="page space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="Learning Analytics"
          intro="Live retention rate, weekly velocity, and concepts predicted to fade soon."
          onBack={onBack}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Link to={paths.planner} className="btn-quiet px-3.5 py-2 text-xs">
            Study Planner
          </Link>
          <button type="button" onClick={exportReport} className="btn-primary px-4 py-2 text-xs">
            Export Report (.md)
          </button>
        </div>
      </div>

      {/* 4-Stat Executive KPI Strip */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3.5" title="Estimated from lesson age and spaced-repetition stability">
          <dt className="text-xs text-brand-text-muted">Estimated retention</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-text">
              {overview.retentionRate === null ? '—' : `${overview.retentionRate}%`}
            </span>
            <span className={`text-xs ${overview.retentionRate === null ? 'text-brand-text-muted' : overview.retentionRate >= 80 ? 'text-emerald-400' : overview.retentionRate >= 60 ? 'text-amber-400' : 'text-red-400'}`}>
              {overview.retentionRate === null ? 'Not enough data' : overview.retentionRate >= 80 ? 'Strong' : overview.retentionRate >= 60 ? 'Steady' : 'Needs review'}
            </span>
          </dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3.5" title="Measured average across graded module quizzes">
          <dt className="text-xs text-brand-text-muted">Measured quiz average</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-text">
              {overview.quizAverage === null ? '—' : `${overview.quizAverage}%`}
            </span>
            <span className="text-xs text-brand-text-muted">{overview.modulesPassed}/{overview.totalModules} passed</span>
          </dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3.5">
          <dt className="text-xs text-brand-text-muted">Active days (30d)</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-text">{overview.activeDays30d}</span>
            <span className="text-xs text-brand-text-muted">{overview.lessonsCompleted} lessons done</span>
          </dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3.5">
          <dt className="text-xs text-brand-text-muted">At-risk concepts</dt>
          <dd className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight text-brand-text">{atRisk.length}</span>
            <span className="text-xs text-brand-text-muted">{overview.dueReviewCount} due in review</span>
          </dd>
        </div>
      </dl>

      {/* Main 2-column grid: 8-Week Velocity Chart + Forgetting-Curve Forecast */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* 8-Week Learning Velocity */}
        <section className="card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Learning velocity · last 8 weeks</h2>
                <p className="text-xs text-brand-text-muted">Lessons finished and module quizzes graded each week.</p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-brand-text-muted">
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-brand-accent" /> Lessons</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Quizzes</span>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-8 items-end gap-2.5 h-44 pt-4">
              {velocity.map((w, i) => {
                const total = w.lessons + w.quizzes;
                const lPct = Math.round((w.lessons / maxVel) * 100);
                const qPct = Math.round((w.quizzes / maxVel) * 100);
                return (
                  <div key={i} className="flex h-full flex-col items-center justify-end gap-1.5">
                    <span className="text-[11px] tabular-nums text-brand-text-muted">{total > 0 ? total : ''}</span>
                    <div className="flex w-full max-w-[34px] flex-1 flex-col justify-end gap-0.5">
                      {qPct > 0 && (
                        <div
                          className="w-full rounded-t bg-amber-400 transition-all"
                          style={{ height: `${Math.max(8, qPct)}%` }}
                          title={`${w.quizzes} quizzes`}
                        />
                      )}
                      {lPct > 0 ? (
                        <div
                          className={`w-full bg-brand-accent transition-all ${qPct > 0 ? 'rounded-b' : 'rounded'}`}
                          style={{ height: `${Math.max(8, lPct)}%` }}
                          title={`${w.lessons} lessons`}
                        />
                      ) : qPct === 0 ? (
                        <div className="h-1.5 w-full rounded bg-brand-text/10" />
                      ) : null}
                    </div>
                    <span className="truncate text-[10px] text-brand-text-muted">{w.weekLabel}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {quizHistory.length > 0 && (
            <div className="mt-5 border-t border-brand-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Recent module quizzes</h3>
              <ul className="mt-2.5 space-y-1.5">
                {quizHistory.slice(0, 5).map((q, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-brand-text">
                      {q.moduleTitle} <span className="text-brand-text-muted">· {shortTitle(q.planTitle)}</span>
                    </span>
                    <span className={`flex-shrink-0 rounded-full px-2 py-0.5 font-semibold tabular-nums ${q.passed ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
                      {q.score}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Forgetting-Curve Forecast */}
        <section className="card flex flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Forgetting-curve forecast</h2>
              <p className="text-xs text-brand-text-muted">Concepts predicted to fade within the next 7 days.</p>
            </div>
            {atRisk.length > 0 && (
              <Link to={paths.review} className="btn-primary flex-shrink-0 px-3 py-1.5 text-xs">
                Rescue now
              </Link>
            )}
          </div>

          {atRisk.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-brand-text">Memory is holding strong</p>
              <p className="mt-1 max-w-xs text-xs text-brand-text-muted">
                No concepts are predicted to fade in the next 7 days. Keep finishing lessons and reviews!
              </p>
            </div>
          ) : (
            <ul className="mt-4 space-y-2">
              {atRisk.slice(0, 8).map(item => (
                <li key={item.id}>
                  <Link
                    to={paths.lesson(item.planId, item.lessonId)}
                    className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-text/[.03] px-3.5 py-2.5 transition hover:border-brand-accent/60 hover:bg-brand-surface-light"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-brand-text">{item.label}</p>
                      <p className="truncate text-xs text-brand-text-muted">{shortTitle(item.planTitle)} · {item.moduleTitle}</p>
                    </div>
                    <span
                      className={`flex-shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        item.urgency === 'weak'
                          ? 'bg-red-500/15 text-red-400'
                          : item.urgency === 'overdue'
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-brand-accent/15 text-brand-gold-text'
                      }`}
                    >
                      {item.reason}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Course-by-Course Mastery Matrix */}
      <section className="card p-5">
        <h2 className="text-base font-semibold">Course mastery breakdown</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-brand-border text-xs text-brand-text-muted">
                <th className="pb-2.5 font-medium">Course</th>
                <th className="pb-2.5 font-medium">Progress</th>
                <th className="pb-2.5 font-medium">Modules</th>
                <th className="pb-2.5 font-medium">Quiz avg</th>
                <th className="pb-2.5 font-medium">Memory balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {courseBreakdown.map(c => {
                const memTotal = Math.max(1, c.strong + c.fading + c.weak);
                return (
                  <tr key={c.id} className="hover:bg-brand-surface-light/40">
                    <td className="py-3 pr-4">
                      <Link to={paths.plan(c.id)} className="font-medium text-brand-text hover:text-brand-gold-text hover:underline">
                        {shortTitle(c.title)}
                      </Link>
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-xs text-brand-text-muted">
                      <span className="font-semibold text-brand-text">{c.percent}%</span> ({c.lessonsDone}/{c.lessonsTotal})
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-xs text-brand-text-muted">
                      {c.modulesPassed}/{c.modulesTotal}
                    </td>
                    <td className="py-3 pr-4 tabular-nums text-xs">
                      {c.quizAvg === null ? '—' : `${c.quizAvg}%`}
                    </td>
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex h-2 w-28 overflow-hidden rounded-full bg-brand-text/10">
                          <div style={{ width: `${(c.strong / memTotal) * 100}%`, background: '#10b981' }} />
                          <div style={{ width: `${(c.fading / memTotal) * 100}%`, background: '#f59e0b' }} />
                          <div style={{ width: `${(c.weak / memTotal) * 100}%`, background: '#ef4444' }} />
                        </div>
                        <span className="text-[11px] text-brand-text-muted">
                          {c.strong} strong · {c.weak} weak
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
