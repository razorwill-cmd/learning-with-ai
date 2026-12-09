import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { PageHeader, Panel } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { Notice } from '../views/Notice';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';
import { Field, FieldContent, FieldDescription, FieldLabel, FieldLegend, FieldSet, FieldTitle } from '@/src/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/src/components/ui/radio-group';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert, LifeBuoy, Search } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Item } from '@/src/components/ui/item';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { Badge } from '@/src/components/ui/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

// The help desk: someone reports a problem, and it becomes a conversation with the admins, with a status.
export const MANUAL_URL = 'https://github.com/razorwill-cmd/learning-with-ai/blob/main/docs/MANUAL.md';
export const KIND: Record<db.HelpKind, string> = {
  broken: 'Something’s broken',
  confusing: 'Something’s confusing',
  idea: 'An idea',
};
const KIND_META: Record<db.HelpKind, { short: string; desc: string }> = {
  broken: { short: 'Bug', desc: 'Errors, crashes, or broken layouts' },
  confusing: { short: 'Question', desc: 'Unclear wording or workflow' },
  idea: { short: 'Idea', desc: 'Feature requests & improvements' },
};
const STATUS: Record<db.HelpStatus, string> = { new: 'New', 'in-progress': 'In progress', done: 'Done' };
const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Tells the sidebar to fetch its badge again, once a reply has been read.
export const HELP_READ = 'help-read';

const StatusChip: React.FC<{ status: db.HelpStatus }> = ({ status }) => (
  <Badge variant="outline"
    className={`flex-shrink-0 gap-1.5 text-[11px] font-medium ${ status === 'done' ? 'border-brand-good/35 bg-brand-good/10 text-brand-good' : status === 'new' ? 'border-brand-gold/40 bg-brand-gold/15 text-brand-gold-text' : 'border-brand-border bg-brand-well text-brand-text-muted' }`}
  >
    <span
      className={`h-1.5 w-1.5 rounded-full ${
        status === 'done' ? 'bg-brand-good' : status === 'new' ? 'bg-brand-gold' : 'bg-brand-text-muted'
      }`}
      aria-hidden="true"
    />
    {STATUS[status]}
  </Badge>
);

