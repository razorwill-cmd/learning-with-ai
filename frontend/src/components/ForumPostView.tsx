
import React, { useState, useMemo } from 'react';
import { PageHeader, Panel } from './Page';
import { ForumPost, ForumComment, AppUser, LearningPlan } from '../types';
import { Avatar } from './Avatar';
import { FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { renderMarkdown } from '../lib/markdown';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { ArrowUpIcon } from './icons/ArrowUpIcon';
import { ArrowDownIcon } from './icons/ArrowDownIcon';
import { ShareIcon } from './icons/ShareIcon';
import { StarIcon } from './icons/StarIcon';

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
    onSetPlanOfTheWeek: (commentId: string) => void;
}

const VoteControls: React.FC<{
    score: number;
    userVote?: 'up' | 'down';
    onVote: (voteType: 'up' | 'down') => void;
}> = ({ score, userVote, onVote }) => {
    return (
        <div className="flex items-center gap-2">
            <button 
                onClick={() => onVote('up')}
                className={`p-1 rounded-full transition-colors ${userVote === 'up' ? 'bg-brand-gold/20 text-brand-gold-text' : 'text-brand-text-muted hover:bg-brand-surface-light'}`}
                aria-label="Upvote"
            >
                <ArrowUpIcon className="w-4 h-4" />
            </button>
            <span className="text-sm min-w-[20px] text-center text-brand-text">{score}</span>
            <button 
                onClick={() => onVote('down')}
                className={`p-1 rounded-full transition-colors ${userVote === 'down' ? 'bg-brand-bad/20 text-brand-bad' : 'text-brand-text-muted hover:bg-brand-surface-light'}`}
                aria-label="Downvote"
            >
                <ArrowDownIcon className="w-4 h-4" />
            </button>
        </div>
    );
};


