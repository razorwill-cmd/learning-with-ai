import { useLocation } from 'react-router-dom';
import type { Forum } from '../hooks/useForum';
import { CommunityActions } from './CommunityActions';
import React, { useState, useMemo, useRef } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { PageHeader, Panel } from './Page';
import { ForumPost, ForumComment, AppUser } from '../types';
import { Avatar } from './Avatar';
import { renderMarkdown } from '../lib/markdown';
import { ArrowUpIcon } from './icons/ArrowUpIcon';
import { ArrowDownIcon } from './icons/ArrowDownIcon';
import { StarIcon } from './icons/StarIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { notify } from './Toast';
import { SharedCourseAction } from './SharedCourseAction';
import { parseForumTitle, categoryBadgeClass, categoryLabel, relativeTime } from './ForumView';
import { Button } from '@/src/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/src/components/ui/empty';
import { MessagesSquare } from 'lucide-react';

interface ForumPostViewProps {
  forum: Forum;
  user: AppUser;
  post: ForumPost;
  comments: ForumComment[];
  onAddComment: (content: string) => Promise<boolean>;
  onVoteOnPost: (postId: string, voteType: 'up' | 'down') => void;
  onVoteOnComment: (commentId: string, voteType: 'up' | 'down') => void;
  onBack: () => void;
  onCreatePlan: (topic: string) => void;
  onCopyCourse: (token: string) => Promise<void>;
}

type CommentSort = 'top' | 'newest' | 'oldest';

export const VoteControls: React.FC<{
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
      aria-pressed={userVote === 'up'}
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
      aria-pressed={userVote === 'down'}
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
}> = ({ comment, user, isOp, isTopReply, onVote, onQuote, onCreatePlan, onCopyCourse }) => {
  const { hash, key } = useLocation();
  const linked = hash.slice(1) === comment.id;
  const box = useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!linked) return;
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'center' });
  }, [linked, key]);
  const voteScore = (comment.upvotes || 0) - (comment.downvotes || 0);
  const userVote = comment.userVotes?.[user.id];

  return (
    <div ref={box} tabIndex={-1} className={`flex items-start gap-3 rounded-xl ${linked ? 'ring-2 ring-primary' : ''}`}>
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
            {comment.content && (
              <button
                type="button"
                onClick={() => onQuote(comment)}
                className="rounded-full px-2.5 py-1 text-xs text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
              >
                Quote reply
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
};

export const ForumPostView: React.FC<ForumPostViewProps> = ({
  forum,
  user,
  post,
  comments,
  onAddComment,
  onVoteOnPost,
  onVoteOnComment,
  onBack,
  onCreatePlan,
  onCopyCourse,
}) => {
  const [newComment, setNewComment] = useState('');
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
    if (newComment.trim()) {
      if (await onAddComment(newComment.trim())) {
        setNewComment('');
        setReplyPreview(false);
      }
    }
    setIsPosting(false);
  };

  const renderCommentForm = () => {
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
              placeholder="Write a reply or mention @username…"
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
        <div className="flex flex-wrap items-center gap-2">
          <CommunityActions forum={forum} id={post.id} />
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

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {/* Original post card */}
          <article className="card relative overflow-hidden p-6">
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
                    {post.userId === 'system' && (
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

            <div className="prose max-w-none text-[15px] leading-relaxed" dangerouslySetInnerHTML={{ __html: renderMarkdown(post.content || '') }} />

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
          </article>

          {/* Replies section */}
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
                <EmptyTitle>No replies yet</EmptyTitle>
                <EmptyDescription>Be the first to kick off the discussion.</EmptyDescription>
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
                />
              ))}
            </div>
          )}
        </div>

        <Panel title="Add a reply" className="order-first lg:sticky lg:top-4 lg:order-none">
          {renderCommentForm()}
        </Panel>
      </div>
    </div>
  );
};
