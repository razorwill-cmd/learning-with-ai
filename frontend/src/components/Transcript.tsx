import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { Panel } from './Page';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { PrinterIcon } from './icons/PrinterIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { CheckIcon } from './icons/CheckIcon';
import { useConfirm } from './Confirm';
import { LoadingSpinner } from './LoadingSpinner';
import { notify } from './Toast';

const verifyUrl = (code: string) => `${window.location.origin}${paths.transcript(code)}`;
const certUrl = (code: string) => `${window.location.origin}${paths.certificate(code)}`;
const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
export const transcriptId = (code: string) => `TR-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`;
const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

const copyText = async (s: string) => {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    return false;
  }
};

// Page header and footer on every printed sheet (page margin boxes; browsers without them just skip it).
const PrintFrame: React.FC<{ code: string }> = ({ code }) => {
  const q = (s: string) => JSON.stringify(s);
  const css = `@page transcript {
    @top-left { content: ${q(`Learning with AI — Official Academic Transcript · ${transcriptId(code)}`)}; font: 9pt system-ui, sans-serif; color: #444; }
    @bottom-left { content: ${q(`Verify at ${verifyUrl(code)}`)}; font: 9pt system-ui, sans-serif; color: #444; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9pt system-ui, sans-serif; color: #444; }
  }`;
  return <style>{css}</style>;
};

const OfficialSeal: React.FC = () => (
  <svg viewBox="0 0 88 88" className="h-16 w-16 flex-shrink-0 text-neutral-900" aria-hidden="true">
    <circle cx="44" cy="44" r="40" fill="none" stroke="currentColor" strokeWidth="1.75" strokeDasharray="3 2" />
    <circle cx="44" cy="44" r="34" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="44" cy="44" r="24" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.55" />
    <path d="M35 44.5 L41 50.5 L53.5 37.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <text x="44" y="20" textAnchor="middle" fontSize="6.5" fontWeight="700" letterSpacing="1.4" fill="currentColor">VERIFIED</text>
    <text x="44" y="73" textAnchor="middle" fontSize="6" fontWeight="600" letterSpacing="1.2" fill="currentColor">OFFICIAL</text>
  </svg>
);

const FactCard: React.FC<{ label: string; value: React.ReactNode; sub?: string }> = ({ label, value, sub }) => (
  <div className="rounded-lg border border-neutral-200 bg-neutral-50/80 px-3.5 py-3 print:bg-white">
    <dt className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">{label}</dt>
    <dd className="mt-1 text-xl font-semibold tabular-nums text-neutral-900">{value}</dd>
    {sub && <p className="mt-0.5 text-[11px] text-neutral-500">{sub}</p>}
  </div>
);

const resultBadge = (m: db.TranscriptModule) => {
  if (m.passed) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 print:border-neutral-400 print:bg-transparent print:text-neutral-900">
        ✓ {m.passedAt ? `Passed ${shortDate(m.passedAt)}` : 'Passed'}
      </span>
    );
  }
  if (m.attempts > 0) {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 print:border-neutral-300 print:bg-transparent print:text-neutral-700">
        In progress
      </span>
    );
  }
  return <span className="text-neutral-400">—</span>;
};

