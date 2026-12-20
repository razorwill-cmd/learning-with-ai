import React, { useState, useMemo, useRef } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { PageHeader } from './Page';
import { ForumPost } from '../types';
import { PlusIcon } from './icons/PlusIcon';
import { Avatar } from './Avatar';
import { Link } from 'react-router-dom';
import { paths } from '../lib/paths';
import { CommunityActions } from './CommunityActions';
import type { Forum } from '../hooks/useForum';
import { discussionFeed, type Feed } from '../lib/communityHub';
import { REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { ArrowUpIcon } from './icons/ArrowUpIcon';
import { ChatBubbleOvalLeftEllipsisIcon } from './icons/ChatBubbleOvalLeftEllipsisIcon';
import { XIcon } from './icons/XIcon';
import { renderMarkdown } from '../lib/markdown';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Toggle } from '@/src/components/ui/toggle';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Bell, Bookmark, BookOpen, CircleHelp, Flame, Lightbulb, MessagesSquare, RefreshCw, Search, Sparkles, Star } from 'lucide-react';

interface ForumViewProps {
  userId: string;
  forum: Forum;
  onViewPost: (post: ForumPost) => void;
  onBack: () => void;
}

export type ForumCategory = 'Discussion' | 'Question' | 'Showcase' | 'Tip' | 'Feature';

