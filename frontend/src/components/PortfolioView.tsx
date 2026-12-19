import React, { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { UserAvatar } from '../types';
import { paths } from '../lib/paths';
import { Avatar } from './Avatar';
import { LoadingSpinner } from './LoadingSpinner';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { AppearanceButton } from './Appearance';
import { PrinterIcon } from './icons/PrinterIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/src/components/ui/collapsible';
import { ChevronRight } from 'lucide-react';

const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export const PortfolioView: React.FC<{ code: string }> = ({ code }) => {
  const [data, setData] = useState<db.PublicPortfolio | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    db.getPublicPortfolio(code)
      .then(res => { if (active) setData(res); })
      .catch((e: any) => { if (active) setError(e?.message || 'No portfolio exists at this link.'); });
    return () => { active = false; };
  }, [code]);

  const avgQuiz = useMemo(() => {
    if (!data) return null;
    const scored = data.courses.filter(c => typeof c.avgScore === 'number');
    if (!scored.length) return null;
    return Math.round(scored.reduce((s, c) => s + (c.avgScore || 0), 0) / scored.length);
  }, [data]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      notify('Portfolio link copied.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Could not copy link.');
    }
  };

  return (
    <div className="min-h-dvh bg-brand-bg text-brand-text">
      <header className="sticky top-0 z-20 border-b border-brand-border bg-brand-bg/90 backdrop-blur print:hidden">
        <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-8">
          <Link to={paths.home} className="flex items-center gap-3">
            <SiteLogoIcon className="h-8 w-8 text-brand-gold" />
            <span className="font-display text-lg font-semibold">Learning with AI</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <>
                <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={copyLink}>
                  {copied ? 'Copied ✓' : 'Copy link'}
                </Button>
                <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={() => window.print()}>
                  <PrinterIcon className="h-3.5 w-3.5" />
                  Print / PDF
                </Button>
              </>
            )}
            <AppearanceButton variant="icon" />
            <Button asChild className="px-3.5 py-1.5 text-xs"><Link to={paths.home}>Open app</Link></Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        {error ? (
          <div className="card p-8 text-center">
            <h1 className="text-2xl font-semibold">Portfolio not found</h1>
            <p className="mt-2 text-brand-text-muted">{error}</p>
            <div className="mt-6"><Button asChild><Link to={paths.home}>Go home</Link></Button></div>
          </div>
        ) : !data ? (
          <LoadingSpinner />
        ) : (
          <div className="space-y-8">
            {/* Verified Learner Hero */}
            <section className="card overflow-hidden border-brand-gold/35 bg-gradient-to-br from-brand-surface-light/70 via-brand-surface to-brand-surface p-6 sm:p-8">
              <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                <Avatar avatar={data.avatar as UserAvatar} className="h-20 w-20 flex-shrink-0 rounded-full ring-2 ring-brand-gold/40" />
                <div className="min-w-0 flex-1">
                  <Badge variant="secondary" className="gap-1.5 border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    ✓ Verified learner portfolio
                  </Badge>
                  <h1 className="mt-2 text-3xl font-semibold tracking-tight">{data.name}</h1>
                  {data.headline && <p className="mt-1 text-base font-medium text-brand-gold-text">{data.headline}</p>}
                  {data.bio && <p className="mt-2 max-w-[65ch] whitespace-pre-wrap text-sm leading-relaxed text-brand-text-muted">{data.bio}</p>}
                </div>
              </div>

              {/* 4-Stat Mastery Strip */}
              <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-brand-border/60 pt-5 sm:grid-cols-4">
                <div className="sheen rounded-xl border border-brand-border/70 bg-brand-surface px-4 py-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Courses</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{data.courses.length}</dd>
                </div>
                <div className="sheen rounded-xl border border-brand-border/70 bg-brand-surface px-4 py-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Certificates</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{data.certificates.length}</dd>
                </div>
                <div className="sheen rounded-xl border border-brand-border/70 bg-brand-surface px-4 py-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Graded projects</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{data.projects.length}</dd>
                </div>
                <div className="sheen rounded-xl border border-brand-border/70 bg-brand-surface px-4 py-3">
                  <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Quiz average</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-brand-gold-text">
                    {avgQuiz !== null ? `${avgQuiz}%` : '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Verified Certificates */}
            {data.certificates.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-xl font-semibold">Verified certificates</h2>
                  <span className="text-xs text-brand-text-muted">{data.certificates.length} issued</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.certificates.map(c => (
                    <Link
                      key={c.code}
                      to={paths.certificate(c.code)}
                      className="card group flex flex-col justify-between gap-3 p-5 transition hover:-translate-y-0.5 hover:border-brand-gold/60 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold group-hover:text-brand-gold-text">{c.course}</p>
                          <Badge variant="secondary" className="bg-emerald-500/15 text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {c.score}%
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-brand-text-muted">
                          {c.modules} modules · Issued {fmtDate(c.issuedAt)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-brand-gold-text">Verify credential →</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Graded Projects */}
            {data.projects.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-xl font-semibold">Graded projects</h2>
                  <span className="text-xs text-brand-text-muted">{data.projects.length} showcased</span>
                </div>
                <div className="space-y-4">
                  {data.projects.map(p => (
                    <article key={p.id} className="card space-y-3 p-6">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-brand-text-muted">{p.courseTitle} · {p.moduleTitle}</p>
                          <h3 className="mt-0.5 text-lg font-semibold">{p.projectTitle}</h3>
                        </div>
                        <Badge variant="outline"
                          className={`text-xs font-semibold uppercase ${ p.verdict === 'great' ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400' : 'border-brand-gold/40 bg-brand-gold/15 text-brand-gold-text' }`}
                        >
                          {p.verdict}
                        </Badge>
                      </div>
                      {p.summary && <p className="text-sm leading-relaxed text-brand-text-muted">{p.summary}</p>}
                      {p.strengths.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5">
                          {p.strengths.map((s, i) => (
                            <li key={i} className="rounded-md border border-brand-border bg-brand-surface-light px-2.5 py-1 text-xs">{s}</li>
                          ))}
                        </ul>
                      )}
                      {p.workExcerpt && (
                        <Collapsible className="rounded-lg border border-brand-border bg-brand-well p-3 text-sm">
                          <CollapsibleTrigger className="group flex cursor-pointer items-center gap-1.5 font-medium"><ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" aria-hidden="true" />View submission excerpt</CollapsibleTrigger>
                          <CollapsibleContent><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs text-brand-text-muted">{p.workExcerpt}</pre></CollapsibleContent>
                        </Collapsible>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Coursework Progress */}
            {data.courses.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-xl font-semibold">Coursework</h2>
                  <span className="text-xs text-brand-text-muted">{data.courses.length} courses</span>
                </div>
                <div className="card divide-y divide-brand-border/70 p-5">
                  {data.courses.map(c => {
                    const pct = c.totalModules ? Math.round((c.passedModules / c.totalModules) * 100) : 0;
                    return (
                      <div key={c.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="font-medium">{c.title}</span>
                          <span className="text-xs tabular-nums text-brand-text-muted">
                            {c.passedModules}/{c.totalModules} modules passed
                            {c.avgScore !== null ? ` · ${c.avgScore}% avg` : ''}
                          </span>
                        </div>
                        <Progress value={pct} className="mt-2 h-1.5" />
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
