import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, BookOpen, Lightbulb, Link2, MessageSquare, Plus, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import type { AppUser, ForumComment, ForumPost, RequestKind, RequestStatus } from '../types';
import type { Forum } from '../hooks/useForum';
import { paths } from '../lib/paths';
import { renderMarkdown } from '../lib/markdown';
import { findRequests, groupRequests, requestKinds, requestStatuses, score, similarRequests } from '../lib/featureRequests';
import { Avatar } from './Avatar';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { VoteControls } from './ForumPostView';
import { relativeTime } from './ForumView';
import { notify } from './Toast';
import { VoiceInputButton } from './VoiceInputButton';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';

const prompts: Record<RequestKind, [string, string]> = {
  module: ['A hands-on module on SQL joins', 'What should learners be able to do? Include the skill level and a practice exercise.'],
  feature: ['Export a study plan to my calendar', 'What are you trying to do? Describe how the new feature would help.'],
  improvement: ['Larger captions in Podcast Studio', 'Which screen is hard to use? What would you change?'],
};

function Markdown({ text }: { text: string }) {
  return <div className="prose max-w-none overflow-x-auto text-sm leading-relaxed [overflow-wrap:anywhere]"
    dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}

function Author({ item }: { item: ForumComment }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs text-brand-text-muted">
      <Avatar avatar={item.userAvatar} className="size-6 shrink-0" />
      <span className="truncate font-medium">{item.userName}</span>
      <time className="shrink-0" title={new Date(item.createdAt).toLocaleString()}>{relativeTime(item.createdAt)}</time>
    </div>
  );
}

type BoardProps = { forum: Forum; user: AppUser; post: ForumPost };