// The document itself: university-grade black on white academic record, identical on screen and paper.
export const TranscriptDocument: React.FC<{ t: db.Transcript }> = ({ t }) => {
  const d = t.data, s = d.summary, h = d.habits;
  return (
    <article className="transcript paper mx-auto w-full max-w-[920px] rounded-xl border border-neutral-300/90 bg-white px-6 py-8 text-neutral-900 shadow-xl sm:px-12 sm:py-12 print:rounded-none print:border-0 print:shadow-none">
      <PrintFrame code={t.code} />

      {/* Double-rule Academic Letterhead */}
      <header className="border-b-[3px] border-double border-neutral-900 pb-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-neutral-600">
              <SiteLogoIcon className="h-5 w-5" />
              Learning with AI · Office of Academic Records
            </p>
            <h1 className="mt-2.5 font-serif text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">
              Official Academic Transcript
            </h1>
            <p className="mt-1 text-xs text-neutral-500">
              Verified snapshot of completed coursework, module assessments, and submitted projects.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-right text-xs sm:text-sm">
              <dt className="font-medium text-neutral-500">Transcript ID</dt>
              <dd className="font-mono font-semibold text-neutral-900">{transcriptId(t.code)}</dd>
              <dt className="font-medium text-neutral-500">Date Issued</dt>
              <dd className="text-neutral-900">{date(t.issuedAt)}</dd>
              <dt className="font-medium text-neutral-500">Status</dt>
              <dd className="font-semibold text-emerald-700 print:text-neutral-900">Verified</dd>
            </dl>
            <OfficialSeal />
          </div>
        </div>
      </header>

      {/* Learner Record Strip */}
      <section className="mt-6 grid gap-4 rounded-lg border border-neutral-200 bg-neutral-50/70 p-4 sm:grid-cols-3 print:bg-white">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Learner Name</p>
          <p className="mt-0.5 font-serif text-2xl font-semibold text-neutral-950">{d.name}</p>
        </div>
        {d.learningSince && (
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Enrolled Since</p>
            <p className="mt-1 text-base font-medium text-neutral-900">{date(d.learningSince)}</p>
          </div>
        )}
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Courses Included</p>
          <p className="mt-1 text-base font-medium text-neutral-900">
            {s.courses} {s.courses === 1 ? 'course' : 'courses'} ({s.completed} completed)
          </p>
        </div>
      </section>

      {/* Executive Summary KPIs */}
      <section className="mt-8">
        <h2 className="border-b border-neutral-300 pb-1.5 text-xs font-bold uppercase tracking-[0.16em] text-neutral-700">
          Academic Summary
        </h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <FactCard label="Courses" value={s.courses} sub={`${s.completed} completed`} />
          <FactCard label="Modules Passed" value={`${s.modulesPassed}/${s.modulesTotal}`} />
          <FactCard label="Lessons Done" value={s.lessonsFinished} />
          <FactCard label="Quiz Average" value={pct(s.quizAverage)} sub="passed modules" />
          <FactCard label="Projects" value={s.projects} sub="submitted" />
        </dl>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/60 px-4 py-2.5 text-xs text-neutral-700 print:bg-white">
          <span className="font-semibold uppercase tracking-wider text-neutral-500">Study Consistency</span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span><strong>{h.studyDays}</strong> study {h.studyDays === 1 ? 'day' : 'days'}</span>
            <span aria-hidden="true">·</span>
            <span><strong>{h.bestStreak}</strong>-day best streak</span>
            <span aria-hidden="true">·</span>
            <span>
              <strong>{h.reviewAnswered}</strong> review {h.reviewAnswered === 1 ? 'card' : 'cards'}
              {h.reviewCorrectPct !== null ? ` (${h.reviewCorrectPct}% accuracy)` : ''}
            </span>
          </span>
        </div>
      </section>

      {/* Coursework Breakdown */}
      {d.courses.map((c, i) => (
        <section key={i} className="transcript-course mt-9">
          <div className="rounded-t-lg border border-b-0 border-neutral-300 bg-neutral-100/80 px-4 py-3 print:bg-neutral-50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-semibold text-neutral-950 [overflow-wrap:anywhere]">{c.title}</h2>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    c.status === 'completed'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 print:border-neutral-500 print:bg-transparent print:text-neutral-900'
                      : 'border-neutral-300 bg-white text-neutral-700'
                  }`}
                >
                  {c.status === 'completed' ? 'Completed' : 'In Progress'}
                </span>
              </div>
              <p className="text-xs font-medium tabular-nums text-neutral-700">
                {c.percent}% complete · Quiz avg: <strong>{pct(c.quizAverage)}</strong>
              </p>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 print:hidden">
              <div className="h-full rounded-full bg-neutral-800" style={{ width: `${c.percent}%` }} />
            </div>
          </div>

          <div className="overflow-x-auto rounded-b-lg border border-neutral-300">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-300 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
                  <th className="px-3 py-2.5 font-semibold">#</th>
                  <th className="px-3 py-2.5 font-semibold">Module</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Best Score</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Attempts</th>
                  <th className="px-3 py-2.5 font-semibold">Result</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Lessons</th>
                </tr>
              </thead>
              <tbody>
                {c.modules.map((m, mi) => (
                  <tr
                    key={m.n}
                    className={`border-b border-neutral-200 last:border-b-0 align-middle ${
                      mi % 2 === 1 ? 'bg-neutral-50/40 print:bg-transparent' : ''
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-neutral-500">{m.n}</td>
                    <td className="px-3 py-2.5 font-medium text-neutral-900 [overflow-wrap:anywhere]">{m.title}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {m.bestScore === null ? '—' : `${m.bestScore}%`}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-neutral-600">{m.attempts}</td>
                    <td className="px-3 py-2.5">{resultBadge(m)}</td>
                    <td className="px-3 py-2.5 text-right text-xs tabular-nums text-neutral-600">
                      {m.started ? `${m.lessonsDone} of ${m.lessonsTotal}` : 'Not started'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(c.projects.count > 0 || c.certificate) && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-neutral-600">
              {c.projects.count > 0 && (
                <span>
                  <strong>Projects submitted:</strong> {c.projects.count}
                  {c.projects.latest ? ` (latest ${shortDate(c.projects.latest)})` : ''}
                </span>
              )}
              {c.certificate &&
                (t.certificatesLive[c.certificate] ? (
                  <span>
                    <strong>Certificate:</strong>{' '}
                    <a href={certUrl(c.certificate)} className="font-mono underline [overflow-wrap:anywhere]">
                      {certUrl(c.certificate)}
                    </a>
                  </span>
                ) : (
                  <span className="italic">Certificate withdrawn by owner</span>
                ))}
            </div>
          )}
        </section>
      ))}

      {/* Official Attestation Footer */}
      <footer className="mt-10 border-t-2 border-neutral-300 pt-5 text-xs text-neutral-600">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="font-semibold text-neutral-800">Verification &amp; Grading Policy</p>
            <p>Module scores reflect the learner&apos;s highest verified assessment attempt.</p>
            <p className="[overflow-wrap:anywhere]">
              Independently verify this record online at:{' '}
              <a href={verifyUrl(t.code)} className="font-mono underline">
                {verifyUrl(t.code)}
              </a>
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[11px] font-semibold text-neutral-800">{transcriptId(t.code)}</p>
            <p className="text-[11px] text-neutral-500">Issued {date(t.issuedAt)}</p>
          </div>
        </div>
      </footer>
    </article>
  );
};

