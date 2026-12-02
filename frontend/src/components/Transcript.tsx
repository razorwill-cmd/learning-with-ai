import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { Panel } from './Page';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { PrinterIcon } from './icons/PrinterIcon';
import { useConfirm } from './Confirm';
import { LoadingSpinner } from './LoadingSpinner';

const verifyUrl = (code: string) => `${window.location.origin}${paths.transcript(code)}`;
const certUrl = (code: string) => `${window.location.origin}${paths.certificate(code)}`;
const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
export const transcriptId = (code: string) => `TR-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`;
const pct = (n: number | null) => (n === null ? '—' : `${n}%`);

const copyText = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } };

// Page header and footer on every printed sheet (page margin boxes; browsers without them just skip it).
const PrintFrame: React.FC<{ code: string }> = ({ code }) => {
  const q = (s: string) => JSON.stringify(s);
  const css = `@page transcript {
    @top-left { content: ${q(`Learning with AI — Official Transcript · ${transcriptId(code)}`)}; font: 9pt system-ui, sans-serif; color: #444; }
    @bottom-left { content: ${q(`Verify at ${verifyUrl(code)}`)}; font: 9pt system-ui, sans-serif; color: #444; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9pt system-ui, sans-serif; color: #444; }
  }`;
  return <style>{css}</style>;
};

const Fact: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div><dt className="text-xs uppercase tracking-wider text-neutral-500">{label}</dt><dd className="mt-0.5 text-lg font-medium text-neutral-900">{value}</dd></div>
);

const resultOf = (m: db.TranscriptModule) =>
  m.passed ? (m.passedAt ? `Passed ${shortDate(m.passedAt)}` : 'Passed') : m.attempts > 0 ? 'Not yet passed' : '—';

