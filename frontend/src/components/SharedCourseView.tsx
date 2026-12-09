import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { AppUser } from '../types';
import { paths } from '../lib/paths';
import { LoadingSpinner } from './LoadingSpinner';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { AppearanceButton } from './Appearance';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';

export const SharedCourseView: React.FC<{ token: string; user: AppUser | null; onCloned: () => Promise<void> }> = ({ token, user, onCloned }) => {
  const [data, setData] = useState<db.SharedCoursePreview | null>(null);
  const [error, setError] = useState('');
  const [cloning, setCloning] = useState(false);
  const [openLesson, setOpenLesson] = useState<{ mi: number; li: number } | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setError('');
    db.getSharedCourse(token)
      .then(res => { if (active) setData(res); })
      .catch((e: any) => { if (active) setError(e?.message || 'This shared course link is invalid or has been revoked.'); });
    return () => { active = false; };
  }, [token]);

  const clone = async () => {
    if (!user) { navigate(paths.login); return; }
    setCloning(true);
    try {
      const created = await db.cloneSharedCourse(token);
      await onCloned();
      notify('Course cloned to your library.');
      navigate(paths.plan(created.planId));
    } catch (e: any) {
      notify(e?.message || 'Could not clone this course.');
    } finally {
      setCloning(false);
    }
  };

  const modules = data?.course?.modules ?? [];
  const totalLessons = modules.reduce((n, m) => n + (m.lessons?.length ?? 0), 0);
  const activeLesson = openLesson ? modules[openLesson.mi]?.lessons?.[openLesson.li] : null;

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
            {user
              ? <Button asChild variant="outline"><Link to={paths.home}>Dashboard</Link></Button>
              : <>
                  <Button asChild variant="ghost" className="px-3 text-brand-text-muted hover:text-brand-text"><Link to={paths.login}>Sign in</Link></Button>
                  <Button asChild variant="outline" className="hidden sm:inline-flex"><Link to={paths.register}>Create account</Link></Button>
                </>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        {error ? (
          <div className="card p-8 text-center">
            <h1 className="text-2xl font-semibold">Course not available</h1>
            <p className="mt-2 text-brand-text-muted">{error}</p>
            <div className="mt-6"><Button asChild><Link to={paths.home}>Go home</Link></Button></div>
          </div>
        ) : !data ? (
          <LoadingSpinner />
        ) : (
          <div className="space-y-6">
            <section className="card p-6 sm:p-8">
              <p className="text-xs uppercase tracking-wide text-brand-text-muted">Shared course · by {data.author}</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">{data.course.title}</h1>
              {data.course.topic && data.course.topic !== data.course.title && (
                <p className="mt-2 text-brand-text-muted">{data.course.topic}</p>
              )}
              <p className="mt-3 text-sm text-brand-text-muted">
                {modules.length} {modules.length === 1 ? 'module' : 'modules'} · {totalLessons} {totalLessons === 1 ? 'lesson' : 'lessons'} · Ready to clone at zero AI cost
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Button onClick={clone} disabled={cloning}>
                  {cloning ? 'Cloning…' : user ? 'Clone to my library' : 'Sign in to clone to your library'}
                </Button>
                {activeLesson && (
                  <Button variant="outline" onClick={() => setOpenLesson(null)}>Back to course outline</Button>
                )}
              </div>
            </section>

            {activeLesson ? (
              <article className="card space-y-5 p-6 sm:p-8">
                <div>
                  <p className="text-xs uppercase tracking-wide text-brand-text-muted">
                    Module {(openLesson?.mi ?? 0) + 1} · Lesson {(openLesson?.li ?? 0) + 1}
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold">{activeLesson.title}</h2>
                  {activeLesson.description && <p className="mt-2 text-brand-text-muted">{activeLesson.description}</p>}
                </div>
                {Array.isArray(activeLesson.concepts) && activeLesson.concepts.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {activeLesson.concepts.map((c: string, i: number) => (
                      <span key={i} className="rounded-full border border-brand-border bg-brand-text/[.04] px-3 py-1 text-xs">{c}</span>
                    ))}
                  </div>
                )}
                {Array.isArray(activeLesson.contentParts) && activeLesson.contentParts.length > 0 ? (
                  <div className="space-y-4 border-t border-brand-border pt-5">
                    {activeLesson.contentParts.map((part: any, i: number) => (
                      part.type === 'code' ? (
                        <pre key={i} className="overflow-x-auto rounded-lg border border-brand-border bg-brand-surface-light p-4 text-sm"><code>{part.content}</code></pre>
                      ) : (
                        <div key={i} className="whitespace-pre-wrap leading-relaxed text-brand-text/90">{part.content}</div>
                      )
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-brand-text-muted">This lesson hasn’t been written yet. Clone the course to generate it in your library.</p>
                )}
              </article>
            ) : (
              <section className="card divide-y divide-brand-border p-5 sm:p-7">
                {modules.map((m, mi) => (
                  <div key={mi} className="py-4 first:pt-0 last:pb-0">
                    <h2 className="text-lg font-semibold">{mi + 1}. {m.title}</h2>
                    {m.description && <p className="mt-1 text-sm text-brand-text-muted">{m.description}</p>}
                    {Array.isArray(m.lessons) && m.lessons.length > 0 && (
                      <ul className="mt-3 space-y-1.5">
                        {m.lessons.map((l: any, li: number) => (
                          <li key={li}>
                            <button
                              onClick={() => setOpenLesson({ mi, li })}
                              className="flex w-full items-center justify-between gap-3 rounded-lg border border-transparent px-3 py-2 text-left text-sm transition hover:border-brand-border hover:bg-brand-text/[.03]"
                            >
                              <span className="font-medium">{li + 1}. {l.title}</span>
                              <span className="text-xs text-brand-text-muted">
                                {Array.isArray(l.contentParts) && l.contentParts.length > 0 ? 'Preview' : 'Outline only'}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