const Conversation: React.FC<{ thread: db.HelpThread; mine: boolean }> = ({ thread, mine }) => (
  <ol className="space-y-3" aria-label="Messages">
    {thread.messages.map(m => (
      <li
        key={m.id}
        className={`rounded-xl border px-4 py-3.5 ${
          m.fromAdmin
            ? 'border-brand-gold/35 bg-brand-gold/10'
            : 'border-brand-border/70 bg-brand-well'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-text-muted">
          <span className="font-semibold text-brand-text">
            {m.fromAdmin ? `${m.authorName || 'The team'} · Learning with AI` : mine ? 'You' : m.authorName || thread.userName || 'Member'}
          </span>
          <span>{when(m.createdAt)}</span>
        </div>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{m.body}</p>
      </li>
    ))}
  </ol>
);

const Reply: React.FC<{
  id: string;
  label: string;
  action: string;
  primary?: boolean;
  onSend: (text: string) => Promise<void>;
}> = ({ id, label, action, primary, onSend }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSend(text);
      setText('');
    } catch (err: any) {
      setError(err?.message || 'That didn’t send. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={send} className="mt-5 border-t border-brand-border/70 pt-4">
      <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
        {label}
      </label>
      <Textarea className="mt-2"
        id={id}
        value={text}
        onChange={e => setText(e.target.value)}
        rows={3}
        maxLength={4000}
        placeholder="Write your reply…"
      />
      {error && (
        <Alert variant="destructive" className="mt-2" role="alert"><CircleAlert /><AlertDescription>
          {error}
        </AlertDescription></Alert>
      )}
      <div className="mt-2.5 flex justify-end">
        <Button variant={primary ? 'default' : 'outline'} className="px-4 text-xs" type="submit" disabled={busy || !text.trim()}>
          {busy ? 'Sending…' : action}
        </Button>
      </div>
    </form>
  );
};

// --- The person who reports: /help-desk ---
export const HelpDeskView: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const navigate = useNavigate();
  const from: string = (useLocation().state as { from?: string } | null)?.from || '';
  const [reports, setReports] = useState<db.HelpReport[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'done'>('all');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<db.HelpKind>('broken');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const composerRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    db.getHelpReports()
      .then(setReports)
      .catch(e => setLoadError(e?.message || 'Your reports could not be loaded.'));
  }, []);

  const stats = useMemo(() => {
    const list = reports || [];
    const open = list.filter(r => r.status !== 'done').length;
    const done = list.filter(r => r.status === 'done').length;
    const unread = list.filter(r => r.unread).length;
    return { total: list.length, open, done, unread };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const list = reports || [];
    const q = search.trim().toLowerCase();
    return list.filter(r => {
      if (statusFilter === 'open' && r.status === 'done') return false;
      if (statusFilter === 'done' && r.status !== 'done') return false;
      if (q && !r.title.toLowerCase().includes(q) && !KIND[r.kind].toLowerCase().includes(q)) return false;
      return true;
    });
  }, [reports, statusFilter, search]);

  const startReport = (k: db.HelpKind) => {
    setKind(k);
    composerRef.current?.focus();
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { id } = await db.sendHelpReport({
        kind,
        text,
        page: from,
        agent: `${navigator.userAgent} · ${window.innerWidth}×${window.innerHeight}`,
      });
      navigate(paths.helpReport(id));
    } catch (err: any) {
      setError(err?.message || 'The report didn’t send. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="page space-y-5">
      <PageHeader
        title="Help desk"
        intro="Report a bug, ask about something confusing, or suggest an improvement — admins reply right here."
        onBack={onBack}
      >
        <Button asChild variant="outline" className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"><a
          href={MANUAL_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          📖 Complete Manual ↗
        </a></Button>
      </PageHeader>

      {/* Manual quick-access banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-gold/30 bg-brand-gold/5 px-4 py-3 text-xs">
        <div className="min-w-0">
          <p className="font-semibold text-brand-text">Looking for a step-by-step walkthrough?</p>
          <p className="mt-0.5 text-brand-text-muted">
            Read the complete User &amp; Admin Manual covering every feature, workflow, SCORM/xAPI guide, and keyboard shortcut.
          </p>
        </div>
        <Button asChild className="flex-shrink-0 px-3.5 py-1.5 text-xs"><a
          href={MANUAL_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open User &amp; Admin Manual ↗
        </a></Button>
      </div>

      {/* 4-Stat KPI Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Reports', value: stats.total, sub: 'All time' },
          { label: 'Open / Active', value: stats.open, sub: 'Awaiting resolution' },
          { label: 'New Replies', value: stats.unread, sub: stats.unread ? 'Unread updates' : 'All caught up', highlight: stats.unread > 0 },
          { label: 'Resolved', value: stats.done, sub: 'Marked done' },
        ].map(k => (
          <div key={k.label} className="card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">{k.label}</dt>
            <dd className={`mt-1 text-2xl font-semibold tabular-nums ${k.highlight ? 'text-brand-gold-text' : ''}`}>{k.value}</dd>
            <p className="mt-0.5 text-[11px] text-brand-text-muted">{k.sub}</p>
          </div>
        ))}
      </dl>

      {/* Main 2-Column Workspace */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: Reports Inbox */}
        <Panel title="Your reports" intro="Track open conversations and replies from the team.">
          {reports && reports.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
              <ToggleGroup type="single" value={String(statusFilter)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
                {([
                  ['all', `All (${stats.total})`],
                  ['open', `Open (${stats.open})`],
                  ['done', `Done (${stats.done})`],
                ] as const).map(([id, label]) => (
                  <ToggleGroupItem value={String(id)}
                   
                    key={id}
                   
                    onClick={() => setStatusFilter(id)}
                    className="rounded-full px-3 py-1 font-medium"
                  >
                    {label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <InputGroup className="h-8 w-44"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search" className="text-xs"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search reports…"
              /></InputGroup>
            </div>
          )}

          {loadError ? (
            <Alert variant="destructive"><CircleAlert /><AlertDescription>{loadError}</AlertDescription></Alert>
          ) : !reports ? (
            <LoadingSpinner />
          ) : !reports.length ? (
            <Empty className="rounded-xl border border-dashed border-brand-border bg-brand-well/60">
              <EmptyHeader>
                <EmptyMedia variant="icon"><LifeBuoy /></EmptyMedia>
                <EmptyTitle>No reports yet</EmptyTitle>
                <EmptyDescription>Spot a bug, run into something confusing, or have a feature idea? Pick a category below or use the form on the right — we reply directly in this inbox.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent><div className="flex flex-wrap justify-center gap-2">
                {(Object.keys(KIND) as db.HelpKind[]).map(k => (
                  <Button variant="outline" className="px-3 py-1.5 text-xs"
                    key={k}
                    type="button"
                    onClick={() => startReport(k)}
                  >
                    {KIND[k]}
                  </Button>
                ))}
              </div></EmptyContent>
            </Empty>
          ) : filteredReports.length === 0 ? (
            <p className="py-6 text-center text-sm text-brand-text-muted">No reports match this filter.</p>
          ) : (
            <ul className="space-y-2">
              {filteredReports.map(r => (
                <li key={r.id}>
                  <Item asChild variant="outline" className="justify-between group border-brand-border/70 hover:border-brand-gold/50"><Link
                    to={paths.helpReport(r.id)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        {r.unread && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-brand-gold" aria-hidden="true" />}
                        <span className="truncate text-sm font-semibold group-hover:text-brand-gold-text">{r.title}</span>
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-brand-text-muted">
                        <span className="rounded bg-brand-surface-light px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
                          {KIND_META[r.kind].short}
                        </span>
                        <span>Updated {when(r.updatedAt)}</span>
                        {r.unread && <span className="font-semibold text-brand-gold-text">· New reply</span>}
                      </span>
                    </span>
                    <StatusChip status={r.status} />
                  </Link></Item>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Right: Always-ready Quick Report Composer */}
        <Panel
          title="Submit a report"
          intro="Send a message directly to the admins."
          className="lg:sticky lg:top-4"
        >
          <form onSubmit={send} className="space-y-4">
            <FieldSet className="gap-2">
              <FieldLegend variant="label" className="mb-0 text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Category</FieldLegend>
              <RadioGroup name="help-kind" value={kind} onValueChange={v => setKind(v as db.HelpKind)} className="gap-1.5">
                {(Object.keys(KIND) as db.HelpKind[]).map(k => (
                  <FieldLabel key={k} htmlFor={`help-kind-${k}`}>
                    <Field orientation="horizontal" className="!p-2.5">
                      <RadioGroupItem value={k} id={`help-kind-${k}`} />
                      <FieldContent>
                        <FieldTitle className="text-xs font-semibold">{KIND[k]}</FieldTitle>
                        <FieldDescription className="text-[11px]">{KIND_META[k].desc}</FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                ))}
              </RadioGroup>
            </FieldSet>

            <div>
              <label htmlFor="help-text" className="block text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                Details
              </label>
              <Textarea className="mt-1.5"
                ref={composerRef}
                id="help-text"
                value={text}
                onChange={e => setText(e.target.value)}
                required
                rows={5}
                maxLength={4000}
                placeholder="What you did, what you expected, and what happened instead."
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-brand-text-muted">
                {from ? (
                  <>
                    Context attached: <span className="font-mono break-all text-brand-text">{from}</span> + browser info.
                  </>
                ) : (
                  'Your browser and viewport size are attached automatically to help diagnose issues.'
                )}
              </p>
            </div>

            {error && (
              <Alert variant="destructive" role="alert"><CircleAlert /><AlertDescription>
                {error}
              </AlertDescription></Alert>
            )}

            <Button className="w-full text-xs" type="submit" disabled={busy || !text.trim()}>
              {busy ? 'Sending…' : 'Send report'}
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
};

// --- One report, as a conversation: /help-desk/:id ---
export const HelpReportView: React.FC = () => {
  const { reportId = '' } = useParams();
  const navigate = useNavigate();
  const [thread, setThread] = useState<db.HelpThread | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    db.getHelpReport(reportId)
      .then(t => {
        if (!live) return;
        setThread(t);
        setFailed('');
        window.dispatchEvent(new Event(HELP_READ));
      })
      .catch((e: any) => {
        if (!live) return;
        if (e?.status === 404) setMissing(true);
        else setFailed(e?.message || 'Check your connection.');
      });
    return () => {
      live = false;
    };
  }, [reportId, attempt]);

  if (missing) return <Notice title="Report not found" text="It may have been deleted, or it belongs to someone else." />;
  if (failed && !thread)
    return (
      <Notice
        title="Your report couldn’t be loaded"
        text={failed}
        action="Try again"
        onAction={() => {
          setFailed('');
          setAttempt(a => a + 1);
        }}
      />
    );
  if (!thread)
    return (
      <div className="page">
        <LoadingSpinner />
      </div>
    );

  return (
    <div className="page">
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader
          title="Your report"
          intro={`${KIND[thread.kind]} · sent ${when(thread.createdAt)}`}
          onBack={() => navigate(paths.helpDesk)}
        >
          <StatusChip status={thread.status} />
        </PageHeader>
        <Panel>
          <Conversation thread={thread} mine />
          {thread.status === 'done' && (
            <p className="mt-4 rounded-lg border border-brand-good/30 bg-brand-good/10 px-3.5 py-2.5 text-xs text-brand-good">
              Marked done. If it’s still happening, add a message below and it will reopen automatically.
            </p>
          )}
          <Reply
            id="help-add"
            label="Add a follow-up"
            action="Send message"
            primary
            onSend={async t => setThread(await db.addToHelpReport(thread.id, t))}
          />
        </Panel>
      </div>
    </div>
  );
};

// --- The admins: a panel on the Admin page ---
export const HelpDeskPanel: React.FC = () => {
  const [reports, setReports] = useState<db.HelpReport[] | null>(null);
  const [open, setOpen] = useState<db.HelpThread | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      db
        .getAllHelpReports()
        .then(setReports)
        .catch(e => setError(e?.message || 'Reports could not be loaded.')),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const show = async (id: string) => {
    setError('');
    try {
      setOpen(await db.getAnyHelpReport(id));
      load();
    } catch (e: any) {
      setError(e?.message || 'That report could not be opened.');
    }
  };
  const status = async (s: db.HelpStatus) => {
    if (!open) return;
    try {
      setOpen(await db.setHelpStatus(open.id, s));
      load();
    } catch (e: any) {
      setError(e?.message || 'The status didn’t change.');
    }
  };
  const unread = reports?.filter(r => r.unread).length || 0;

  return (
    <Panel
      title={`Help desk${unread ? ` · ${unread} unread` : ''}`}
      intro="Problems and ideas people sent. Reply, and set where each one stands."
    >
      {error && (
        <Alert variant="destructive" className="mb-3" role="alert"><CircleAlert /><AlertDescription>
          {error}
        </AlertDescription></Alert>
      )}
      {open ? (
        <div>
          <button
            type="button"
            onClick={() => setOpen(null)}
            className="inline-flex items-center gap-1.5 text-sm text-brand-gold-text hover:underline"
          >
            <ArrowLeftIcon className="h-4 w-4" />
            All reports
          </button>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-semibold">
                {KIND[open.kind]}, from {open.userName}
              </h3>
              <p className="text-sm text-brand-text-muted">
                Sent {when(open.createdAt)} from <span className="break-all">{open.page || 'an unknown page'}</span>
              </p>
              {open.agent && <p className="mt-0.5 break-all text-xs text-brand-text-muted">{open.agent}</p>}
            </div>
            <span className="flex items-center gap-2">
              <label htmlFor="help-status" className="text-sm">
                Status
              </label>
              <Dropdown
                id="help-status"
                value={open.status}
                onChange={e => status(e.target.value as db.HelpStatus)}
                className="field-sm w-36"
              >
                {(Object.keys(STATUS) as db.HelpStatus[]).map(s => (
                  <option key={s} value={s}>
                    {STATUS[s]}
                  </option>
                ))}
              </Dropdown>
            </span>
          </div>
          <div className="mt-4">
            <Conversation thread={open} mine={false} />
          </div>
          <Reply
            id="help-reply"
            label="Reply"
            action="Send reply"
            onSend={async t => {
              setOpen(await db.replyToHelpReport(open.id, t));
              load();
            }}
          />
        </div>
      ) : !reports ? (
        <LoadingSpinner />
      ) : !reports.length ? (
        <p className="text-brand-text-muted">No reports yet.</p>
      ) : (
        <ul className="max-h-[50vh] space-y-2 overflow-y-auto">
          {reports.map(r => (
            <li key={r.id}>
              <Item asChild variant="outline" className="justify-between w-full text-left hover:bg-brand-text/[.07]"><button type="button" onClick={() => show(r.id)}>
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {r.unread && (
                      <>
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-brand-gold align-middle" aria-hidden="true" />
                        <span className="sr-only">Unread: </span>
                      </>
                    )}
                    {r.title}
                  </span>
                  <span className="block text-sm text-brand-text-muted">
                    {r.userName} · {KIND[r.kind]} · {when(r.updatedAt)}
                  </span>
                </span>
                <StatusChip status={r.status} />
              </button></Item>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};
