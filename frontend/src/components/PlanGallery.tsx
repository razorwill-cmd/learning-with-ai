import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, BookOpen, Copy, Eye, Library, Lightbulb, Link2, Link2Off, RefreshCw, Share2, Sparkles, Star } from 'lucide-react';
import type { AppUser, ForumComment, ForumPost, LearningPlan } from '../types';
import type { Forum } from '../hooks/useForum';
import type { Learning } from '../hooks/useLearning';
import { paths } from '../lib/paths';
import { availability, describePlan, findShares } from '../lib/planGallery';
import { renderMarkdown } from '../lib/markdown';
import { attempt } from '../lib/attempt';
import { summarizeLearningPlan } from '../services/aiService';
import { Avatar } from './Avatar';
import { Dropdown } from './Dropdown';
import { VoteControls } from './ForumPostView';
import { relativeTime } from './ForumView';
import { SharedCourseAction } from './SharedCourseAction';
import { notify } from './Toast';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';

type Props = { user: AppUser; post: ForumPost; forum: Forum; learning: Learning };

function ShareForm({ plan, user, forum, onShared, onBusy }: Pick<Props, 'user' | 'forum'> & {
  plan: LearningPlan; onShared: () => void; onBusy: (busy: boolean) => void;
}) {
  const owner = plan.ownerId === user.id;
  const [copy, setCopy] = useState(owner);
  const [summary, setSummary] = useState(() => owner ? describePlan(plan) : '');
  const [note, setNote] = useState('');
  const [action, setAction] = useState('');
  const busy = !!action;
  const draft = async () => {
    setAction('draft'); onBusy(true);
    await attempt('Writing a summary', async () => {
      setSummary(await summarizeLearningPlan(plan, user.model));
    });
    setAction(''); onBusy(false);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setAction('post'); onBusy(true);
    const ok = await forum.addComment(note.trim(), {
      planId: plan.id, copy, description: copy ? summary.trim() : '',
    });
    setAction(''); onBusy(false);
    if (ok) {
      notify(copy ? 'Course shared with the community.' : 'Topic shared with the community.');
      onShared();
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      {owner && <div>
        <label className="mb-1.5 block font-medium" htmlFor="share-mode">What to share</label>
        <Dropdown id="share-mode" className="w-full" value={copy ? 'copy' : 'topic'} disabled={busy}
          onChange={e => setCopy(e.target.value === 'copy')}>
          <option value="copy">Course and lessons</option>
          <option value="topic">Topic only</option>
        </Dropdown>
      </div>}
      <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs leading-relaxed">
        <p className="font-semibold text-brand-gold-text">{copy ? 'Public course link' : 'Topic only'}</p>
        <p>{copy
          ? 'Sharing turns on a public Share link. Anyone with the link can preview the lessons and signed-in learners can copy them. Turn it off in the course’s Share link menu to stop new copies.'
          : 'Only the title, topic and your recommendation will appear with your name. This leaves any existing Share link unchanged.'}</p>
        <p className="text-brand-text-muted [overflow-wrap:anywhere]">Topic · {(plan.topic || plan.title).slice(0, 300)}</p>
      </div>
      {copy && <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
          <label className="font-medium" htmlFor="share-summary">Course summary</label>
          <Button type="button" size="sm" variant="ghost" onClick={() => void draft()} disabled={busy}>
            <Sparkles />{action === 'draft' ? 'Drafting…' : 'Draft with AI'}
          </Button>
        </div>
        <Textarea id="share-summary" rows={3} value={summary} maxLength={2000} disabled={busy} onChange={e => setSummary(e.target.value)} />
      </div>}
      <div>
        <label htmlFor="new-comment" className="mb-1.5 block font-medium">Why recommend it? <span className="font-normal text-brand-text-muted">(optional)</span></label>
        <Textarea id="new-comment" rows={3} placeholder="Who would enjoy it? What helped you learn?" maxLength={10000}
          value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>
        <Share2 />{action === 'post' ? 'Sharing…' : copy ? 'Share course with community' : 'Share topic with community'}
      </Button>
    </form>
  );
}

function Publisher({ user, forum, learning, onShared }: Omit<Props, 'post'> & { onShared: () => void }) {
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const plan = learning.plans.find(p => p.id === id);
  return (
    <aside className="card min-w-0 space-y-4 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Share2 className="size-4 text-brand-gold-text" />Share a plan</h2>
      {learning.loadError ? <div role="alert">Your courses couldn’t load. <Button variant="link" onClick={() => void learning.refreshPlans()}>Try again</Button></div>
        : !learning.isLoaded ? <p role="status">Loading your courses…</p>
        : !learning.plans.length ? <div className="space-y-3">
          <p className="text-sm text-brand-text-muted">Create your first course or copy one from the gallery. Then share what worked for you.</p>
          <Button asChild variant="outline"><Link to={paths.start()}><BookOpen />Create a course</Link></Button>
        </div> : <>
          <div>
            <label htmlFor="plan-select" className="mb-1.5 block text-sm font-medium">Select a course to share</label>
            <Dropdown id="plan-select" value={plan?.id || ''} disabled={busy} onChange={e => setId(e.target.value)} className="w-full min-w-0">
              <option value="">Choose a course…</option>
              {learning.plans.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
            </Dropdown>
          </div>
          {plan ? <ShareForm key={plan.id} plan={plan} user={user} forum={forum} onBusy={setBusy}
            onShared={() => { setId(''); onShared(); }} />
            : <p className="text-sm text-brand-text-muted">Choose a course to review what others will see. You can share just the topic, too.</p>}
        </>}
    </aside>
  );
}

const kinds = {
  copy: { label: 'Ready to copy', icon: Copy },
  topic: { label: 'Topic only', icon: Lightbulb },
  closed: { label: 'Link off', icon: Link2Off },
  note: { label: 'Community note', icon: BookOpen },
};

function ShareCard({ item, linked, user, forum, learning }: Omit<Props, 'post'> & { item: ForumComment; linked: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const { label, icon: Icon } = kinds[availability(item)];
  const featured = item.isPlanOfTheWeek;
  useEffect(() => {
    if (!linked) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'center' });
  }, [linked]);
  const copyLink = async () => {
    const url = new URL(paths.post(item.postId), window.location.origin);
    url.hash = item.id;
    try { await navigator.clipboard.writeText(url.href); notify('Post link copied.'); }
    catch { setLink(url.href); }
  };
  const feature = async () => {
    setBusy(true);
    const ok = await forum.featurePlan(item.id, !featured);
    setBusy(false);
    if (ok) notify(featured ? 'Plan removed from the featured spot.' : 'Plan of the week updated.');
  };
  return (
    <article ref={ref} tabIndex={-1} data-shared-course={item.sharedPlanTitle}
      className={`card min-w-0 space-y-3 p-4 [overflow-wrap:anywhere] sm:p-5 ${featured ? 'border-primary/50 bg-gradient-to-br from-primary/10 to-transparent' : ''} ${linked ? 'ring-2 ring-primary' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-brand-gold-text"><Icon className="size-3.5" />{label}</span>
        {featured && <span className="flex items-center gap-1.5 font-semibold text-brand-gold-text"><Star className="size-4 fill-current" />Plan of the week</span>}
      </div>
      {item.sharedPlanTitle && <h3 className="text-xl font-semibold tracking-tight">{item.sharedPlanTitle}</h3>}
      <div className="flex flex-wrap items-center gap-2 text-xs text-brand-text-muted">
        <Avatar avatar={item.userAvatar} className="size-6" />
        <span className="font-medium text-brand-text">{item.userName}</span>
        <time title={new Date(item.createdAt).toLocaleString()}>{relativeTime(item.createdAt)}</time>
      </div>
      {item.sharedPlanTopic && item.sharedPlanTopic !== item.sharedPlanTitle &&
        <p className="text-sm font-medium">{item.sharedPlanTopic}</p>}
      {item.sharedPlanDescription && <p className="whitespace-pre-wrap text-sm leading-relaxed text-brand-text-muted">{item.sharedPlanDescription}</p>}
      {item.content && <div className="prose max-w-none overflow-x-auto border-l-2 border-primary/40 pl-3 text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(item.content) }} />}
      {item.sharedPlanTitle && <div className="flex flex-wrap items-center gap-2">
        <SharedCourseAction comment={item} onCopy={learning.copySharedCourse} onBuild={learning.setUpPlan} />
        {item.sharedPlanToken && <Button asChild variant="outline"><Link to={paths.sharedCourse(item.sharedPlanToken)}><Eye />Preview course</Link></Button>}
      </div>}
      <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3">
        <VoteControls score={item.upvotes - item.downvotes} userVote={item.userVotes[user.id]} onVote={v => void forum.voteComment(item.id, v)} />
        <Button variant="ghost" size="sm" onClick={() => void copyLink()}><Link2 />Copy post link</Button>
        {user.isAdmin && item.sharedPlanTitle && <Button className="ml-auto" size="sm" variant="outline" disabled={busy} onClick={() => void feature()}>
          <Star />{featured ? 'Remove feature' : 'Feature'}
        </Button>}
      </div>
      {link && <Input aria-label="Post link" readOnly value={link} onFocus={e => e.target.select()} />}
    </article>
  );
}

export function PlanGallery({ user, post, forum, learning }: Props) {
  const { hash } = useLocation();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('top');
  const [mine, setMine] = useState(false);
  const filtered = !!(query.trim() || type || mine);
  const clear = () => { setQuery(''); setType(''); setMine(false); };
  const items = forum.comments;
  const visible = useMemo(() => findShares(items, { query, type, sort, author: mine ? user.id : '' }),
    [items, query, type, sort, mine, user.id]);
  const ready = forum.commentState === 'ready';
  return (
    <div className="page">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="card bg-gradient-to-br from-primary/10 to-transparent p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button asChild size="sm" variant="ghost" className="-ml-3"><Link to={paths.forum}><ArrowLeft />Forum</Link></Button>
            <div className="flex items-center gap-2">
              <Avatar className="size-6" avatar={post.userAvatar} />
              <span className="text-xs font-medium text-brand-text-muted">Official Thread</span>
              <VoteControls score={post.upvotes - post.downvotes} userVote={post.userVotes[user.id]} onVote={v => void forum.votePost(post.id, v)} />
            </div>
          </div>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{post.title}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-text-muted">{post.content}</p>
        </header>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <Publisher user={user} forum={forum} learning={learning} onShared={() => { clear(); setSort('newest'); }} />
          </div>
          <section aria-label="Plan gallery" className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold"><Library className="size-5 text-brand-gold-text" />Plan gallery</h2>
              <div className="flex items-center gap-1">
                <Button size="sm" variant={mine ? 'default' : 'outline'} aria-pressed={mine} onClick={() => setMine(!mine)}>My shares</Button>
                <Button size="icon-sm" variant="ghost" aria-label="Refresh gallery" onClick={() => void forum.refreshGallery()}><RefreshCw /></Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_9rem]">
              <Input className="col-span-2 sm:col-span-1" type="search" aria-label="Search shared plans" placeholder="Search plans, topics or authors" value={query} onChange={e => setQuery(e.target.value)} />
              <Dropdown aria-label="Filter shared plans" className="w-full" value={type} onChange={e => setType(e.target.value)}>
                <option value="">All shares</option>
                {Object.entries(kinds).filter(([key]) => key !== 'note').map(([key, kind]) => <option key={key} value={key}>{kind.label}</option>)}
              </Dropdown>
              <Dropdown aria-label="Sort shared plans" className="w-full" value={sort} onChange={e => setSort(e.target.value)}>
                <option value="top">Top voted</option>
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
              </Dropdown>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-sm text-brand-text-muted">
              <span role="status">{forum.commentState === 'loading' ? 'Loading shared plans…' :
                `${filtered ? visible.length + ' of ' : ''}${items.length} ${items.length === 1 ? 'post' : 'posts'}`}</span>
              {filtered && <Button size="sm" variant="link" onClick={clear}>Clear filters</Button>}
            </div>
            {forum.commentState === 'error' && <div role="alert" className="card flex flex-wrap items-center justify-between gap-2 p-4">
              Couldn’t load the latest plans.<Button variant="outline" onClick={() => void forum.refreshGallery()}>Try again</Button>
            </div>}
            {ready && !visible.length && <div className="card p-6 text-sm">
              {filtered ? 'No plans match your filters.' : 'No shared plans yet. Share a course or suggest a topic to get the gallery started.'}
            </div>}
            {visible.map(item => <ShareCard key={item.id} linked={hash.slice(1) === item.id} item={item} user={user} forum={forum} learning={learning} />)}
          </section>
        </div>
      </div>
    </div>
  );
}
