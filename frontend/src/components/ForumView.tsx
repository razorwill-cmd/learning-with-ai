import React, { useState, useMemo, useRef } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { PageHeader } from './Page';
import { ForumPost } from '../types';
import { PlusIcon } from './icons/PlusIcon';
import { Avatar } from './Avatar';
import { PinIcon } from './icons/PinIcon';
import { REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { ArrowUpIcon } from './icons/ArrowUpIcon';
import { ChatBubbleOvalLeftEllipsisIcon } from './icons/ChatBubbleOvalLeftEllipsisIcon';
import { XIcon } from './icons/XIcon';
import { renderMarkdown } from '../lib/markdown';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Toggle } from '@/src/components/ui/toggle';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Search } from 'lucide-react';

interface ForumViewProps {
  posts: ForumPost[];
  onAddPost: (title: string, content: string) => Promise<boolean>;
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

export const ForumView: React.FC<ForumViewProps> = ({ posts, onAddPost, onViewPost, onBack }) => {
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

  const { pinnedPosts, regularPosts, totalReplies, totalScore } = useMemo(() => {
    const pinned: ForumPost[] = [];
    const regular: ForumPost[] = [];
    let replies = 0;
    let score = 0;

    for (const post of posts) {
      replies += post.commentCount || 0;
      score += Math.max(0, (post.upvotes || 0) - (post.downvotes || 0));
      if (pinnedIds.includes(post.id)) pinned.push(post);
      else regular.push(post);
    }

    pinned.sort((a, b) => pinnedIds.indexOf(a.id) - pinnedIds.indexOf(b.id));
    return { pinnedPosts: pinned, regularPosts: regular, totalReplies: replies, totalScore: score };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts]);

  const q = query.trim().toLowerCase();
  const filteredRegular = useMemo(() => {
    return regularPosts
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
        if (sortBy === 'top') {
          return ((b.upvotes || 0) - (b.downvotes || 0)) - ((a.upvotes || 0) - (a.downvotes || 0));
        }
        if (sortBy === 'discussed') {
          return (b.commentCount || 0) - (a.commentCount || 0);
        }
        return b.createdAt - a.createdAt;
      });
  }, [regularPosts, filterCat, sortBy, q]);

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
    setTitle('');
    setContent('');
    setPreviewMode(false);
    setComposerOpen(false);
  };

  return (
    <div className="page space-y-6">
      {/* Header + Primary CTA */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader
          title="Community Forum"
          intro="Ask questions, share custom courses, and trade study tips with other learners."
          onBack={onBack}
        />
        <Button className="px-4 py-2.5 text-sm"
          type="button"
          onClick={() => setComposerOpen(true)}
        >
          <PlusIcon className="h-4 w-4" />
          New discussion
        </Button>
      </div>

      {/* 3-stat Community KPI strip */}
      <dl className="grid grid-cols-3 gap-3">
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Discussions</dt>
          <dd className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-semibold tracking-tight text-brand-text">{regularPosts.length}</span>
            {pinnedPosts.length > 0 && (
              <span className="text-xs text-brand-text-muted">+ {pinnedPosts.length} pinned</span>
            )}
          </dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Replies</dt>
          <dd className="mt-1 text-xl font-semibold tracking-tight text-brand-text">{totalReplies}</dd>
        </div>
        <div className="sheen rounded-xl border border-brand-border bg-brand-surface px-4 py-3">
          <dt className="text-xs text-brand-text-muted">Community votes</dt>
          <dd className="mt-1 text-xl font-semibold tracking-tight text-brand-text">{totalScore}</dd>
        </div>
      </dl>

      {/* Pinned Spotlight Cards */}
      {pinnedPosts.length > 0 && (
        <section aria-label="Pinned discussions">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
            <PinIcon className="h-3.5 w-3.5 text-brand-accent" />
            <span>Pinned resources</span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {pinnedPosts.map(post => {
              const score = (post.upvotes || 0) - (post.downvotes || 0);
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onViewPost(post)}
                  className="card flex flex-col justify-between gap-3 p-4 text-left transition hover:border-brand-accent/60 hover:bg-brand-surface-light"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary" className="gap-1 border border-brand-accent/35 bg-brand-accent/10 text-[10px] font-semibold uppercase tracking-wide text-brand-gold-text">
                        Pinned
                      </Badge>
                      <span className="text-xs text-brand-text-muted">{post.commentCount || 0} replies</span>
                    </div>
                    <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-snug text-brand-text">
                      {post.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-brand-text-muted">
                      {stripExcerpt(post.content)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-brand-border pt-2.5 text-xs text-brand-text-muted">
                    <span className="flex items-center gap-1.5 truncate">
                      <Avatar avatar={post.userAvatar} className="h-5 w-5" />
                      <span className="truncate">{post.userName}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-brand-text">
                      <ArrowUpIcon className="h-3 w-3 text-brand-accent" />
                      {score}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter, Sort & Search Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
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
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Dropdown
              aria-label="Sort discussions"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as SortMode)}
              className="rounded-lg border border-brand-border bg-brand-surface px-2.5 py-1.5 text-xs text-brand-text"
            >
              <option value="newest">Newest</option>
              <option value="top">Top voted</option>
              <option value="discussed">Most discussed</option>
              <option value="unanswered">Unanswered</option>
            </Dropdown>
            <InputGroup className="h-8 flex-1 sm:w-56"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search discussions…"
            /></InputGroup>
          </div>
        </div>

        {/* Main Discussion Feed */}
        <div className="space-y-2.5">
          {filteredRegular.length === 0 ? (
            <div className="card p-10 text-center">
              <p className="text-lg font-semibold">
                {regularPosts.length === 0 ? 'Start the first discussion' : 'No matching discussions'}
              </p>
              <p className="mt-1 text-sm text-brand-text-muted">
                {regularPosts.length === 0
                  ? 'Ask a question, share a course you built, or post a study tip.'
                  : 'Try clearing your search or category filter.'}
              </p>
              <div className="mt-5 flex justify-center gap-2">
                {regularPosts.length > 0 && (filterCat !== 'all' || query || sortBy === 'unanswered') && (
                  <Button variant="outline" className="px-4 py-2 text-sm"
                    type="button"
                    onClick={() => { setFilterCat('all'); setQuery(''); setSortBy('newest'); }}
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
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onViewPost(post)}
                  className="card group flex w-full items-start gap-4 p-4 text-left transition hover:border-brand-accent/60 hover:bg-brand-surface-light/60"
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
                  <div className="min-w-0 flex-1">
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
              );
            })
          )}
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
                    ref={bodyRef}
                    rows={7}
                    value={content}
                    onChange={e => setContent(e.target.value)}
                    placeholder="Share context, examples, or questions…"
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