// The link anyone can open, signed in or not. Its owner also gets Copy link, Export JSON, and Withdraw.
// signedIn comes from the app: on a fresh page load the page shows before the app knows who is signed in.
export const PublicTranscript: React.FC<{ code: string; signedIn: boolean }> = ({ code, signedIn }) => {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [t, setT] = useState<db.Transcript | null | undefined>(undefined);
  const [unreachable, setUnreachable] = useState(false);
  const [mine, setMine] = useState(false);
  const [copied, setCopied] = useState<'link' | 'id' | ''>('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setT(undefined);
    setUnreachable(false);
    setError('');
    db.getTranscript(code)
      .then(v => {
        if (live) setT(v);
      })
      .catch((e: any) => {
        if (!live) return;
        if (e?.status === 404) setT(null);
        else {
          setUnreachable(true);
          setT(null);
        }
      });
    return () => {
      live = false;
    };
  }, [code]);

  // Is it the viewer's own? Asked again once the app knows who is signed in.
  useEffect(() => {
    let live = true;
    setMine(false);
    if (signedIn) {
      db.myTranscripts()
        .then(list => {
          if (live) setMine(list.some(x => x.code === code));
        })
        .catch(() => {
          if (live) setMine(false);
        });
    }
    return () => {
      live = false;
    };
  }, [code, signedIn]);

  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex';
    document.head.appendChild(m);
    return () => m.remove();
  }, []);

  const withdraw = async () => {
    if (
      !(await confirm({
        title: 'Withdraw this transcript?',
        body: 'Its link stops working for everyone who has it. You can issue a new one any time.',
        action: 'Withdraw transcript',
        danger: true,
      }))
    )
      return;
    try {
      await db.withdrawTranscript(code);
      navigate(paths.settings);
    } catch (e: any) {
      setError(e?.message || 'That did not work.');
    }
  };

  const downloadJson = () => {
    if (!t) return;
    const payload = {
      ...t.data,
      transcriptId: transcriptId(t.code),
      issuedAt: new Date(t.issuedAt).toISOString(),
      verifyUrl: verifyUrl(t.code),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${transcriptId(t.code).toLowerCase()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Downloaded transcript record (.json).');
  };

  return createPortal(
    <div className="book fixed inset-0 z-50 overflow-auto bg-brand-bg">
      <div className="book-toolbar sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-brand-border bg-brand-surface/95 px-4 py-3 backdrop-blur-md print:hidden sm:px-8">
        <div className="flex items-center gap-2.5">
          {signedIn ? (
            <button onClick={() => navigate(paths.settings)} className="btn-quiet px-3 py-1.5 text-xs">
              <ArrowLeftIcon className="h-4 w-4" />
              Settings
            </button>
          ) : (
            <Link to={paths.home} className="btn-quiet px-3 py-1.5 text-xs">
              Learning with AI
            </Link>
          )}
          {t && (
            <button
              type="button"
              onClick={async () => {
                if (await copyText(transcriptId(code))) {
                  setCopied('id');
                  setTimeout(() => setCopied(''), 1800);
                }
              }}
              title="Copy Transcript ID"
              className="hidden items-center gap-1.5 rounded-full border border-brand-border bg-brand-well px-3 py-1 font-mono text-[11px] text-brand-text-muted transition hover:text-brand-text sm:inline-flex"
            >
              <span>{copied === 'id' ? 'ID copied!' : transcriptId(code)}</span>
            </button>
          )}
        </div>

        {t && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                if (await copyText(verifyUrl(code))) {
                  setCopied('link');
                  setTimeout(() => setCopied(''), 1800);
                }
              }}
              className="btn-quiet px-3 py-1.5 text-xs"
            >
              {copied === 'link' ? 'Link copied ✓' : 'Copy verify link'}
            </button>
            <button type="button" onClick={downloadJson} className="btn-quiet px-3 py-1.5 text-xs">
              <DownloadIcon className="h-3.5 w-3.5" />
              Export JSON
            </button>
            {mine && (
              <button onClick={withdraw} className="btn-quiet px-3 py-1.5 text-xs hover:text-brand-bad">
                Withdraw
              </button>
            )}
            <button onClick={() => window.print()} className="btn-primary px-3.5 py-1.5 text-xs">
              <PrinterIcon className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        )}
      </div>

      <main className="px-4 py-8 sm:px-8">
        {error && (
          <p role="alert" className="mx-auto mb-4 max-w-[920px] rounded-lg bg-brand-bad/10 p-4 text-sm text-brand-bad">
            {error}
          </p>
        )}
        {t === undefined ? (
          <LoadingSpinner />
        ) : unreachable ? (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <p className="text-xl font-medium">Could not check this transcript right now</p>
            <p className="mt-2 text-brand-text-muted">The server did not answer. Please try again in a minute.</p>
            <button onClick={() => window.location.reload()} className="btn-quiet mt-4">
              Try again
            </button>
          </div>
        ) : t ? (
          <>
            <div className="book-toolbar mx-auto mb-5 flex max-w-[920px] flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-good/35 bg-brand-good/10 px-4 py-2.5 text-xs text-brand-good print:hidden">
              <span className="flex items-center gap-2 font-medium">
                <CheckIcon className="h-4 w-4 flex-shrink-0" />
                Verified official record — issued by Learning with AI on {date(t.issuedAt)}
              </span>
              <span className="font-mono text-[11px] opacity-85">{transcriptId(t.code)}</span>
            </div>
            <TranscriptDocument t={t} />
          </>
        ) : (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <p className="text-xl font-medium">Transcript not found</p>
            <p className="mt-2 text-brand-text-muted">
              No transcript has this code. It may have been withdrawn by its owner.
            </p>
          </div>
        )}
      </main>
    </div>,
    document.body,
  );
};