const CommentCard: React.FC<{ 
    comment: ForumComment; 
    user: AppUser;
    onVote: (commentId: string, voteType: 'up' | 'down') => void;
    onCreatePlan: (topic: string) => void;
    isSharePlanPost: boolean;
    onSetPlanOfTheWeek: (commentId: string) => void;
}> = ({ comment, user, onVote, onCreatePlan, isSharePlanPost, onSetPlanOfTheWeek }) => {
    const voteScore = (comment.upvotes || 0) - (comment.downvotes || 0);
    const userVote = comment.userVotes?.[user.id];
    
    return (
        <div className="flex items-start gap-3">
            <Avatar avatar={comment.userAvatar} className="w-8 h-8 rounded-full flex-shrink-0 mt-1" />
            <div className="card min-w-0 flex-1 p-4">
                <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-sm text-brand-text">{comment.userName}</span>
                    <span className="text-xs text-brand-text-muted">{new Date(comment.createdAt).toLocaleString()}</span>
                </div>
                {comment.content && <p className="text-brand-text-muted mt-2 whitespace-pre-wrap break-words">{comment.content}</p>}
                
                {comment.sharedPlanTitle && comment.sharedPlanDescription && (
                    <div className="inset-card mt-3">
                        <h4 className="font-medium">{comment.sharedPlanTitle}</h4>
                        <p className="text-sm text-brand-text-muted mt-1">{comment.sharedPlanDescription}</p>
                        {comment.sharedPlanTopic && (
                            <div className="mt-3">
                                <button
                                    onClick={() => onCreatePlan(comment.sharedPlanTopic!)}
                                    className="btn-quiet px-4 py-1.5"
                                >
                                    Build this plan
                                </button>
                            </div>
                        )}
                    </div>
                )}

                <div className="mt-2 flex items-center justify-between">
                    <VoteControls 
                        score={voteScore}
                        userVote={userVote}
                        onVote={(voteType) => onVote(comment.id, voteType)}
                    />
                     {isSharePlanPost && user.isAdmin && comment.sharedPlanTitle && (
                        <button
                            onClick={() => onSetPlanOfTheWeek(comment.id)}
                            disabled={comment.isPlanOfTheWeek}
                            className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-full transition-colors disabled:cursor-not-allowed
                                    bg-brand-gold/10 text-brand-gold-text hover:bg-brand-gold/20
                                    disabled:bg-brand-good/20 disabled:text-brand-good"
                        >
                            <StarIcon className="w-4 h-4" />
                            {comment.isPlanOfTheWeek ? 'Featured' : 'Feature'}
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}

export const ForumPostView: React.FC<ForumPostViewProps> = ({ user, post, comments, learningPlans, onAddComment, onVoteOnPost, onVoteOnComment, onBack, onCreatePlan, onSetPlanOfTheWeek }) => {
    const [newComment, setNewComment] = useState('');
    const [selectedPlanId, setSelectedPlanId] = useState('');
    const [openAccordion, setOpenAccordion] = useState<number | null>(0);

    const sortedComments = useMemo(() => {
        return [...comments].sort((a, b) => {
            const scoreA = (a.upvotes || 0) - (a.downvotes || 0);
            const scoreB = (b.upvotes || 0) - (b.downvotes || 0);
            if (scoreA !== scoreB) return scoreB - scoreA;
            return b.createdAt - a.createdAt;
        });
    }, [comments]);

    const isFaqPost = post.id === FAQ_POST_ID;
    const isSharePlanPost = post.id === SHARE_PLAN_POST_ID;

    const faqItems = useMemo(() => {
        if (isFaqPost) {
            try {
                const parsed = JSON.parse(post.content);
                if (parsed.faqs && Array.isArray(parsed.faqs)) {
                    return parsed.faqs as { question: string; answer: string }[];
                }
            } catch (e) {
                console.error("Failed to parse FAQ content JSON", e);
            }
        }
        return [];
    }, [isFaqPost, post.content]);
    
    const toggleAccordion = (index: number) => {
        setOpenAccordion(openAccordion === index ? null : index);
    };

    const [isPosting, setIsPosting] = useState(false);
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
        } else {
            if (newComment.trim()) {
                if (await onAddComment(newComment.trim())) setNewComment('');
            }
        }
        setIsPosting(false);
    };

    const renderPostContent = () => {
        if (isFaqPost) {
            return (
                <div className="space-y-2">
                    {faqItems.map((item, index) => (
                        <div key={index} className="border-b border-brand-border last:border-b-0">
                            <button
                                onClick={() => toggleAccordion(index)}
                                className="w-full flex justify-between items-center text-left py-4 px-2 hover:bg-brand-surface-light rounded-md transition-colors"
                                aria-expanded={openAccordion === index}
                            >
                                <h3 className="text-lg font-semibold">{item.question}</h3>
                                <ChevronDownIcon className={`w-5 h-5 text-brand-text-muted transform transition-transform ${openAccordion === index ? 'rotate-180' : ''}`} />
                            </button>
                            {openAccordion === index && (
                                <div className="px-2 pb-4">
                                    <div
                                        className="prose max-w-none"
                                        dangerouslySetInnerHTML={{ __html: renderMarkdown(item.answer) }}
                                    ></div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            );
        }

        const htmlContent = renderMarkdown(post.content || '');
        return (
             <div 
                className="prose max-w-none"
                dangerouslySetInnerHTML={{ __html: htmlContent as string }} 
            />
        );
    };
    
    const renderCommentForm = () => {
        if (isSharePlanPost) {
            return (
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label htmlFor="plan-select" className="block text-sm font-medium text-brand-text-muted mb-1">Select a plan to share</label>
                        <select
                            id="plan-select"
                            value={selectedPlanId}
                            onChange={(e) => setSelectedPlanId(e.target.value)}
                            className="field-sm"
                            required
                        >
                            <option value="" disabled>Choose a plan...</option>
                            {learningPlans.map(plan => (
                                <option key={plan.id} value={plan.id}>{plan.title}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="new-comment" className="sr-only">Add a comment (optional)</label>
                        <textarea
                            id="new-comment"
                            value={newComment}
                            onChange={(e) => setNewComment(e.target.value)}
                            placeholder="Add a comment about your plan... (optional)"
                            className="field-sm"
                            rows={2}
                        />
                    </div>
                    <div className="flex justify-end">
                        <button
                            type="submit"
                            disabled={!selectedPlanId || isPosting}
                            className="btn-primary w-full"
                        >
                            <ShareIcon className="w-5 h-5" />
                            Share plan
                        </button>
                    </div>
                </form>
            )
        }
        
        return (
             <form onSubmit={handleSubmit}>
                <label htmlFor="new-comment" className="sr-only">Comment</label>
                <textarea
                    id="new-comment"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Share your thoughts..."
                    className="field-sm"
                    rows={3}
                    required
                />
                <div className="flex justify-end mt-3">
                    <button
                        type="submit"
                        disabled={!newComment.trim() || isPosting}
                        className="btn-primary w-full"
                    >
                        Post comment
                    </button>
                </div>
            </form>
        )
    }

    const postVoteScore = (post.upvotes || 0) - (post.downvotes || 0);
    const postUserVote = post.userVotes?.[user.id];

    return (
        <div className="page">
            <PageHeader title={post.title} intro={`${post.userName}, ${new Date(post.createdAt).toLocaleDateString()}`} onBack={onBack} />
            <div className={`grid items-start gap-4 ${isFaqPost ? '' : 'lg:grid-cols-[minmax(0,1fr)_380px]'}`}>
                <div className="space-y-4">
                    <article className="card p-6">{renderPostContent()}{!isFaqPost && <div className="mt-5"><VoteControls score={postVoteScore} userVote={postUserVote} onVote={v => onVoteOnPost(post.id, v)} /></div>}</article>
                    {!isFaqPost && <>
                        <h2 className="px-1 text-sm text-brand-text-muted">{sortedComments.length === 1 ? '1 comment' : `${sortedComments.length} comments`}</h2>
                        {sortedComments.length === 0 && <div className="card p-8 text-center text-brand-text-muted">Be the first to comment.</div>}
                        {sortedComments.map(c => <CommentCard key={c.id} comment={c} user={user} onVote={onVoteOnComment} onCreatePlan={onCreatePlan} isSharePlanPost={isSharePlanPost} onSetPlanOfTheWeek={onSetPlanOfTheWeek} />)}
                    </>}
                </div>
                {!isFaqPost && <Panel title={isSharePlanPost ? 'Share a plan' : 'Add a comment'} className="order-first lg:sticky lg:top-0 lg:order-none">{renderCommentForm()}</Panel>}
            </div>
        </div>
    );
};
