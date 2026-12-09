import React, { useState, useMemo, useRef } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Link } from 'react-router-dom';
import { PageHeader, Panel } from './Page';
import { ForumPost, ForumComment, AppUser, LearningPlan } from '../types';
import { Avatar } from './Avatar';
import { FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { renderMarkdown } from '../lib/markdown';
import { paths } from '../lib/paths';
import { planPercent } from '../lib/progress';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { ArrowUpIcon } from './icons/ArrowUpIcon';
import { ArrowDownIcon } from './icons/ArrowDownIcon';
import { ShareIcon } from './icons/ShareIcon';
import { StarIcon } from './icons/StarIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { notify } from './Toast';
import { SharedCourseAction } from './SharedCourseAction';
import { parseForumTitle, categoryBadgeClass, categoryLabel, relativeTime } from './ForumView';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';
import { Progress } from '@/src/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { MessagesSquare, Search } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';

interface ForumPostViewProps {
  user: AppUser;
  post: ForumPost;
  comments: ForumComment[];
  learningPlans: LearningPlan[];
  onAddComment: (content: string, sharedPlanId?: string) => Promise<boolean>;
  onVoteOnPost: (postId: string, voteType: 'up' | 'down') => void;
  onVoteOnComment: (commentId: string, voteType: 'up' | 'down') => void;
  onBack: () => void;
  onCreatePlan: (topic: string) => void;
  onCopyCourse: (token: string) => Promise<void>;
  onSetPlanOfTheWeek: (commentId: string) => void;
}

type CommentSort = 'top' | 'newest' | 'oldest';

const VoteControls: React.FC<{
  score: number;
  userVote?: 'up' | 'down';
  onVote: (voteType: 'up' | 'down') => void;
}> = ({ score, userVote, onVote }) => (
  <div className="inline-flex items-center gap-0.5 rounded-full border border-brand-border bg-brand-text/[.03] p-0.5">
    <button
      type="button"
      onClick={() => onVote('up')}
      className={`rounded-full p-1.5 transition ${
        userVote === 'up'
          ? 'bg-brand-accent/20 text-brand-gold-text'
          : 'text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text'
      }`}
      aria-label="Upvote"
    >
      <ArrowUpIcon className="h-3.5 w-3.5" />
    </button>
    <span className={`min-w-[24px] text-center text-xs font-semibold tabular-nums ${score > 0 ? 'text-brand-text' : 'text-brand-text-muted'}`}>
      {score}
    </span>
    <button
      type="button"
      onClick={() => onVote('down')}
      className={`rounded-full p-1.5 transition ${
        userVote === 'down'
          ? 'bg-brand-bad/20 text-brand-bad'
          : 'text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text'
      }`}
      aria-label="Downvote"
    >
      <ArrowDownIcon className="h-3.5 w-3.5" />
    </button>
  </div>
);

const CommentCard: React.FC<{
  comment: ForumComment;
  user: AppUser;
  isOp: boolean;
  isTopReply: boolean;
  onVote: (commentId: string, voteType: 'up' | 'down') => void;
  onQuote: (comment: ForumComment) => void;
  onCreatePlan: (topic: string) => void;
  onCopyCourse: (token: string) => Promise<void>;
  isSharePlanPost: boolean;
  onSetPlanOfTheWeek: (commentId: string) => void;
}> = ({ comment, user, isOp, isTopReply, onVote, onQuote, onCreatePlan, onCopyCourse, isSharePlanPost, onSetPlanOfTheWeek }) => {
  const voteScore = (comment.upvotes || 0) - (comment.downvotes || 0);
  const userVote = comment.userVotes?.[user.id];

  return (
    <div className="flex items-start gap-3">
      <Avatar avatar={comment.userAvatar} className="mt-1 h-9 w-9 flex-shrink-0 rounded-full" />
      <div
        className={`card min-w-0 flex-1 p-4 ${
          comment.isPlanOfTheWeek ? 'border-brand-gold/50 bg-brand-gold/[.04]' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-brand-text">{comment.userName}</span>
            {isOp && (
              <Badge variant="secondary" className="bg-brand-accent/15 text-[10px] font-semibold uppercase tracking-wide text-brand-gold-text">
                OP
              </Badge>
            )}
            {comment.isPlanOfTheWeek && (
              <Badge variant="secondary" className="gap-1 bg-brand-gold/15 text-[10px] font-semibold uppercase tracking-wide text-brand-gold-text">
                <StarIcon className="h-3 w-3" /> Plan of the week
              </Badge>
            )}
            {!comment.isPlanOfTheWeek && isTopReply && voteScore > 0 && (
              <Badge variant="secondary" className="bg-emerald-500/15 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                Top reply
              </Badge>
            )}
            <Tooltip><TooltipTrigger asChild><span className="text-xs text-brand-text-muted">
              {relativeTime(comment.createdAt)}
            </span></TooltipTrigger><TooltipContent>{new Date(comment.createdAt).toLocaleString()}</TooltipContent></Tooltip>
          </div>
        </div>

        {comment.content && (
          <div
            className="prose mt-2.5 max-w-none text-sm leading-relaxed"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(comment.content) }}
          />
        )}

        {comment.sharedPlanTitle && comment.sharedPlanDescription && (
          <div data-shared-course={comment.sharedPlanTitle} className="mt-3 rounded-xl border border-brand-border bg-brand-surface-light/40 p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-accent">Shared course</p>
            <h4 className="mt-1 font-semibold text-brand-text">{comment.sharedPlanTitle}</h4>
            <p className="mt-1 text-sm text-brand-text-muted">{comment.sharedPlanDescription}</p>
            <SharedCourseAction comment={comment} onCopy={onCopyCourse} onBuild={onCreatePlan} className="mt-3" />
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-brand-border/60 pt-2.5">
          <div className="flex items-center gap-2">
            <VoteControls
              score={voteScore}
              userVote={userVote}
              onVote={voteType => onVote(comment.id, voteType)}
            />
            {!isSharePlanPost && comment.content && (
              <button
                type="button"
                onClick={() => onQuote(comment)}
                className="rounded-full px-2.5 py-1 text-xs text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
              >
                Quote reply
              </button>
            )}
          </div>

          {isSharePlanPost && user.isAdmin && comment.sharedPlanTitle && (
            <button
              type="button"
              onClick={() => onSetPlanOfTheWeek(comment.id)}
              disabled={comment.isPlanOfTheWeek}
              className="flex items-center gap-1.5 rounded-full bg-brand-gold/10 px-3 py-1 text-xs font-semibold text-brand-gold-text transition hover:bg-brand-gold/20 disabled:cursor-not-allowed disabled:bg-brand-good/20 disabled:text-brand-good"
            >
              <StarIcon className="h-3.5 w-3.5" />
              {comment.isPlanOfTheWeek ? 'Featured' : 'Feature'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ForumPostView: React.FC<ForumPostViewProps> = ({
  user,
  post,
  comments,
  learningPlans,
  onAddComment,
  onVoteOnPost,
  onVoteOnComment,
  onBack,
  onCreatePlan,
  onCopyCourse,
  onSetPlanOfTheWeek,
}) => {
  const [newComment, setNewComment] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [openFaqKeys, setOpenFaqKeys] = useState<Set<string>>(() => new Set(['0']));
  const [faqQuery, setFaqQuery] = useState('');
  const [faqCategory, setFaqCategory] = useState<string>('All');
  const [commentSort, setCommentSort] = useState<CommentSort>('top');
  const [replyPreview, setReplyPreview] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const replyRef = useRef<HTMLTextAreaElement>(null);

  const parsedTitle = useMemo(() => parseForumTitle(post.title), [post.title]);

  const topCommentId = useMemo(() => {
    let bestId: string | null = null;
    let bestScore = 0;
    for (const c of comments) {
      const s = (c.upvotes || 0) - (c.downvotes || 0);
      if (s > bestScore) { bestScore = s; bestId = c.id; }
    }
    return bestId;
  }, [comments]);

  const sortedComments = useMemo(() => {
    return [...comments].sort((a, b) => {
      if (a.isPlanOfTheWeek && !b.isPlanOfTheWeek) return -1;
      if (!a.isPlanOfTheWeek && b.isPlanOfTheWeek) return 1;
      if (commentSort === 'newest') return b.createdAt - a.createdAt;
      if (commentSort === 'oldest') return a.createdAt - b.createdAt;
      const scoreA = (a.upvotes || 0) - (a.downvotes || 0);
      const scoreB = (b.upvotes || 0) - (b.downvotes || 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return b.createdAt - a.createdAt;
    });
  }, [comments, commentSort]);

  const isFaqPost = post.id === FAQ_POST_ID;
  const isSharePlanPost = post.id === SHARE_PLAN_POST_ID;

  const faqItems = useMemo(() => {
    if (isFaqPost) {
      try {
        const parsed = JSON.parse(post.content);
        if (parsed.faqs && Array.isArray(parsed.faqs)) {
          return parsed.faqs as { category?: string; question: string; answer: string }[];
        }
      } catch (e) {
        console.error('Failed to parse FAQ content JSON', e);
      }
    }
    return [];
  }, [isFaqPost, post.content]);

  const faqCategories = useMemo(() => {
    const cats: string[] = [];
    for (const item of faqItems) {
      if (item.category && !cats.includes(item.category)) cats.push(item.category);
    }
    return cats;
  }, [faqItems]);

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return faqItems
      .map((item, idx) => ({ ...item, key: String(idx) }))
      .filter(item => {
        if (faqCategory !== 'All' && item.category !== faqCategory) return false;
        if (q && !`${item.question} ${item.answer} ${item.category || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [faqItems, faqCategory, faqQuery]);

  const handleQuote = (c: ForumComment) => {
    const snippet = c.content.trim().split('\n')[0].slice(0, 140);
    const quote = `> **${c.userName}**: ${snippet}\n\n`;
    setReplyPreview(false);
    setNewComment(prev => (prev.trim() ? `${prev.trimEnd()}\n\n${quote}` : quote));
    requestAnimationFrame(() => {
      replyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      replyRef.current?.focus();
    });
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Discussion link copied.');
    } catch {
      notify('Could not copy link.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPosting) return;
    setIsPosting(true);
    if (isSharePlanPost) {
      if (selectedPlanId) {
        if (await onAddComment(newComment.trim(), selectedPlanId)) {
          setNewComment('');
          setSelectedPlanId('');
        }
      }
    } else if (newComment.trim()) {
      if (await onAddComment(newComment.trim())) {
        setNewComment('');
        setReplyPreview(false);
      }
    }
    setIsPosting(false);
  };

  const renderPostContent = () => {
    if (isFaqPost) {
      const allOpen = filteredFaqs.length > 0 && filteredFaqs.every(f => openFaqKeys.has(f.key));
      const toggleFaq = (k: string) => {
        setOpenFaqKeys(prev => {
          const next = new Set(prev);
          if (next.has(k)) next.delete(k);
          else next.add(k);
          return next;
        });
      };
      const toggleAll = () => {
        if (allOpen) setOpenFaqKeys(new Set());
        else setOpenFaqKeys(new Set(filteredFaqs.map(f => f.key)));
      };

      const catCounts = new Map<string, number>();
      faqItems.forEach(f => {
        if (f.category) catCounts.set(f.category, (catCounts.get(f.category) || 0) + 1);
      });

      return (
        <div className="space-y-5">
          {/* FAQ Hero Search & Stats Bar */}
          <div className="rounded-xl border border-brand-border/80 bg-brand-well p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-0 flex-1 sm:max-w-md">
                <InputGroup className="h-8 w-full"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search"
                  value={faqQuery}
                  onChange={e => setFaqQuery(e.target.value)}
                  placeholder="Search frequently asked questions…"
                /></InputGroup>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-brand-border bg-brand-surface px-3 py-1 tabular-nums text-brand-text-muted">
                  Showing <strong className="text-brand-text">{filteredFaqs.length}</strong> of {faqItems.length}
                </span>
                <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={toggleAll}>
                  {allOpen ? 'Collapse all' : 'Expand all'}
                </Button>
              </div>
            </div>

            {faqCategories.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {['All', ...faqCategories].map(cat => {
                  const count = cat === 'All' ? faqItems.length : catCounts.get(cat) || 0;
                  const active = faqCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFaqCategory(cat)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text shadow-sm'
                          : 'border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text'
                      }`}
                    >
                      <span>{cat}</span>
                      <span className="text-[10px] tabular-nums opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {filteredFaqs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-brand-border bg-brand-well/60 p-8 text-center">
              <p className="text-sm font-semibold">No questions match “{faqQuery}”</p>
              <p className="mt-1 text-xs text-brand-text-muted">Try a different keyword or switch back to All categories.</p>
              <Button variant="outline" className="mt-3 px-3 py-1.5 text-xs"
                type="button"
                onClick={() => { setFaqQuery(''); setFaqCategory('All'); }}
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredFaqs.map(item => {
                const isOpen = openFaqKeys.has(item.key);
                return (
                  <div
                    key={item.key}
                    className={`rounded-xl border transition ${
                      isOpen
                        ? 'border-brand-gold/60 bg-brand-surface shadow-sm'
                        : 'border-brand-border/80 bg-brand-well/60 hover:border-brand-text/25'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleFaq(item.key)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                      aria-expanded={isOpen}
                    >
                      <div className="min-w-0">
                        {item.category && faqCategory === 'All' && (
                          <Badge variant="secondary" className="mb-1 border border-brand-gold/30 bg-brand-gold/10 text-[10px] font-semibold uppercase tracking-wider text-brand-gold-text">
                            {item.category}
                          </Badge>
                        )}
                        <h3 className="text-[15px] font-semibold leading-snug text-brand-text">{item.question}</h3>
                      </div>
                      <ChevronDownIcon
                        className={`h-5 w-5 flex-shrink-0 text-brand-text-muted transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-brand-gold-text' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-brand-border/60 px-4 pb-4 pt-3">
                        <div
                          className="prose max-w-none text-sm leading-relaxed"
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(item.answer) }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Still need help footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-well p-4 text-xs">
            <div>
              <p className="font-semibold text-brand-text">Didn&apos;t find what you were looking for?</p>
              <p className="mt-0.5 text-brand-text-muted">Ask the AI tutor anytime, or send a question directly to the Help desk.</p>
            </div>
            <Button asChild variant="outline" className="px-3.5 py-1.5 text-xs"><Link to={paths.helpDesk}>
              Open Help desk →
            </Link></Button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="prose max-w-none text-[15px] leading-relaxed"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(post.content || '') }}
      />
    );
  };

  const renderCommentForm = () => {
    if (isSharePlanPost) {
      const pickedPlan = learningPlans.find(p => p.id === selectedPlanId);
      const pickedLessons = pickedPlan ? pickedPlan.modules.reduce((s, m) => s + m.lessons.length, 0) : 0;
      const pickedPct = pickedPlan ? planPercent(pickedPlan) : 0;
      return (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="plan-select" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
              Select a course to share
            </label>
            <Dropdown
              id="plan-select"
              value={selectedPlanId}
              onChange={e => setSelectedPlanId(e.target.value)}
              className="field-sm"
              required
            >
              <option value="" disabled>Choose a course…</option>
              {learningPlans.map(plan => (
                <option key={plan.id} value={plan.id}>{plan.title}</option>
              ))}
            </Dropdown>
          </div>

          {pickedPlan && (
            <div className="rounded-xl border border-brand-gold/40 bg-brand-gold/5 p-3.5 text-xs">
              <p className="font-semibold text-brand-text">{pickedPlan.title}</p>
              <p className="mt-1 text-brand-text-muted">
                {pickedPlan.modules.length} modules · {pickedLessons} lessons · {pickedPct}% complete
              </p>
              <Progress value={pickedPct} className="mt-2 h-1.5" />
              {pickedPlan.ownerId === user.id && (
                <p className="mt-2 text-brand-text-muted">
                  Others can copy this course as it's written. Sharing turns on its Share link; turn that off from the course's Share link menu to stop copies.
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="new-comment" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
              Why recommend it? <span className="font-normal normal-case opacity-75">(optional)</span>
            </label>
            <Textarea
              id="new-comment"
              value={newComment}
              onChange={e => setNewComment(e.target.value)}
              placeholder="Share what made this course helpful or who should try it…"
              rows={3}
            />
          </div>
          <Button className="w-full text-xs" type="submit" disabled={!selectedPlanId || isPosting}>
            <ShareIcon className="h-4 w-4" />
            {isPosting ? 'Sharing…' : 'Share course with community'}
          </Button>
        </form>
      );
    }

    const insertStarter = (prefix: string) => {
      setReplyPreview(false);
      setNewComment(prev => (prev.trim() ? `${prev.trimEnd()}\n\n${prefix}` : prefix));
      setTimeout(() => replyRef.current?.focus(), 0);
    };

    return (
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'Feature idea', text: '**Idea:** \n**Why it helps:** ' },
            { label: 'Course topic', text: '**Topic request:** \n**Focus areas:** ' },
            { label: 'UI tweak', text: '**Suggestion:** ' },
          ].map(chip => (
            <button
              key={chip.label}
              type="button"
              onClick={() => insertStarter(chip.text)}
              className="rounded-full border border-brand-border bg-brand-well px-2.5 py-1 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-gold/50 hover:text-brand-text"
            >
              + {chip.label}
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-xl border border-brand-border bg-brand-well">
          <div className="flex items-center justify-between gap-2 border-b border-brand-border bg-brand-surface-light/40 px-2.5 py-1.5 text-xs">
            <div className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-[11px]">
              <Toggle variant="segmented" pressed={!replyPreview} size="auto"
               
               
                onClick={() => setReplyPreview(false)}
                className="rounded-full px-2.5 py-0.5 text-brand-text-muted"
              >
                Write
              </Toggle>
              <Toggle variant="segmented" pressed={replyPreview} size="auto"
               
               
                onClick={() => setReplyPreview(true)}
                className="rounded-full px-2.5 py-0.5 text-brand-text-muted"
              >
                Preview
              </Toggle>
            </div>
            <VoiceInputButton
              label="Dictate reply"
              onTranscript={spoken => setNewComment(prev => (prev.trim() ? `${prev.trimEnd()} ${spoken}` : spoken))}
            />
          </div>

          {replyPreview ? (
            <div className="min-h-[116px] p-3">
              {newComment.trim() ? (
                <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(newComment) }} />
              ) : (
                <p className="text-xs text-brand-text-muted">Nothing to preview yet.</p>
              )}
            </div>
          ) : (
            <textarea
              ref={replyRef}
              id="new-comment"
              value={newComment}
              onChange={e => setNewComment(e.target.value)}
              placeholder="Write a reply in Markdown…"
              className="w-full resize-none bg-transparent p-3 text-sm leading-relaxed text-brand-text placeholder:text-brand-text-muted/60 focus:outline-none"
              rows={4}
              required
            />
          )}
        </div>
        <Button className="w-full text-xs" type="submit" disabled={!newComment.trim() || isPosting}>
          {isPosting ? 'Posting…' : 'Post reply'}
        </Button>
      </form>
    );
  };

  const postVoteScore = (post.upvotes || 0) - (post.downvotes || 0);
  const postUserVote = post.userVotes?.[user.id];

  return (
    <div className="page space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={parsedTitle.title}
          intro={`Posted by ${post.userName} · ${relativeTime(post.createdAt)}`}
          onBack={onBack}
        />
        <div className="flex items-center gap-2">
          {parsedTitle.category && (
            <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${categoryBadgeClass(parsedTitle.category)}`}>
              {categoryLabel(parsedTitle.category)}
            </span>
          )}
          <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={copyLink}>
            Copy link
          </Button>
        </div>
      </div>

      <div className={`grid items-start gap-5 ${isFaqPost ? '' : 'lg:grid-cols-[minmax(0,1fr)_360px]'}`}>
        <div className="space-y-4">
          {/* Original post card */}
          <article className="card relative overflow-hidden p-6">
            {!isFaqPost && (
              <>
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-gold via-brand-gold/50 to-transparent"
                  aria-hidden="true"
                />
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-3.5">
                  <div className="flex items-center gap-3">
                    <Avatar avatar={post.userAvatar} className="h-10 w-10 rounded-full" />
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-brand-text">{post.userName}</p>
                        {post.userName === 'Admin' && (
                          <Badge variant="secondary" className="border border-brand-gold/35 bg-brand-gold/15 text-[10px] font-semibold uppercase tracking-wider text-brand-gold-text">
                            Official Thread
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-brand-text-muted">{new Date(post.createdAt).toLocaleString()}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="bg-brand-well px-2.5 text-[11px] font-medium text-brand-text-muted">
                    {comments.length} {comments.length === 1 ? 'reply' : 'replies'}
                  </Badge>
                </div>
              </>
            )}

            {renderPostContent()}

            {!isFaqPost && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-4">
                <VoteControls
                  score={postVoteScore}
                  userVote={postUserVote}
                  onVote={v => onVoteOnPost(post.id, v)}
                />
                <span className="text-xs text-brand-text-muted">
                  {comments.length} {comments.length === 1 ? 'reply' : 'replies'}
                </span>
              </div>
            )}
          </article>

          {/* Replies section */}
          {!isFaqPost && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
                <h2 className="text-sm font-semibold text-brand-text">
                  {sortedComments.length === 1 ? '1 reply' : `${sortedComments.length} replies`}
                </h2>
                {sortedComments.length > 1 && (
                  <ToggleGroup type="single" value={String(commentSort)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
                    {([['top', 'Top'], ['newest', 'Newest'], ['oldest', 'Oldest']] as const).map(([k, lbl]) => (
                      <ToggleGroupItem value={String(k)}
                       
                        key={k}
                       
                        onClick={() => setCommentSort(k)}
                        className="rounded-full px-2.5 py-0.5"
                      >
                        {lbl}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
              </div>

              {sortedComments.length === 0 ? (
                <Empty className="card border-dashed">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><MessagesSquare /></EmptyMedia>
                    <EmptyTitle>{isSharePlanPost ? 'No shared courses yet' : 'No replies yet'}</EmptyTitle>
                    <EmptyDescription>{isSharePlanPost
                      ? 'Pick one of your favorite courses on the right to share its curriculum with other learners.'
                      : 'Be the first to share a suggestion, vote on ideas, or kick off the discussion on the right.'}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="space-y-3">
                  {sortedComments.map(c => (
                    <CommentCard
                      key={c.id}
                      comment={c}
                      user={user}
                      isOp={c.userId === post.userId}
                      isTopReply={c.id === topCommentId}
                      onVote={onVoteOnComment}
                      onQuote={handleQuote}
                      onCreatePlan={onCreatePlan}
                      onCopyCourse={onCopyCourse}
                      isSharePlanPost={isSharePlanPost}
                      onSetPlanOfTheWeek={onSetPlanOfTheWeek}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {!isFaqPost && (
          <Panel title={isSharePlanPost ? 'Share a plan' : 'Add a reply'} className="order-first lg:sticky lg:top-4 lg:order-none">
            {renderCommentForm()}
          </Panel>
        )}
      </div>
    </div>
  );
};