// Settings: issued transcripts and the way to issue one.
export const TranscriptPanel: React.FC = () => {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [list, setList] = useState<db.TranscriptListItem[] | null>(null);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const load = () =>
    db
      .myTranscripts()
      .then(setList)
      .catch((e: any) => setError(e?.message || 'Could not load your transcripts.'));
  useEffect(() => {
    load();
  }, []);
  const withdraw = async (code: string) => {
    if (
      !(await confirm({
        title: 'Withdraw this transcript?',
        body: 'Its link stops working for everyone who has it. You can issue a new one any time.',
        action: 'Withdraw transcript',
        danger: true,
      }))
    )
      return;
    try {
      await db.withdrawTranscript(code);
      await load();
    } catch (e: any) {
      setError(e?.message || 'That did not work.');
    }
  };
  return (
    <Panel title="Official Transcript" intro="An official verifiable record of your courses and scores, with a shareable link anyone can check.">
      {error && <p className="notice-bad mb-3">{error}</p>}
      {list && list.length > 0 && (
        <ul className="mb-4 max-h-[300px] space-y-2 overflow-y-auto">
          {list.map(x => (
            <li key={x.code} className="row flex-wrap gap-2">
              <span className="min-w-0">
                <span className="block text-sm font-medium">
                  {date(x.issuedAt)} · {x.courses} {x.courses === 1 ? 'course' : 'courses'}
                </span>
                <span className="block font-mono text-xs text-brand-text-muted">{transcriptId(x.code)}</span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                <button onClick={() => navigate(paths.transcript(x.code))} className="btn-quiet px-3 py-1.5 text-xs">
                  Open
                </button>
                <button
                  onClick={async () => {
                    if (await copyText(verifyUrl(x.code))) {
                      setCopied(x.code);
                      setTimeout(() => setCopied(''), 1800);
                    }
                  }}
                  className="btn-quiet px-3 py-1.5 text-xs"
                >
                  {copied === x.code ? 'Copied ✓' : 'Copy link'}
                </button>
                <button
                  onClick={() => withdraw(x.code)}
                  className="btn-quiet px-3 py-1.5 text-xs hover:text-brand-bad"
                >
                  Withdraw
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <button onClick={() => navigate(paths.issueTranscript)} className="btn-primary text-xs">
        Issue new transcript
      </button>
    </Panel>
  );
};
