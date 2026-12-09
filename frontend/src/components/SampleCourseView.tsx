import React, { useEffect, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { LearningPlan } from '../types';
import { isSample } from '../lib/sample';
import { planPercent, shortTitle } from '../lib/progress';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { PageHeader } from './Page';
import { CheckIcon } from './icons/CheckIcon';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

interface Props {
  userId: string;
  plans: LearningPlan[];
  isLoaded: boolean;
  onAdd: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpen: (plan: LearningPlan) => void;
  onBack: () => void;
}

const TOUR_FEATURES = [
  { title: 'Interactive Quizzes', desc: 'Instant grading, explanations, and weak-spot tracking.' },
  { title: 'Spaced-Repetition Review', desc: '3D flashcards scheduled right before you forget.' },
  { title: 'In-Browser Code Runner', desc: 'Run live Python right inside a lesson with zero setup.' },
  { title: 'AI Tutor & Teach-Back', desc: 'Ask follow-up questions or explain concepts back.' },
  { title: 'Streaks & Analytics', desc: 'Track daily momentum, mastery, and study heatmaps.' },
  { title: 'Verified Certificate', desc: 'Finish the modules to unlock a shareable certificate.' },
];

// Help > Sample course: what the sample course is, and a button to add it (new accounts already have it).
// Its outline comes from the server, where the course itself is written.
export const SampleCourseView: React.FC<Props> = ({ userId, plans, isLoaded, onAdd, onRefresh, onOpen, onBack }) => {
  const [outline, setOutline] = useState<db.SampleOutline | null>(null);
  const [outlineFailed, setOutlineFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    db.getSampleOutline().then(setOutline).catch(() => setOutlineFailed(true));
  }, []);

  const lessons = outline ? outline.modules.reduce((n, m) => n + m.lessons.length, 0) : 6;
  const moduleCount = outline ? outline.modules.length : 2;
  const have = plans.find(p => isSample(p) && p.ownerId === userId);
  const progress = have ? planPercent(have) : 0;

  const add = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onAdd();
    } catch (e: any) {
      if (e?.status === 409) await onRefresh();
      else setError(e?.message || 'The course could not be added.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page space-y-5">
      <PageHeader
        title="Sample course"
        intro="A short, ready-made course that teaches the science of learning while touring every feature in the app."
        onBack={onBack}
      />

      {/* Hero Banner */}
      <section className="card relative overflow-hidden p-6 sm:p-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-gold via-brand-gold/60 to-transparent"
          aria-hidden="true"
        />
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="border border-brand-gold/40 bg-brand-gold/15 px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-gold-text">
                Starter Course · Free
              </Badge>
              <Badge variant="secondary" className="border border-brand-good/35 bg-brand-good/10 px-2.5 text-[11px] font-medium text-brand-good">
                0 AI credits required
              </Badge>
              {have && (
                <Badge variant="outline" className="gap-1 bg-brand-well px-2.5 text-[11px] font-medium text-brand-text-muted">
                  <CheckIcon className="h-3 w-3 text-brand-gold-text" />
                  In your library · {progress}% complete
                </Badge>
              )}
            </div>

            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              {outline ? shortTitle(outline.title) : 'Learn How to Learn'}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-brand-text-muted sm:text-[15px]">
              The science of remembering what you study, distilled into {lessons} bite-sized lessons and {moduleCount} interactive quizzes.
              Each lesson pairs a proven memory technique with a hands-on part of Learning with AI so you master the platform in under 15 minutes.
            </p>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            {!isLoaded ? (
              <LoadingSpinner />
            ) : have ? (
              <>
                <Button className="px-5" type="button" onClick={() => onOpen(have)}>
                  {progress > 0 && progress < 100 ? `Continue course (${progress}%) →` : 'Open course →'}
                </Button>
                <span className="text-xs text-brand-text-muted">Already added to your courses</span>
              </>
            ) : (
              <>
                <Button className="px-5" type="button" onClick={add} disabled={busy}>
                  {busy ? 'Adding…' : 'Add to my courses'}
                </Button>
                <span className="text-xs text-brand-text-muted">Instant setup · No API call needed</span>
              </>
            )}
          </div>
        </div>

        {error && (
          <Alert variant="destructive" className="mt-4" role="alert"><CircleAlert /><AlertDescription>
            {error}
          </AlertDescription></Alert>
        )}

        {/* 4-Stat Overview Strip */}
        <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-brand-border/70 pt-5 sm:grid-cols-4">
          {[
            { label: 'Modules', value: String(moduleCount), sub: 'Structured chapters' },
            { label: 'Lessons', value: String(lessons), sub: '~2–3 min each' },
            { label: 'Quizzes', value: String(moduleCount), sub: 'Instant feedback' },
            { label: 'AI Credit Cost', value: '$0', sub: '100% pre-built' },
          ].map(stat => (
            <div key={stat.label} className="rounded-xl border border-brand-border/70 bg-brand-well px-3.5 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">{stat.label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">{stat.value}</dd>
              <p className="mt-0.5 text-[11px] text-brand-text-muted">{stat.sub}</p>
            </div>
          ))}
        </dl>
      </section>

      {/* Main 2-Column Content */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Curriculum Syllabus */}
        <section className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-brand-text-muted">Course syllabus</h3>
            <span className="text-xs text-brand-text-muted">{lessons} lessons total</span>
          </div>

          {outlineFailed && (
            <div className="card p-5 text-sm text-brand-text-muted">
              The list of lessons couldn&apos;t load just now, but you can still add and open the course above.
            </div>
          )}

          {outline && (
            <div className="grid gap-4 sm:grid-cols-2">
              {outline.modules.map((m, i) => (
                <div key={m.title} className="card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-gold-text">
                      Module {String(i + 1).padStart(2, '0')}
                    </span>
                    <Badge variant="outline" className="bg-brand-well px-2.5 text-[11px] text-brand-text-muted">
                      {m.lessons.length} lessons
                    </Badge>
                  </div>
                  <h4 className="mt-1.5 text-base font-semibold">{m.title}</h4>
                  <ol className="mt-3.5 space-y-2">
                    {m.lessons.map((l, li) => (
                      <li
                        key={l}
                        className="flex items-start gap-2.5 rounded-lg border border-brand-border/60 bg-brand-well px-3 py-2 text-sm"
                      >
                        <span className="mt-0.5 inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-brand-gold/15 font-mono text-[11px] font-semibold text-brand-gold-text">
                          {li + 1}
                        </span>
                        <span className="leading-snug text-brand-text">{l}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Feature Tour Sidebar */}
        <aside className="card p-5">
          <h3 className="text-sm font-semibold">What you&apos;ll try inside</h3>
          <p className="mt-1 text-xs text-brand-text-muted">
            Every core tool in Learning with AI is built into this walkthrough.
          </p>
          <ul className="mt-4 space-y-2.5">
            {TOUR_FEATURES.map(f => (
              <li key={f.title} className="flex items-start gap-2.5 rounded-lg border border-brand-border/60 bg-brand-well p-3">
                <CheckIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-gold-text" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-brand-text">{f.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-brand-text-muted">{f.desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
};