export const FORUM_CATEGORIES: { id: ForumCategory; label: string; cls: string }[] = [
  { id: 'Discussion', label: 'Discussion', cls: 'border-brand-accent/35 bg-brand-accent/12 text-brand-gold-text' },
  { id: 'Question', label: 'Question', cls: 'border-amber-500/35 bg-amber-500/12 text-amber-400' },
  { id: 'Showcase', label: 'Showcase', cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400' },
  { id: 'Tip', label: 'Study Tip', cls: 'border-sky-500/35 bg-sky-500/12 text-sky-400' },
  { id: 'Feature', label: 'Feature Idea', cls: 'border-purple-500/35 bg-purple-500/12 text-purple-400' },
];

export const parseForumTitle = (rawTitle: string): { category: ForumCategory | null; title: string } => {
  const m = rawTitle.match(/^\[(Discussion|Question|Showcase|Tip|Feature)\]\s*(.+)$/i);
  if (!m) return { category: null, title: rawTitle };
  const match = FORUM_CATEGORIES.find(c => c.id.toLowerCase() === m[1].toLowerCase());
  return { category: match ? match.id : null, title: m[2].trim() };
};

export const categoryBadgeClass = (cat: ForumCategory | null) =>
  FORUM_CATEGORIES.find(c => c.id === cat)?.cls || 'border-brand-border bg-brand-text/[.06] text-brand-text-muted';

export const categoryLabel = (cat: ForumCategory | null) =>
  FORUM_CATEGORIES.find(c => c.id === cat)?.label || 'Discussion';

export const relativeTime = (ts: number): string => {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const stripExcerpt = (raw: string): string => {
  if (!raw) return '';
  if (raw.trim().startsWith('{')) return 'Frequently asked questions and guides for getting the most out of Learning with AI.';
  return raw
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

type SortMode = 'newest' | 'top' | 'discussed' | 'unanswered';

const feeds = [
  ['all', 'All discussions', MessagesSquare], ['personal', 'For you', Sparkles], ['trending', 'Trending', Flame],
  ['questions', 'Unanswered questions', CircleHelp], ['saved', 'Saved', Bookmark], ['following', 'Following', Bell],
] as const;
const feedHints: Record<Feed, string> = {
  all: '', personal: 'Discussions you started, joined, saved or followed, ordered by latest activity.',
  trending: 'Active in the last 7 days, ranked by recent replies, votes and freshness.',
  questions: 'Questions waiting for their first reply.', saved: 'Discussions you bookmarked for later.',
  following: 'Discussions you follow. New replies appear under Community in your notifications.',
};

export const ForumView: React.FC<ForumViewProps> = ({ userId, forum, onViewPost, onBack }) => {
  const { posts, addPost: onAddPost, hub } = forum;
  const [feed, setFeed] = useState<Feed>('all');
  const featured = hub.featured;
  const [refreshing, setRefreshing] = useState(false);
  const reload = async () => { setRefreshing(true); await forum.refresh(); setRefreshing(false); };
  const [composerOpen, setComposerOpen] = useState(false);
  const [category, setCategory] = useState<ForumCategory>('Discussion');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [filterCat, setFilterCat] = useState<'all' | ForumCategory>('all');
  const [sortBy, setSortBy] = useState<SortMode>('newest');
  const [query, setQuery] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const pinnedIds = [REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID];

  const { pinnedPosts, regularPosts } = useMemo(() => {
    const pinned: ForumPost[] = [];
    const regular: ForumPost[] = [];

    for (const post of posts) {
      if (pinnedIds.includes(post.id)) pinned.push(post);
      else regular.push(post);
    }

    pinned.sort((a, b) => pinnedIds.indexOf(a.id) - pinnedIds.indexOf(b.id));
    return { pinnedPosts: pinned, regularPosts: regular };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts]);

  const feedPosts = useMemo(() => discussionFeed(regularPosts, hub, userId, feed, Date.now()), [regularPosts, hub, userId, feed]);
  const q = query.trim().toLowerCase();
  const filteredRegular = useMemo(() => {
    return feedPosts
      .filter(p => {
        const parsed = parseForumTitle(p.title);
        if (filterCat !== 'all' && (parsed.category || 'Discussion') !== filterCat) return false;
        if (sortBy === 'unanswered' && (p.commentCount || 0) > 0) return false;
        if (q) {
          const hay = `${p.title} ${p.content || ''} ${p.userName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (feed === 'trending' || feed === 'personal') return 0;
        if (sortBy === 'top') {
          return ((b.upvotes || 0) - (b.downvotes || 0)) - ((a.upvotes || 0) - (a.downvotes || 0));
        }
        if (sortBy === 'discussed') {
          return (b.commentCount || 0) - (a.commentCount || 0);
        }
        return b.createdAt - a.createdAt;
      });
  }, [feedPosts, feed, filterCat, sortBy, q]);

  const insertMd = (before: string, after = '', placeholder = 'text') => {
    const el = bodyRef.current;
    if (!el) return;
    const s = el.selectionStart;
    const e = el.selectionEnd;
    const sel = content.slice(s, e) || placeholder;
    const next = content.slice(0, s) + before + sel + after + content.slice(e);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + sel.length);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !title.trim() || !content.trim()) return;
    setSubmitting(true);
    const taggedTitle = `[${category}] ${title.trim()}`.slice(0, 200);
    const ok = await onAddPost(taggedTitle, content.trim());
    setSubmitting(false);
    if (!ok) return;
    setFeed('all'); setFilterCat('all'); setQuery(''); setSortBy('newest');
    setTitle('');
    setContent('');
    setPreviewMode(false);
    setComposerOpen(false);
  };

  return (
    <div className="page">
      <div className="mx-auto max-w-6xl space-y-5">
      {/* Header + Primary CTA */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="Forum"
          intro="Find a course, get help or share what you’ve learned."
          onBack={onBack}
        />
        <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="outline" aria-label="Refresh discussions" disabled={refreshing} onClick={() => void reload()}>
          <RefreshCw className={refreshing ? 'animate-spin' : ''} />
        </Button>
        <Button className="px-4 py-2.5 text-sm"
          type="button"
          onClick={() => setComposerOpen(true)}
        >
          <PlusIcon className="h-4 w-4" />
          New discussion
        </Button>
        </div>
      </div>

      {(forum.listState === 'error' || forum.hubError) && <div role="alert" className="card flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
        {forum.listState === 'error' ? 'Couldn’t load the latest discussions.' : 'Bookmarks and activity couldn’t refresh.'}
        <Button size="sm" variant="outline" onClick={() => void reload()}>Try again</Button>
      </div>}
      {pinnedPosts.length > 0 && <section aria-label="Pinned discussions" className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">Community hub</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {pinnedPosts.map(post => {
            const faq = post.id === FAQ_POST_ID;
            const plans = post.id === SHARE_PLAN_POST_ID;
            const Icon = faq ? CircleHelp : plans ? BookOpen : Lightbulb;
            return <button key={post.id} type="button" onClick={() => onViewPost(post)}
              className="card group flex min-w-0 flex-row items-start gap-3 bg-gradient-to-br from-primary/10 to-transparent p-4 text-left transition hover:border-primary md:flex-col">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/30 bg-gradient-to-br from-white/25 via-primary/15 to-primary/25 text-brand-gold-text shadow-[inset_0_1px_1px_rgba(255,255,255,.4)] backdrop-blur">
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span role="heading" aria-level={3} className="block font-semibold leading-snug group-hover:text-brand-gold-text">{post.title}</span>
                <span className="mt-1 block text-sm text-brand-text-muted">{faq ? 'Find answers and step-by-step guides.' :
                  plans ? 'Preview courses or recommend a topic.' : 'Pitch ideas, vote and check decisions.'}</span>
              </span>
            </button>;
          })}
        </div>
        {featured?.sharedPlanTitle && <Link to={paths.post(SHARE_PLAN_POST_ID) + '#' + featured.id}
          className="card flex flex-wrap items-center gap-3 border-primary/30 bg-primary/5 p-4 hover:border-primary">
          <Star className="size-5 shrink-0 fill-current text-brand-gold-text" />
          <div className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]">
            <p className="text-xs font-medium text-brand-gold-text">Plan of the week · {featured.userName}</p>
            <p className="font-semibold">{featured.sharedPlanTitle}</p>
          </div>
          <span className="text-sm font-medium">View in gallery →</span>
        </Link>}
      </section>}

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Discussion feeds">
        {feeds.map(([key, label, Icon]) => <Button key={key} size="sm" variant={feed === key ? 'default' : 'outline'}
          aria-pressed={feed === key} onClick={() => { setFeed(key); setSortBy('newest'); setFilterCat('all'); setQuery(''); }}>
          <Icon />{label}
        </Button>)}
      </div>
      {feedHints[feed] && <p className="text-sm text-brand-text-muted">{feedHints[feed]}</p>}
      {/* Filter, Sort & Search Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {feed !== 'questions' && <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterCat('all')}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                filterCat === 'all'
                  ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
                  : 'border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text'
              }`}
            >
              All ({regularPosts.length})
            </button>
            {FORUM_CATEGORIES.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilterCat(c.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  filterCat === c.id
                    ? 'border-brand-accent bg-brand-accent/15 text-brand-text'
                    : 'border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>}

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {feed !== 'trending' && feed !== 'personal' && <Dropdown
              aria-label="Sort discussions"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as SortMode)}
              className="rounded-lg border border-brand-border bg-brand-surface px-2.5 py-1.5 text-xs text-brand-text"
            >
              <option value="newest">Newest</option>
              <option value="top">Top voted</option>
              <option value="discussed">Most discussed</option>
              {feed !== 'questions' && <option value="unanswered">Unanswered</option>}
            </Dropdown>}
            <InputGroup className="h-8 flex-1 sm:w-56"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search discussions…"
            /></InputGroup>
          </div>
        </div>

        {/* Main Discussion Feed */}
        <div className="space-y-2.5">
          {forum.listState === 'loading' ? <p role="status">Loading discussions…</p> :
            forum.listState === 'error' && !posts.length ? null : filteredRegular.length === 0 ? (
            <div className="card p-10 text-center">
              <p className="text-lg font-semibold">
                {feed === 'saved' && !feedPosts.length ? 'No saved discussions yet' :
                  feed === 'following' && !feedPosts.length ? 'You’re not following any discussions yet' :
                  regularPosts.length === 0 ? 'Start the first discussion' : 'No matching discussions'}
              </p>
              <p className="mt-1 text-sm text-brand-text-muted">
                {regularPosts.length === 0
                  ? 'Ask a question, share a course you built, or post a study tip.'
                  : 'Try another feed or clear your filters.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {regularPosts.length > 0 && (feed !== 'all' || filterCat !== 'all' || query || sortBy === 'unanswered') && (
                  <Button variant="outline" className="px-4 py-2 text-sm"
                    type="button"
                    onClick={() => { setFeed('all'); setFilterCat('all'); setQuery(''); setSortBy('newest'); }}
                  >
                    Reset filters
                  </Button>
                )}
                <Button className="px-4 py-2 text-sm" type="button" onClick={() => setComposerOpen(true)}>
                  <PlusIcon className="h-4 w-4" />
                  New discussion
                </Button>
              </div>
            </div>
          ) : (
            filteredRegular.map(post => {
              const parsed = parseForumTitle(post.title);
              const score = (post.upvotes || 0) - (post.downvotes || 0);
              const excerpt = stripExcerpt(post.content);
              return (
                <article key={post.id} className="card group min-w-0 transition hover:border-primary/60">
                <button
                  type="button"
                  onClick={() => onViewPost(post)}
                  className="flex w-full items-start gap-2 p-4 text-left sm:gap-4"
                >
                  {/* Vote column */}
                  <div
                    className={`flex w-12 flex-shrink-0 flex-col items-center justify-center rounded-xl border py-2 text-center ${
                      score > 0
                        ? 'border-brand-accent/35 bg-brand-accent/10 text-brand-gold-text'
                        : 'border-brand-border bg-brand-text/[.03] text-brand-text-muted'
                    }`}
                  >
                    <ArrowUpIcon className="h-3.5 w-3.5" />
                    <span className="mt-0.5 text-sm font-semibold tabular-nums">{score}</span>
                  </div>

                  {/* Body column */}
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className={`text-[10px] font-semibold uppercase tracking-wide ${categoryBadgeClass(parsed.category)}`}>
                        {categoryLabel(parsed.category)}
                      </Badge>
                      {(post.commentCount || 0) === 0 && parsed.category === 'Question' && (
                        <Badge variant="secondary" className="bg-brand-text/[.07] text-[10px] font-medium text-brand-text-muted">
                          Unanswered
                        </Badge>
                      )}
                    </div>
                    <h3 className="mt-1.5 break-words text-base font-semibold leading-snug text-brand-text group-hover:text-brand-gold-text">
                      {parsed.title}
                    </h3>
                    {excerpt && (
                      <p className="mt-1 line-clamp-2 text-sm text-brand-text-muted">{excerpt}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-brand-text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <Avatar avatar={post.userAvatar} className="h-5 w-5" />
                        <span className="font-medium text-brand-text/90">{post.userName}</span>
                      </span>
                      <span>·</span>
                      <span>{relativeTime(post.createdAt)}</span>
                    </div>
                  </div>

                  {/* Replies count pill */}
                  <div className="flex flex-shrink-0 items-center gap-1.5 self-center rounded-full border border-brand-border bg-brand-text/[.03] px-3 py-1.5 text-xs font-medium text-brand-text-muted">
                    <ChatBubbleOvalLeftEllipsisIcon className="h-4 w-4" />
                    <span className="tabular-nums">{post.commentCount || 0}</span>
                  </div>
                </button>
                <div className="mx-4 flex flex-wrap items-center justify-between gap-1 border-t border-brand-border py-2">
                  <span className="text-xs text-brand-text-muted">{hub.activity[post.id]?.latest ? 'Last reply ' + relativeTime(hub.activity[post.id].latest) : 'No replies yet'}</span>
                  <CommunityActions forum={forum} id={post.id} />
                </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      </div>
      {/* Premium New Discussion Modal */}
      {composerOpen && (
        <Modal label="New discussion" onClose={() => setComposerOpen(false)} className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden" outside={false} escape={false}>
            <div className="flex items-center justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold">Start a discussion</h2>
                <p className="text-xs text-brand-text-muted">Supports Markdown formatting and code blocks.</p>
              </div>
              <Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={() => setComposerOpen(false)} aria-label="Close">
                <XIcon className="h-5 w-5" />
              </Button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto p-5">
              {/* Category selector */}
              <div>
                <span className="text-xs font-medium text-brand-text-muted">Category</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {FORUM_CATEGORIES.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(c.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        category === c.id ? c.cls : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Title */}
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="forum-post-title" className="font-medium text-brand-text-muted">Title</label>
                  <span className="tabular-nums text-brand-text-muted">{title.length}/180</span>
                </div>
                <Input className="mt-1"
                  id="forum-post-title"
                  maxLength={180}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Clear, specific headline…"
                  autoFocus
                  required
                />
              </div>

              {/* Markdown Editor + Preview */}
              <div className="mt-4 flex flex-1 flex-col overflow-hidden rounded-xl border border-brand-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-brand-surface-light/40 px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-1">
                    {!previewMode && (
                      <>
                        <button type="button" onClick={() => insertMd('**', '**', 'bold')} className="rounded px-2 py-0.5 font-bold text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">B</button>
                        <button type="button" onClick={() => insertMd('*', '*', 'italic')} className="rounded px-2 py-0.5 italic text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">I</button>
                        <button type="button" onClick={() => insertMd('\n- ', '', 'point')} className="rounded px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">• List</button>
                        <button type="button" onClick={() => insertMd('\n> ', '', 'quote')} className="rounded px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">“ Quote</button>
                        <button type="button" onClick={() => insertMd('\n```\n', '\n```\n', 'code')} className="rounded px-2 py-0.5 font-mono text-brand-text-muted hover:bg-brand-surface hover:text-brand-text">{'</>'}</button>
                      </>
                    )}
                  </div>
                  <div className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-[11px]">
                    <Toggle variant="segmented" pressed={!previewMode} size="auto"
                     
                     
                      onClick={() => setPreviewMode(false)}
                      className="rounded-full px-2.5 py-0.5 text-brand-text-muted"
                    >
                      Write
                    </Toggle>
                    <Toggle variant="segmented" pressed={previewMode} size="auto"
                     
                     
                      onClick={() => setPreviewMode(true)}
                      className="rounded-full px-2.5 py-0.5 text-brand-text-muted"
                    >
                      Preview
                    </Toggle>
                  </div>
                </div>

                {previewMode ? (
                  <div className="min-h-[180px] p-4">
                    {content.trim() ? (
                      <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
                    ) : (
                      <p className="text-sm text-brand-text-muted">Nothing to preview yet.</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    aria-label="Discussion body"
                    ref={bodyRef}
                    rows={7}
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    placeholder="Share context, ask a question or mention @username…"
                    className="w-full resize-none bg-transparent p-3.5 text-sm leading-relaxed text-brand-text placeholder:text-brand-text-muted/60 focus:outline-none"
                    required
                  />
                )}
              </div>

              <div className="mt-4 flex items-center justify-end gap-2">
                <Button variant="outline" className="px-4 py-2 text-sm" type="button" onClick={() => setComposerOpen(false)}>
                  Cancel
                </Button>
                <Button className="px-5 py-2 text-sm"
                  type="submit"
                  disabled={submitting || !title.trim() || !content.trim()}
                >
                  {submitting ? 'Publishing…' : 'Publish discussion'}
                </Button>
              </div>
            </form>
          </Modal>
      )}
    </div>
  );
};
