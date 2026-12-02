import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { UserAvatar } from '../types';
import { paths } from '../lib/paths';
import { Avatar } from './Avatar';
import { LoadingSpinner } from './LoadingSpinner';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { AppearanceButton } from './Appearance';

const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export const PortfolioView: React.FC<{ code: string }> = ({ code }) => {
  const [data, setData] = useState<db.PublicPortfolio | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    db.getPublicPortfolio(code)
      .then(res => { if (active) setData(res); })
      .catch((e: any) => { if (active) setError(e?.message || 'No portfolio exists at this link.'); });
    return () => { active = false; };
  }, [code]);

  return (
    <div className="min-h-dvh bg-brand-bg text-brand-text">
      <header className="sticky top-0 z-20 border-b border-brand-border bg-brand-bg/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link to={paths.home} className="flex items-center gap-3">
            <SiteLogoIcon className="h-8 w-8 text-brand-gold" />
            <span className="font-display text-lg font-semibold">Learning with AI</span>
          </Link>
          <div className="flex items-center gap-2">
            <AppearanceButton variant="icon" />
            <Link to={paths.home} className="btn-quiet">Open app</Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        {error ? (
          <div className="card p-8 text-center">
            <h1 className="text-2xl font-semibold">Portfolio not found</h1>
            <p className="mt-2 text-brand-text-muted">{error}</p>
            <div className="mt-6"><Link to={paths.home} className="btn-primary">Go home</Link></div>
          </div>
        ) : !data ? (
          <LoadingSpinner />
        ) : (
          <div className="space-y-8">
            {/* Hero */}
            <section className="card flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
              <Avatar avatar={data.avatar as UserAvatar} className="h-20 w-20 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-brand-text-muted">Verified learner portfolio</p>
                <h1 className="mt-1 text-3xl font-semibold tracking-tight">{data.name}</h1>
                {data.headline && <p className="mt-1 text-base font-medium text-brand-gold-text">{data.headline}</p>}
                {data.bio && <p className="mt-2 max-w-[65ch] whitespace-pre-wrap text-sm leading-relaxed text-brand-text-muted">{data.bio}</p>}
              </div>
              <dl className="grid grid-cols-3 gap-3 text-center sm:flex-shrink-0">
                <div className="inset-card px-3 py-2.5">
                  <dd className="text-lg font-semibold">{data.courses.length}</dd>
                  <dt className="text-xs text-brand-text-muted">Courses</dt>
                </div>
                <div className="inset-card px-3 py-2.5">
                  <dd className="text-lg font-semibold">{data.certificates.length}</dd>
                  <dt className="text-xs text-brand-text-muted">Certs</dt>
                </div>
                <div className="inset-card px-3 py-2.5">
                  <dd className="text-lg font-semibold">{data.projects.length}</dd>
                  <dt className="text-xs text-brand-text-muted">Projects</dt>
                </div>
              </dl>
            </section>

            {/* Verified Certificates */}
            {data.certificates.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xl font-semibold">Verified certificates</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.certificates.map(c => (
                    <Link
                      key={c.code}
                      to={paths.certificate(c.code)}
                      className="card flex flex-col justify-between gap-3 p-5 transition hover:border-brand-gold/60"
                    >
                      <div>
                        <p className="font-semibold">{c.course}</p>
                        <p className="mt-1 text-xs text-brand-text-muted">{c.modules} modules · {c.score}% average · Issued {fmtDate(c.issuedAt)}</p>
                      </div>
                      <span className="text-xs font-medium text-brand-gold-text">Verify certificate →</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Graded Projects */}
            {data.projects.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xl font-semibold">Graded projects</h2>
                <div className="space-y-4">
                  {data.projects.map(p => (
                    <article key={p.id} className="card space-y-3 p-6">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-brand-text-muted">{p.courseTitle} · {p.moduleTitle}</p>
                          <h3 className="mt-0.5 text-lg font-semibold">{p.projectTitle}</h3>
                        </div>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium uppercase ${p.verdict === 'great' ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-500' : 'border-brand-gold/40 bg-brand-gold/15 text-brand-gold-text'}`}>
                          {p.verdict}
                        </span>
                      </div>
                      {p.summary && <p className="text-sm text-brand-text-muted">{p.summary}</p>}
                      {p.strengths.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5">
                          {p.strengths.map((s, i) => (
                            <li key={i} className="rounded-md border border-brand-border bg-brand-surface-light px-2.5 py-1 text-xs">{s}</li>
                          ))}
                        </ul>
                      )}
                      {p.workExcerpt && (
                        <details className="rounded-lg border border-brand-border bg-brand-surface-light/40 p-3 text-sm">
                          <summary className="cursor-pointer font-medium">View submission excerpt</summary>
                          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs text-brand-text-muted">{p.workExcerpt}</pre>
                        </details>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Course Progress */}
            {data.courses.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xl font-semibold">Coursework</h2>
                <div className="card divide-y divide-brand-border p-5">
                  {data.courses.map(c => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0 text-sm">
                      <span className="font-medium">{c.title}</span>
                      <span className="text-brand-text-muted">
                        {c.passedModules}/{c.totalModules} modules passed{c.avgScore !== null ? ` · ${c.avgScore}% avg` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