// The document itself: black on white like an academic record, the same on screen and on paper.
export const TranscriptDocument: React.FC<{ t: db.Transcript }> = ({ t }) => {
  const d = t.data, s = d.summary, h = d.habits;
  return (
    <article className="transcript paper mx-auto w-full max-w-[900px] bg-white px-6 py-8 text-neutral-900 shadow-float sm:px-12 sm:py-12 print:shadow-none">
      <PrintFrame code={t.code} />
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-neutral-900 pb-5">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium text-neutral-600"><SiteLogoIcon className="h-5 w-5" />Learning with AI</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight">Official Transcript</h1>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-neutral-500">Transcript ID</dt><dd className="font-mono">{transcriptId(t.code)}</dd>
          <dt className="text-neutral-500">Issued</dt><dd>{date(t.issuedAt)}</dd>
        </dl>
      </header>

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <div><p className="text-xs uppercase tracking-wider text-neutral-500">Member</p><p className="mt-0.5 text-2xl font-medium">{d.name}</p></div>
        {d.learningSince && <div><p className="text-xs uppercase tracking-wider text-neutral-500">Learning since</p><p className="mt-0.5 text-lg">{date(d.learningSince)}</p></div>}
      </section>

      <section className="mt-8">
        <h2 className="border-b border-neutral-300 pb-1 text-sm font-semibold uppercase tracking-wider">Summary</h2>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Fact label="Courses" value={`${s.courses} (${s.completed} completed)`} />
          <Fact label="Modules passed" value={`${s.modulesPassed} of ${s.modulesTotal}`} />
          <Fact label="Lessons finished" value={s.lessonsFinished} />
          <Fact label="Quiz average (passed modules)" value={pct(s.quizAverage)} />
          <Fact label="Projects submitted" value={s.projects} />
        </dl>
        <p className="mt-4 text-sm text-neutral-700">
          <span className="font-medium">Study habits (across all learning):</span>{' '}
          {h.studyDays} study {h.studyDays === 1 ? 'day' : 'days'} · best streak {h.bestStreak} {h.bestStreak === 1 ? 'day' : 'days'} · {h.reviewAnswered} review {h.reviewAnswered === 1 ? 'question' : 'questions'} answered{h.reviewCorrectPct !== null ? `, ${h.reviewCorrectPct}% correct` : ''}
        </p>
      </section>

      {d.courses.map((c, i) => (
        <section key={i} className="transcript-course mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-300 pb-1">
            <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{c.title}</h2>
            <p className="text-sm">{c.status === 'completed' ? 'Completed' : 'In progress'} · {c.percent}% complete · quiz average {pct(c.quizAverage)}</p>
          </div>
          <table className="mt-3 w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-400 text-xs uppercase tracking-wider text-neutral-500">
                <th className="py-2 pr-2 font-medium">#</th><th className="py-2 pr-2 font-medium">Module</th><th className="py-2 pr-2 text-right font-medium">Best score</th>
                <th className="py-2 pr-2 text-right font-medium">Attempts</th><th className="py-2 pr-2 font-medium">Result</th><th className="py-2 text-right font-medium">Lessons</th>
              </tr>
            </thead>
            <tbody>
              {c.modules.map(m => (
                <tr key={m.n} className="border-b border-neutral-200 align-top">
                  <td className="py-2 pr-2 tabular-nums">{m.n}</td>
                  <td className="py-2 pr-2 [overflow-wrap:anywhere]">{m.title}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m.bestScore === null ? '—' : `${m.bestScore}%`}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{m.attempts}</td>
                  <td className="py-2 pr-2">{resultOf(m)}</td>
                  <td className="py-2 text-right tabular-nums">{m.started ? `${m.lessonsDone} of ${m.lessonsTotal}` : 'Not started'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 space-y-1 text-sm text-neutral-700">
            {c.projects.count > 0 && <p>Projects submitted: {c.projects.count}{c.projects.latest ? `, latest ${shortDate(c.projects.latest)}` : ''}</p>}
            {c.certificate && (t.certificatesLive[c.certificate]
              ? <p>Certificate of completion: <a href={certUrl(c.certificate)} className="underline [overflow-wrap:anywhere]">{certUrl(c.certificate)}</a></p>
              : <p>Certificate since removed by its owner</p>)}
          </div>
        </section>
      ))}

      <footer className="mt-10 border-t border-neutral-300 pt-4 text-xs text-neutral-600">
        <p>Scores are each module quiz's best attempt.</p>
        <p className="mt-1 [overflow-wrap:anywhere]">Check this transcript at {verifyUrl(t.code)}</p>
      </footer>
    </article>
  );
};

// The link anyone can open, signed in or not. Its owner also gets Copy link and Withdraw.
export const PublicTranscript: React.FC<{ code: string }> = ({ code }) => {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [t, setT] = useState<db.Transcript | null | undefined>(undefined);
  const [unreachable, setUnreachable] = useState(false);
  const [mine, setMine] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setT(undefined); setUnreachable(false); setMine(false); setError('');
    // Only a 404 means "no such transcript"; anything else must not look like a withdrawal.
    db.getTranscript(code).then(v => { if (live) setT(v); }).catch((e: any) => { if (!live) return; if (e?.status === 404) setT(null); else { setUnreachable(true); setT(null); } });
    if (db.isSignedIn()) db.myTranscripts().then(list => { if (live) setMine(list.some(x => x.code === code)); }).catch(() => { if (live) setMine(false); });
    return () => { live = false; };
  }, [code]);
  useEffect(() => { // keep it out of search engines
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.appendChild(m);
    return () => m.remove();
  }, []);
  const withdraw = async () => {
    if (!(await confirm({ title: 'Withdraw this transcript?', body: 'Its link stops working for everyone who has it. You can issue a new one any time.', action: 'Withdraw transcript', danger: true }))) return;
    try { await db.withdrawTranscript(code); navigate(paths.settings); } catch (e: any) { setError(e?.message || 'That did not work.'); }
  };

  return createPortal(
    <div className="book fixed inset-0 z-50 overflow-auto bg-brand-bg">
      <div className="book-toolbar sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-brand-border bg-brand-bg/95 px-4 py-3 backdrop-blur sm:px-8">
        {db.isSignedIn()
          ? <button onClick={() => navigate(paths.settings)} className="btn-quiet"><ArrowLeftIcon className="h-4 w-4" />Settings</button>
          : <Link to={paths.home} className="btn-quiet">Learning with AI</Link>}
        {t && <div className="flex flex-wrap gap-2">
          {mine && <button onClick={async () => { if (await copyText(verifyUrl(code))) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }} className="btn-quiet">{copied ? 'Link copied' : 'Copy link'}</button>}
          {mine && <button onClick={withdraw} className="btn-quiet hover:text-brand-bad">Withdraw</button>}
          <button onClick={() => window.print()} className="btn-primary"><PrinterIcon className="h-4 w-4" />Print or save as PDF</button>
        </div>}
      </div>
      <main className="px-4 py-8 sm:px-8">
        {error && <p role="alert" className="mx-auto mb-4 max-w-[900px] rounded-lg bg-brand-bad/10 p-4 text-brand-bad">{error}</p>}
        {t === undefined ? <LoadingSpinner /> : unreachable ? (
          <div className="card mx-auto max-w-xl p-8 text-center"><p className="text-xl font-medium">Could not check this transcript right now</p><p className="mt-2 text-brand-text-muted">The server did not answer. Please try again in a minute.</p><button onClick={() => window.location.reload()} className="btn-quiet mt-4">Try again</button></div>
        ) : t ? (
          <>
            <p className="book-toolbar mx-auto mb-4 flex max-w-[900px] items-center gap-2 text-sm text-brand-good"><span aria-hidden="true">✓</span>Verified record — issued by Learning with AI on {date(t.issuedAt)}</p>
            <TranscriptDocument t={t} />
          </>
        ) : (
          <div className="card mx-auto max-w-xl p-8 text-center"><p className="text-xl font-medium">Transcript not found</p><p className="mt-2 text-brand-text-muted">No transcript has this code. It may have been withdrawn by its owner.</p></div>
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
  const load = () => db.myTranscripts().then(setList).catch((e: any) => setError(e?.message || 'Could not load your transcripts.'));
  useEffect(() => { load(); }, []);
  const withdraw = async (code: string) => {
    if (!(await confirm({ title: 'Withdraw this transcript?', body: 'Its link stops working for everyone who has it. You can issue a new one any time.', action: 'Withdraw transcript', danger: true }))) return;
    try { await db.withdrawTranscript(code); await load(); } catch (e: any) { setError(e?.message || 'That did not work.'); }
  };
  return (
    <Panel title="Transcript" intro="An official record of your courses and scores, with a link anyone can use to check it.">
      {error && <p className="notice-bad mb-3">{error}</p>}
      {list && list.length > 0 && (
        <ul className="mb-4 max-h-[300px] space-y-2 overflow-y-auto">
          {list.map(x => (
            <li key={x.code} className="row flex-wrap gap-2">
              <span className="min-w-0"><span className="block">{date(x.issuedAt)} · {x.courses} {x.courses === 1 ? 'course' : 'courses'}</span><span className="block font-mono text-sm text-brand-text-muted">{transcriptId(x.code)}</span></span>
              <span className="flex flex-wrap gap-1">
                <button onClick={() => navigate(paths.transcript(x.code))} className="btn-quiet">Open</button>
                <button onClick={async () => { if (await copyText(verifyUrl(x.code))) { setCopied(x.code); setTimeout(() => setCopied(''), 1800); } }} className="btn-quiet">{copied === x.code ? 'Link copied' : 'Copy link'}</button>
                <button onClick={() => withdraw(x.code)} className="btn-quiet hover:text-brand-bad">Withdraw</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <button onClick={() => navigate(paths.issueTranscript)} className="btn-primary">Issue transcript</button>
    </Panel>
  );
};
