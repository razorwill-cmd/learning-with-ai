import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { Link, useNavigate, useParams } from 'react-router-dom';
import * as db from '../services/db';
import { AppUser, LearningPlan } from '../types';
import { paths } from '../lib/paths';
import { PageHeader } from './Page';
import { Avatar } from './Avatar';
import { InboxCompose } from './InboxCompose';
import { StarIcon } from './icons/StarIcon';
import { PencilIcon } from './icons/PencilIcon';
import { SearchIcon } from './icons/SearchIcon';
import { BellIcon } from './icons/BellIcon';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { Toggle } from '@/src/components/ui/toggle';
import { Badge } from '@/src/components/ui/badge';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

const VIEWS: [db.InboxView, string][] = [['inbox', 'Inbox'], ['unread', 'Unread'], ['starred', 'Starred'], ['sent', 'Sent'], ['archived', 'Archived']];
const NOTICE_LABEL: Record<db.InboxNoticeType, string> = { grade: 'Grade', invitation: 'Invitation', cohort: 'Cohort' };

const when = (at: number) => {
  const d = new Date(at);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};

const Sender: React.FC<{ avatar: db.InboxThread['from']['avatar']; small?: boolean }> = ({ avatar, small }) =>
  avatar ? (
    <Avatar avatar={avatar} className={`${small ? 'h-7 w-7' : 'h-9 w-9'} flex-shrink-0 rounded-full`} />
  ) : (
    <span className={`${small ? 'h-7 w-7' : 'h-9 w-9'} grid flex-shrink-0 place-items-center rounded-full bg-brand-gold/15 text-brand-gold-text`} aria-hidden>
      <BellIcon className="h-4 w-4" />
    </span>
  );

const PAGE = 50;

