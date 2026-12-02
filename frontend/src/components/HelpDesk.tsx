import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { PageHeader, Panel } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { Notice } from '../views/Notice';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';

// The help desk: someone reports a problem, and it becomes a conversation with the admins, with a status.
export const KIND: Record<db.HelpKind, string> = { broken: 'Something’s broken', confusing: 'Something’s confusing', idea: 'An idea' };
const STATUS: Record<db.HelpStatus, string> = { new: 'New', 'in-progress': 'In progress', done: 'Done' };
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Tells the sidebar to fetch its badge again, once a reply has been read.
export const HELP_READ = 'help-read';

const StatusChip: React.FC<{ status: db.HelpStatus }> = ({ status }) => (
  <span className={`chip flex-shrink-0 ${status === 'done' ? '' : status === 'new' ? 'bg-brand-gold/15 text-brand-gold-text' : 'bg-brand-text/10'}`}>{STATUS[status]}</span>
);

const Conversation: React.FC<{ thread: db.HelpThread; mine: boolean }> = ({ thread, mine }) => (
  <ol className="space-y-3" aria-label="Messages">
    {thread.messages.map(m => (
      <li key={m.id} className={`rounded-lg px-4 py-3 ${m.fromAdmin ? 'bg-brand-gold/10' : 'bg-brand-text/[.045]'}`}>
        <p className="text-xs text-brand-text-muted">{m.fromAdmin ? `${m.authorName || 'The team'} (Learning with AI)` : mine ? 'You' : m.authorName || thread.userName || 'Them'} · {when(m.createdAt)}</p>
        <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
      </li>
    ))}
  </ol>
);

const Reply: React.FC<{ id: string; label: string; action: string; primary?: boolean; onSend: (text: string) => Promise<void> }> = ({ id, label, action, primary, onSend }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError('');
    try { await onSend(text); setText(''); } catch (err: any) { setError(err?.message || 'That didn’t send. Try again.'); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} className="mt-4">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <textarea id={id} value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={4000} className="field-sm mt-1.5" />
      {error && <p role="alert" className="notice-bad mt-2">{error}</p>}
      <button type="submit" disabled={busy || !text.trim()} className={`${primary ? 'btn-primary' : 'btn-quiet'} mt-2`}>{busy ? 'Sending…' : action}</button>
    </form>
  );
};