function Composer({ kind, requests, forum, onClose, onPosted, onShow }: {
  kind: RequestKind; requests: ForumComment[]; forum: Forum; onClose: () => void;
  onPosted: () => void; onShow: (id: string) => void;
}) {
  const [type, setType] = useState(kind);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const similar = similarRequests(requests, title);
  const valid = !!title.trim() && !!details.trim() && details.length <= 10000;
  const submit = async () => {
    if (busy || !valid) return;
    setBusy(true);
    const saved = await forum.submitRequest(details.trim(), { title: title.trim(), kind: type });
    setBusy(false);
    if (saved) onPosted();
  };
  return (
    <Modal label="New request" onClose={onClose} outside={false} escape={!busy} className="max-w-xl p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-semibold">New request</h2>
        <Button type="button" variant="ghost" size="icon-sm" disabled={busy} aria-label="Close request form" onClick={onClose}><X /></Button>
      </div>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="request-type">Request type</label>
          <Dropdown id="request-type" className="w-full" value={type} disabled={busy} onChange={e => setType(e.target.value as RequestKind)}>
            {Object.entries(requestKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Dropdown>
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="request-title">Title</label>
          <Input id="request-title" placeholder={prompts[type][0]} value={title} onChange={e => setTitle(e.target.value)} maxLength={120} required disabled={busy} />
        </div>
        {similar.length > 0 && (
          <div className="rounded-lg bg-primary/5 p-3 text-sm">
            <p className="font-medium">Similar requests</p>
            <p className="text-xs text-brand-text-muted">Open one to vote or join the discussion. This closes your draft.</p>
            {similar.map(item => (
              <button type="button" key={item.id} disabled={busy} onClick={() => onShow(item.id)}
                className="mt-2 block w-full truncate text-left font-medium text-brand-gold-text hover:underline">
                {item.requestInfo?.title || item.content}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm font-medium" htmlFor="request-details">Details</label>
            <div className="flex items-center gap-1">
              <VoiceInputButton label="Dictate details" disabled={busy} onTranscript={voice => setDetails(old => (old + ' ' + voice).trim())} />
              <Button size="sm" type="button" variant="ghost" disabled={!details.trim()} onClick={() => setPreview(!preview)}>{preview ? 'Write' : 'Preview'}</Button>
            </div>
          </div>
          {preview ? <div className="card min-h-28 p-3"><Markdown text={details} /></div> :
            <Textarea id="request-details" value={details} onChange={e => setDetails(e.target.value)} maxLength={10000} rows={5}
              placeholder={prompts[type][1]} required disabled={busy} />}
          <p className="text-xs text-brand-text-muted">Requests are public. Leave out personal details and use the Help desk for private support.</p>
          {details.length > 10000 && <p role="alert" className="text-sm text-brand-bad">Shorten your request to 10,000 characters.</p>}
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !valid}>{busy ? 'Posting…' : 'Post request'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function Decision({ item, forum, close }: { item: ForumComment; forum: Forum; close: () => void }) {
  const [status, setStatus] = useState<RequestStatus>(item.requestInfo?.status || 'open');
  const [response, setResponse] = useState(item.requestInfo?.response || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await forum.updateRequest(item.id, status, response.trim());
    setBusy(false);
    if (ok) { close(); notify('Request updated.'); }
  };
  return (
    <div className="mt-4 space-y-2 rounded-lg bg-brand-well p-3">
      <Dropdown aria-label="Request status" className="w-full" value={status} onChange={e => setStatus(e.target.value as RequestStatus)} disabled={busy}>
        {Object.entries(requestStatuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </Dropdown>
      <Textarea aria-label="Public admin update" placeholder="Public update for learners (optional)" value={response}
        onChange={e => setResponse(e.target.value)} maxLength={2000} disabled={busy} />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => void save()}>Save update</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={close}>Cancel</Button>
      </div>
    </div>
  );
}

function RequestCard({ item, replies, user, forum, linked }: Pick<BoardProps, 'forum' | 'user'> & {
  item: ForumComment; replies: ForumComment[]; linked: boolean;
}) {
  const [discuss, setDiscuss] = useState(false);
  const { key } = useLocation();
  const [editing, setEditing] = useState(false);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');
  const card = useRef<HTMLElement>(null);
  const data = item.requestInfo;
  const status = data?.status || 'open';
  useEffect(() => {
    if (linked) {
      if (replies.length) setDiscuss(true);
      card.current?.focus({ preventScroll: true });
      card.current?.scrollIntoView({ block: 'center' });
    }
  }, [linked, key, replies.length]);
  const copy = async () => {
    const url = new URL(paths.post(item.postId), window.location.origin);
    url.hash = item.id;
    try { await navigator.clipboard.writeText(url.href); notify('Request link copied.'); }
    catch { setLink(url.href); }
  };
  const send = async () => {
    if (!reply.trim() || busy) return;
    setBusy(true);
    const ok = await forum.submitRequest(reply.trim(), { parentId: item.id });
    setBusy(false);
    if (ok) setReply('');
  };
  const votes = (comment: ForumComment) => <VoteControls score={score(comment)} userVote={comment.userVotes[user.id]}
    onVote={vote => void forum.voteComment(comment.id, vote)} />;
  return (
    <article ref={card} tabIndex={-1} className={`card p-4 sm:p-5 ${linked ? 'border-primary' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Author item={item} />
        <div className="flex flex-wrap gap-1.5">
          {data?.kind && <Badge variant="outline">{requestKinds[data.kind]}</Badge>}
          <Badge variant="secondary" className={status === 'released' ? 'bg-brand-good/10 text-brand-good' :
            status === 'planned' || status === 'in-progress' ? 'bg-primary/10 text-brand-gold-text' : ''}>{requestStatuses[status]}</Badge>
        </div>
      </div>
      <div className="mt-3">
        {data?.title && <h2 className="mb-1 font-semibold leading-snug [overflow-wrap:anywhere]">{data.title}</h2>}
        <Markdown text={item.content} />
      </div>
      {data?.updatedAt && (
        <div className="mt-3 rounded-lg border-l-2 border-primary bg-primary/5 p-3 text-sm">
          <div className="text-xs font-semibold text-brand-gold-text">Admin update · {relativeTime(data.updatedAt)}</div>
          {data.response && <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{data.response}</p>}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-brand-border pt-3">
        {votes(item)}
        <Button variant="ghost" size="sm" aria-expanded={discuss} onClick={() => setDiscuss(!discuss)}>
          <MessageSquare />{replies.length ? `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : 'Reply'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void copy()}><Link2 />Copy link</Button>
        {user.isAdmin && <Button variant="outline" size="sm" className="ml-auto" aria-expanded={editing} onClick={() => setEditing(!editing)}>Update status</Button>}
      </div>
      {link && <Input aria-label="Request link" className="mt-2" readOnly value={link} autoFocus onFocus={e => e.target.select()} />}
      {user.isAdmin && editing && <Decision item={item} forum={forum} close={() => setEditing(false)} />}
      {discuss && (
        <div className="mt-3 space-y-4 border-l-2 border-brand-border pl-3">
          {replies.map(r => <div key={r.id} className="space-y-2">
            <Author item={r} /><Markdown text={r.content} />{votes(r)}
          </div>)}
          <Textarea value={reply} aria-label="Reply to request" onChange={e => setReply(e.target.value)}
            placeholder="Add an example or explain how this would help you…" maxLength={10000} disabled={busy} />
          <Button size="sm" disabled={busy || !reply.trim()} onClick={() => void send()}>Post reply</Button>
        </div>
      )}
    </article>
  );
}

export function RequestBoard({ user, forum, post }: BoardProps) {
  const { hash, key } = useLocation();
  const [composer, setComposer] = useState<RequestKind | null>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('top');
  const [mine, setMine] = useState(false);
  const [chosen, setChosen] = useState('');
  const { requests, replies } = groupRequests(forum.comments);
  const visible = findRequests(requests, { query, kind, status, sort, author: mine ? user.id : '' });
  const filtered = !!(query || kind || status || mine);
  const clear = () => {
    setQuery(''); setKind(''); setStatus(''); setMine(false);
  };
  useEffect(() => {
    if (hash) { setQuery(''); setKind(''); setStatus(''); setMine(false); setChosen(''); }
  }, [key, hash]);
  const selected = chosen || hash.slice(1);
  const ready = forum.commentState === 'ready';
  const creating = () => setComposer('module');
  const types = [
    { kind: 'module', icon: BookOpen, note: 'Ask for a topic, lesson or hands-on lab.' },
    { kind: 'feature', icon: Lightbulb, note: 'Suggest a new way to learn or teach.' },
    { kind: 'improvement', icon: SlidersHorizontal, note: 'Make an existing tool easier to use.' },
  ] as const;
  return (
    <div className="page">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="card bg-gradient-to-br from-primary/10 to-transparent p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button asChild variant="ghost" size="sm" className="-ml-3"><Link to={paths.forum}><ArrowLeft />Forum</Link></Button>
            <div className="flex items-center gap-2">
              <Avatar avatar={post.userAvatar} className="size-6" />
              <span className="text-xs font-medium text-brand-text-muted">Official Thread</span>
              <VoteControls score={post.upvotes - post.downvotes} userVote={post.userVotes[user.id]} onVote={vote => void forum.votePost(post.id, vote)} />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1 basis-96">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{post.title}</h1>
              <p className="mt-2 text-sm text-brand-text-muted">{post.content}</p>
            </div>
            <Button type="button" onClick={creating}><Plus />New request</Button>
          </div>
        </header>

        <section aria-label="Request board" className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_10rem_10rem_9rem]">
            <Input type="search" aria-label="Search requests" placeholder="Search requests and updates" className="col-span-2 sm:col-span-3 lg:col-span-1" value={query} onChange={e => setQuery(e.target.value)} />
            <Dropdown aria-label="Filter by type" className="w-full" value={kind} onChange={e => setKind(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(requestKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Dropdown>
            <Dropdown aria-label="Filter by status" className="w-full" value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(requestStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Dropdown>
            <Dropdown aria-label="Sort requests" className="w-full" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="top">Top voted</option>
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
            </Dropdown>
            <Button size="sm" className="h-9 sm:hidden" variant={mine ? 'default' : 'outline'} aria-pressed={mine} onClick={() => setMine(!mine)}>My requests</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span role="status" className="text-brand-text-muted">
                {forum.commentState === 'loading' ? 'Loading requests…' :
                  `${filtered ? visible.length + ' of ' : ''}${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`}
              </span>
              {filtered && <Button variant="link" size="sm" onClick={clear}>Clear filters</Button>}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" className="hidden sm:inline-flex" variant={mine ? 'default' : 'outline'} aria-pressed={mine} onClick={() => setMine(!mine)}>My requests</Button>
              <Button variant="ghost" size="icon-sm" aria-label="Refresh requests" onClick={() => void forum.refreshRequests()}><RefreshCw /></Button>
            </div>
          </div>
          {forum.commentState === 'error' && <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-4">
            Couldn’t load the latest requests.<Button variant="outline" size="sm" onClick={() => void forum.refreshRequests()}>Try again</Button>
          </div>}
          {ready && !requests.length && !filtered && (
            <div className="grid gap-3 sm:grid-cols-3">
              {types.map(({ kind: value, icon: Icon, note }) => (
                <button key={value} type="button" onClick={() => setComposer(value)} className="card flex flex-col gap-2 p-5 text-left transition-colors hover:border-primary">
                  <span className="mb-1 rounded-xl bg-primary/10 p-2.5 text-brand-gold-text"><Icon className="size-5" /></span>
                  <span className="font-semibold">{requestKinds[value]}</span>
                  <span className="text-sm text-brand-text-muted">{note}</span>
                </button>
              ))}
            </div>
          )}
          {ready && !visible.length && filtered && <p className="card p-6 text-center text-sm text-brand-text-muted">No requests match your filters.</p>}
          {visible.map(item => <RequestCard key={item.id} item={item} replies={replies.get(item.id) || []} user={user} forum={forum} linked={selected === item.id} />)}
        </section>

        <div className="flex flex-wrap items-center gap-1 text-sm text-brand-text-muted">
          Need help with your account or a bug?
          <Button asChild variant="link" className="px-1"><Link to={paths.helpDesk}>Open Help desk</Link></Button>
        </div>
      </div>
      {composer && <Composer kind={composer} requests={requests} forum={forum} onClose={() => setComposer(null)}
        onShow={id => { clear(); setChosen(id); setComposer(null); }}
        onPosted={() => {
          setComposer(null); clear(); setSort('newest'); setChosen(''); notify('Request posted.');
        }} />}
    </div>
  );
}