export const InboxView: React.FC<{ user: AppUser; learningPlans: LearningPlan[]; onBack?: () => void }> = ({ user, learningPlans, onBack }) => {
  const { id: openId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const [view, setView] = useState<db.InboxView>('inbox');
  const [planId, setPlanId] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [threads, setThreads] = useState<db.InboxThread[] | null>(null);
  const [open, setOpen] = useState<{ thread: db.InboxThread; messages: db.InboxMessage[] } | null>(null);
  const [error, setError] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [recipients, setRecipients] = useState<db.InboxRecipients | null>(null);
  const [composing, setComposing] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [hasMore, setHasMore] = useState(false);
  const seenCourses = useRef(new Map<string, string>());
  const endRef = useRef<HTMLDivElement>(null);
  const listSeqRef = useRef(0);
  const threadSeqRef = useRef(0);
  const openIdRef = useRef(openId);
  openIdRef.current = openId;

  useEffect(() => { const t = window.setTimeout(() => setQuery(q.trim()), 250); return () => window.clearTimeout(t); }, [q]);
  useEffect(() => { db.getInboxRecipients().then(setRecipients).catch(() => setRecipients(null)); }, []);

  const loadList = useCallback(async () => {
    const seq = ++listSeqRef.current;
    try {
      // Fetch one more than is shown, in server-sized batches, to know whether there is more.
      const all: db.InboxThread[] = [];
      while (all.length < shown + 1) {
        const batch = await db.getInboxThreads({ view, planId: planId || undefined, q: query || undefined, limit: 100, offset: all.length });
        if (seq !== listSeqRef.current) return;
        all.push(...batch);
        if (batch.length < 100) break;
      }
      if (seq !== listSeqRef.current) return;
      setHasMore(all.length > shown);
      const list = all.slice(0, shown);
      for (const t of list) if (t.planId && t.planTitle) seenCourses.current.set(t.planId, t.planTitle);
      setThreads(list);
      setError('');
    } catch (e: any) {
      if (seq !== listSeqRef.current) return;
      setError(e?.message || 'Could not load your Inbox.');
      setThreads(prev => prev ?? []);
    }
  }, [view, planId, query, shown]);
  useEffect(() => { setShown(PAGE); }, [view, planId, query]);

  const loadThread = useCallback(async (id: string) => {
    const seq = ++threadSeqRef.current;
    try {
      const t = await db.getInboxThread(id);
      if (seq !== threadSeqRef.current) return;
      setOpen(t);
      if (t.thread.planId && t.thread.planTitle) seenCourses.current.set(t.thread.planId, t.thread.planTitle);
      db.inboxChanged();
    } catch (e: any) {
      if (seq !== threadSeqRef.current) return;
      setOpen(null);
      setError(e?.status === 404 ? 'That conversation isn’t here.' : e?.message || 'Could not open that conversation.');
    }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => {
    setReplyText('');
    if (openId) loadThread(openId);
    else { threadSeqRef.current++; setOpen(null); }
  }, [openId, loadThread]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [open?.messages.length]);
  useEffect(() => {
    const onChange = () => { loadList(); };
    window.addEventListener('lwa:inbox-changed', onChange);
    return () => window.removeEventListener('lwa:inbox-changed', onChange);
  }, [loadList]);
  // New messages and notices arrive through the server's push: refresh the list, and the open thread.
  useEffect(() => {
    const onPush = () => { loadList(); if (openId) loadThread(openId); };
    window.addEventListener('lwa:inbox-pushed', onPush);
    return () => window.removeEventListener('lwa:inbox-pushed', onPush);
  }, [openId, loadList, loadThread]);

  const courses = useMemo(() => {
    const m = new Map(seenCourses.current);
    for (const t of threads || []) if (t.planId && t.planTitle) m.set(t.planId, t.planTitle);
    for (const p of learningPlans) m.set(p.id, p.title);
    if (recipients?.learners) for (const c of recipients.courses) m.set(c.id, c.title);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [learningPlans, recipients, threads]);

  const flag = async (t: db.InboxThread, flags: { starred?: boolean; archived?: boolean; unread?: boolean }) => {
    try {
      await db.setInboxFlags(t.id, flags);
      if (flags.unread || flags.archived) navigate(paths.inbox);
      else if (open?.thread.id === t.id) setOpen({ ...open, thread: { ...open.thread, ...flags } as db.InboxThread });
      db.inboxChanged();
    } catch (e: any) {
      setError(e?.message || 'Could not update that conversation.');
    }
  };

  const send = async () => {
    if (!open || !replyText.trim() || sending) return;
    const targetId = open.thread.id;
    const body = replyText;
    setSending(true);
    try {
      await db.replyInbox(targetId, body);
      if (openIdRef.current === targetId) {
        setReplyText('');
        await loadThread(targetId);
      } else {
        void loadList();
      }
    } catch (e: any) {
      if (openIdRef.current === targetId) setError(e?.message || 'Could not send your reply.');
    } finally {
      setSending(false);
    }
  };

  const canCompose = Boolean(recipients?.canStart && (recipients.learners || recipients.admins?.length));

  const list = (
    <section className="card flex min-h-0 flex-col overflow-hidden" aria-label="Conversations">
      <div className="space-y-2.5 border-b border-brand-border p-3">
        <Tabs value={view} activationMode="manual"><TabsList aria-label="Inbox views" className="h-auto flex-wrap justify-start">
          {VIEWS.map(([v, label]) => (
            <TabsTrigger value={v} key={v} onClick={() => { setView(v); navigate(paths.inbox); }}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList></Tabs>
        <div className="flex flex-wrap gap-2">
          <InputGroup className="h-8 min-w-0 flex-1 basis-48">
            <InputGroupAddon><SearchIcon className="h-4 w-4" /></InputGroupAddon>
            <InputGroupInput type="search" aria-label="Search the Inbox" value={q} onChange={e => setQ(e.target.value)} placeholder="Search messages…" />
          </InputGroup>
          <Dropdown aria-label="Filter by course" className="field-sm w-auto max-w-full" value={planId} onChange={e => setPlanId(e.target.value)}>
            <option value="">All courses</option>
            {courses.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </Dropdown>
        </div>
      </div>
      <ul className="min-h-0 flex-1 divide-y divide-brand-border/70 overflow-y-auto">
        {threads === null && <li className="p-5 text-sm text-brand-text-muted">Loading…</li>}
        {threads?.length === 0 && (
          <li className="p-6 text-center text-sm text-brand-text-muted">
            {query || planId ? 'Nothing matches that search.' : view === 'inbox' ? 'No messages yet.' : `Nothing in ${VIEWS.find(v => v[0] === view)?.[1]}.`}
          </li>
        )}
        {threads?.map(t => (
          <li key={t.id} className={`relative ${openId === t.id ? 'bg-brand-gold/[.08]' : ''}`}>
            <Link to={paths.inboxThread(t.id)} className="flex gap-3 px-3.5 py-3 pr-11 transition hover:bg-brand-text/[.04]">
              <Sender avatar={(t.with ?? t.from).avatar} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  {t.unread && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-brand-gold" aria-label="Unread" />}
                  <span className={`truncate text-sm ${t.unread ? 'font-semibold text-brand-text' : 'text-brand-text'}`}>{(t.with ?? t.from).name}</span>
                  <span className="ml-auto flex-shrink-0 text-xs text-brand-text-muted">{when(t.lastMessageAt)}</span>
                </span>
                <span className={`block truncate text-sm ${t.unread ? 'font-semibold' : 'font-medium'}`}>{t.subject}</span>
                <span className="mt-0.5 block truncate text-xs text-brand-text-muted">{t.snippet}</span>
                {(t.planTitle || t.noticeType) && (
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    {t.noticeType && <Badge variant="secondary" className="bg-brand-gold/15 text-brand-gold-text">{NOTICE_LABEL[t.noticeType]}</Badge>}
                    {t.planTitle && <Badge variant="secondary" className="max-w-full truncate">{t.planTitle}</Badge>}
                  </span>
                )}
              </span>
            </Link>
            <Toggle pressed={t.starred} size="auto" onClick={() => flag(t, { starred: !t.starred })} aria-label={t.starred ? 'Unstar' : 'Star'}
              className="absolute right-2.5 top-3 rounded-md p-1.5 hover:bg-brand-text/[.06] text-brand-text-muted data-[state=on]:text-amber-500">
              <StarIcon className="h-4 w-4" />
            </Toggle>
          </li>
        ))}
        {hasMore && (
          <li className="p-3 text-center">
            <Button variant="outline" className="px-4 py-1.5 text-xs" type="button" onClick={() => setShown(n => n + PAGE)}>Load more</Button>
          </li>
        )}
      </ul>
    </section>
  );

  const reader = open ? (
    <section className="card flex min-h-0 flex-col overflow-hidden" aria-label="Conversation">
      <header className="flex flex-wrap items-start gap-3 border-b border-brand-border p-4">
        <Button asChild variant="ghost" size="icon" className="text-muted-foreground h-8 w-8 lg:hidden"><Link to={paths.inbox} aria-label="Back to the Inbox"><ArrowLeftIcon className="h-4 w-4" /></Link></Button>
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-lg font-semibold leading-snug">{open.thread.subject}</h2>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {open.thread.noticeType && <Badge variant="secondary" className="bg-brand-gold/15 text-brand-gold-text">{NOTICE_LABEL[open.thread.noticeType]} notice</Badge>}
            {open.thread.with && <Badge variant="secondary">With {open.thread.with.name}</Badge>}
            {open.thread.planTitle && <Badge variant="secondary">{open.thread.planTitle}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Toggle pressed={open.thread.starred} variant="outline" className="px-3 py-1.5 text-xs" onClick={() => flag(open.thread, { starred: !open.thread.starred })}>
            <StarIcon className={`h-3.5 w-3.5 ${open.thread.starred ? 'text-amber-500' : ''}`} />{open.thread.starred ? 'Starred' : 'Star'}
          </Toggle>
          <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={() => flag(open.thread, { archived: !open.thread.archived })}>
            {open.thread.archived ? 'Move to Inbox' : 'Archive'}
          </Button>
          <Button variant="outline" className="px-3 py-1.5 text-xs" onClick={() => flag(open.thread, { unread: true })}>Mark unread</Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {open.messages.map(m => (
          <div key={m.id} className={`flex gap-2.5 ${m.mine ? 'flex-row-reverse' : ''}`}>
            <Sender avatar={m.senderAvatar} small />
            <div className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-sm ${m.mine ? 'bg-brand-gold/15' : 'bg-brand-text/[.05]'}`}>
              <p className="text-xs text-brand-text-muted">{m.mine ? 'You' : m.senderName} · {when(m.createdAt)}</p>
              <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {open.thread.kind === 'conversation' ? (
        <form className="flex items-end gap-2 border-t border-brand-border p-3" onSubmit={e => { e.preventDefault(); send(); }}>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Reply</span>
            <Textarea className="min-h-[44px] resize-y" rows={2} maxLength={4000} value={replyText} placeholder="Write a reply…"
              onChange={e => setReplyText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
          </label>
          <Button className="px-4 py-2.5 text-sm" disabled={sending || !replyText.trim()}>{sending ? 'Sending…' : 'Send'}</Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border p-3 text-sm text-brand-text-muted">
          <span>A notice from {open.messages[open.messages.length - 1]?.senderName || 'the app'}. Notices can’t be replied to.</span>
          {open.thread.link && <Button asChild className="px-4 py-2 text-sm"><Link to={open.thread.link}>Open</Link></Button>}
        </div>
      )}
    </section>
  ) : (
    <section className="card hidden place-items-center p-8 text-center text-sm text-brand-text-muted lg:grid">
      <div>
        <p className="font-medium text-brand-text">Choose a conversation</p>
        <p className="mt-1">{canCompose ? 'Or start a new one with Compose.' : 'Your teachers can message you here.'}</p>
      </div>
    </section>
  );

  return (
    <div className="page-fixed">
      <PageHeader title="Inbox" intro="Messages from your teachers and notices from your courses." onBack={onBack}>
        {canCompose ? (
          <Button className="px-4 py-2 text-sm" onClick={() => setComposing(true)}><PencilIcon className="h-4 w-4" />Compose</Button>
        ) : (
          recipients && !user.isAdmin && <p className="text-sm text-brand-text-muted">Your teachers can message you here.</p>
        )}
      </PageHeader>
      {error && <Alert variant="destructive" className="mb-3"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div className={`min-h-0 ${openId ? 'hidden lg:flex' : 'flex'} flex-col`}>{list}</div>
        <div className={`min-h-0 ${openId ? 'flex' : 'hidden lg:flex'} flex-col`}>{reader}</div>
      </div>
      {composing && recipients && (
        <InboxCompose
          recipients={recipients}
          courses={courses}
          onClose={() => setComposing(false)}
          onSent={ids => { setComposing(false); setView('sent'); db.inboxChanged(); if (ids.length === 1) navigate(paths.inboxThread(ids[0])); else navigate(paths.inbox); }}
        />
      )}
    </div>
  );
};