// --- The person who reports: /help-desk ---
export const HelpDeskView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const navigate = useNavigate();
  const from: string = (useLocation().state as { from?: string } | null)?.from || '';
  const [reports, setReports] = useState<db.HelpReport[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState<db.HelpKind>('broken');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { db.getHelpReports().then(setReports).catch(e => setLoadError(e?.message || 'Your reports could not be loaded.')); }, []);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const { id } = await db.sendHelpReport({ kind, text, page: from, agent: `${navigator.userAgent} · ${window.innerWidth}×${window.innerHeight}` });
      navigate(paths.helpReport(id));
    } catch (err: any) { setError(err?.message || 'The report didn’t send. Try again.'); setBusy(false); }
  };

  return (
    <div className="page"><div className="mx-auto max-w-3xl">
      <PageHeader title="Help desk" intro="Tell us when something’s broken or confusing, or share an idea. We reply here." onBack={onBack}>
        {!writing && <button onClick={() => setWriting(true)} className="btn-primary">Report a problem</button>}
      </PageHeader>
      {writing && (
        <Panel title="Report a problem" className="mb-4">
          <form onSubmit={send}>
            <fieldset>
              <legend className="text-sm font-medium">What kind?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(Object.keys(KIND) as db.HelpKind[]).map(k => (
                  <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${kind === k ? 'border-brand-gold-text bg-brand-gold/10' : 'border-brand-border'}`}>
                    <input type="radio" name="help-kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="accent-[rgb(var(--accent))]" />{KIND[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor="help-text" className="mt-4 block text-sm font-medium">What happened?</label>
            <textarea id="help-text" value={text} onChange={e => setText(e.target.value)} required rows={5} maxLength={4000} className="field-sm mt-1.5" placeholder="What you did, what you expected, and what happened instead." />
            <p className="mt-2 text-xs text-brand-text-muted">{from ? <>The page you came from (<span className="break-all">{from}</span>) and your browser are added, to help find the problem.</> : 'Your browser is added, to help find the problem.'}</p>
            {error && <p role="alert" className="notice-bad mt-3">{error}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" disabled={busy || !text.trim()} className="btn-primary">{busy ? 'Sending…' : 'Send report'}</button>
              <button type="button" onClick={() => { setWriting(false); setError(''); }} className="btn-quiet">Cancel</button>
            </div>
          </form>
        </Panel>
      )}
      <Panel title="Your reports">
        {loadError ? <p className="notice-bad">{loadError}</p> : !reports ? <LoadingSpinner /> : !reports.length
          ? <p className="text-brand-text-muted">No reports yet. When something goes wrong, report it here and you’ll get an answer on this page.</p>
          : <ul className="space-y-2">{reports.map(r => (
              <li key={r.id}>
                <Link to={paths.helpReport(r.id)} className="row hover:bg-brand-text/[.07]">
                  <span className="min-w-0"><span className="block truncate font-medium">{r.title}</span><span className="block text-sm text-brand-text-muted">{KIND[r.kind]} · {when(r.updatedAt)}{r.unread && <span className="font-medium text-brand-gold-text"> · New reply</span>}</span></span>
                  <StatusChip status={r.status} />
                </Link>
              </li>
            ))}</ul>}
      </Panel>
    </div></div>
  );
};

// --- One report, as a conversation: /help-desk/:id ---
export const HelpReportView: React.FC = () => {
  const { reportId = '' } = useParams();
  const navigate = useNavigate();
  const [thread, setThread] = useState<db.HelpThread | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(''); // could not be loaded (network, server): not the same as not found
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    db.getHelpReport(reportId)
      .then(t => { if (!live) return; setThread(t); setFailed(''); window.dispatchEvent(new Event(HELP_READ)); })
      .catch((e: any) => { if (!live) return; if (e?.status === 404) setMissing(true); else setFailed(e?.message || 'Check your connection.'); });
    return () => { live = false; };
  }, [reportId, attempt]);
  if (missing) return <Notice title="Report not found" text="It may have been deleted, or it belongs to someone else." />;
  if (failed && !thread) return <Notice title="Your report couldn’t be loaded" text={failed} action="Try again" onAction={() => { setFailed(''); setAttempt(a => a + 1); }} />;
  if (!thread) return <div className="page"><LoadingSpinner /></div>;
  return (
    <div className="page"><div className="mx-auto max-w-3xl">
      <PageHeader title="Your report" intro={`${KIND[thread.kind]} · sent ${when(thread.createdAt)}`} onBack={() => navigate(paths.helpDesk)}><StatusChip status={thread.status} /></PageHeader>
      <Panel>
        <Conversation thread={thread} mine />
        {thread.status === 'done' && <p className="mt-4 text-sm text-brand-text-muted">Marked done. If it’s still happening, add a message and it opens again.</p>}
        <Reply id="help-add" label="Add a message" action="Send" primary onSend={async t => setThread(await db.addToHelpReport(thread.id, t))} />
      </Panel>
    </div></div>
  );
};

// --- The admins: a panel on the Admin page ---
export const HelpDeskPanel: React.FC = () => {
  const [reports, setReports] = useState<db.HelpReport[] | null>(null);
  const [open, setOpen] = useState<db.HelpThread | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => db.getAllHelpReports().then(setReports).catch(e => setError(e?.message || 'Reports could not be loaded.')), []);
  useEffect(() => { load(); }, [load]);
  const show = async (id: string) => {
    setError('');
    try { setOpen(await db.getAnyHelpReport(id)); load(); } catch (e: any) { setError(e?.message || 'That report could not be opened.'); }
  };
  const status = async (s: db.HelpStatus) => {
    if (!open) return;
    try { setOpen(await db.setHelpStatus(open.id, s)); load(); } catch (e: any) { setError(e?.message || 'The status didn’t change.'); }
  };
  const unread = reports?.filter(r => r.unread).length || 0;

  return (
    <Panel title={`Help desk${unread ? ` · ${unread} unread` : ''}`} intro="Problems and ideas people sent. Reply, and set where each one stands.">
      {error && <p role="alert" className="notice-bad mb-3">{error}</p>}
      {open ? (
        <div>
          <button type="button" onClick={() => setOpen(null)} className="inline-flex items-center gap-1.5 text-sm text-brand-gold-text hover:underline"><ArrowLeftIcon className="h-4 w-4" />All reports</button>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-semibold">{KIND[open.kind]}, from {open.userName}</h3>
              <p className="text-sm text-brand-text-muted">Sent {when(open.createdAt)} from <span className="break-all">{open.page || 'an unknown page'}</span></p>
              {open.agent && <p className="mt-0.5 break-all text-xs text-brand-text-muted">{open.agent}</p>}
            </div>
            <span className="flex items-center gap-2">
              <label htmlFor="help-status" className="text-sm">Status</label>
              <select id="help-status" value={open.status} onChange={e => status(e.target.value as db.HelpStatus)} className="field-sm w-36">
                {(Object.keys(STATUS) as db.HelpStatus[]).map(s => <option key={s} value={s}>{STATUS[s]}</option>)}
              </select>
            </span>
          </div>
          <div className="mt-4"><Conversation thread={open} mine={false} /></div>
          <Reply id="help-reply" label="Reply" action="Send reply" onSend={async t => { setOpen(await db.replyToHelpReport(open.id, t)); load(); }} />
        </div>
      ) : !reports ? <LoadingSpinner /> : !reports.length ? <p className="text-brand-text-muted">No reports yet.</p> : (
        <ul className="max-h-[50vh] space-y-2 overflow-y-auto">{reports.map(r => (
          <li key={r.id}>
            <button type="button" onClick={() => show(r.id)} className="row w-full text-left hover:bg-brand-text/[.07]">
              <span className="min-w-0"><span className="block truncate font-medium">{r.unread && <><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-brand-gold align-middle" aria-hidden="true" /><span className="sr-only">Unread: </span></>}{r.title}</span>
                <span className="block text-sm text-brand-text-muted">{r.userName} · {KIND[r.kind]} · {when(r.updatedAt)}</span></span>
              <StatusChip status={r.status} />
            </button>
          </li>
        ))}</ul>
      )}
    </Panel>
  );
};
