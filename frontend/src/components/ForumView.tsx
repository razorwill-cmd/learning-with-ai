
import React, { useState, useMemo } from 'react';
import { PageHeader, Panel } from './Page';
import { ForumPost, AppUser } from '../types';
import { PlusIcon } from './icons/PlusIcon';
import { Avatar } from './Avatar';
import { PinIcon } from './icons/PinIcon';
import { REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { ArrowUpIcon } from './icons/ArrowUpIcon';
import { ChatBubbleOvalLeftEllipsisIcon } from './icons/ChatBubbleOvalLeftEllipsisIcon';

interface ForumViewProps {
    user: AppUser;
    posts: ForumPost[];
    onAddPost: (title: string, content: string) => Promise<boolean>;
    onViewPost: (post: ForumPost) => void;
    onBack: () => void;
}

const PostCard: React.FC<{ post: ForumPost; onViewPost: (post: ForumPost) => void; isPinned: boolean }> = ({ post, onViewPost, isPinned }) => (
    <button onClick={() => onViewPost(post)} className="card flex w-full items-center gap-4 p-4 text-left transition hover:border-brand-gold">
        <Avatar avatar={post.userAvatar} className="h-10 w-10 flex-shrink-0" />
        <span className="min-w-0 flex-1"><span className="block break-words font-medium leading-snug">{post.title}</span><span className="mt-0.5 block text-sm text-brand-text-muted">{post.userName}, {new Date(post.createdAt).toLocaleDateString()}</span></span>
        <span className="flex flex-shrink-0 items-center gap-2 text-sm text-brand-text-muted">
            {isPinned && <PinIcon className="h-4 w-4" />}
            <span className="chip"><ArrowUpIcon className="h-3 w-3" />{(post.upvotes || 0) - (post.downvotes || 0)}</span>
            <span className="chip"><ChatBubbleOvalLeftEllipsisIcon className="h-3.5 w-3.5" />{post.commentCount || 0}</span>
        </span>
    </button>
);

export const ForumView: React.FC<ForumViewProps> = ({ user, posts, onAddPost, onViewPost, onBack }) => {
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');

    const { pinnedPosts, regularPosts } = useMemo(() => {
        const pinned: ForumPost[] = [];
        const regular: ForumPost[] = [];
        const pinnedIds = [REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID];
        
        for (const post of posts) {
            if (pinnedIds.includes(post.id)) {
                pinned.push(post);
            } else {
                regular.push(post);
            }
        }
        
        pinned.sort((a, b) => pinnedIds.indexOf(a.id) - pinnedIds.indexOf(b.id));
        regular.sort((a, b) => b.createdAt - a.createdAt);
        
        return { pinnedPosts: pinned, regularPosts: regular };
    }, [posts]);
    
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (title.trim() && content.trim()) {
            if (!(await onAddPost(title.trim(), content.trim()))) return;
            setTitle('');
            setContent('');
        }
    };

    return (
        <div className="page">
            <PageHeader title="Forum" intro="Ask questions and share ideas with other learners." onBack={onBack} />
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
                <div className="space-y-3">
                    {regularPosts.map(post => <PostCard key={post.id} post={post} onViewPost={onViewPost} isPinned={false} />)}
                    {regularPosts.length === 0 && <div className="card p-8 text-center"><p className="text-lg font-medium">No posts yet</p><p className="mt-1 text-brand-text-muted">Start the first conversation.</p></div>}
                    <h2 className="px-1 pt-3 text-sm text-brand-text-muted">Pinned</h2>
                    {pinnedPosts.map(post => <PostCard key={post.id} post={post} onViewPost={onViewPost} isPinned={true} />)}
                </div>
                <Panel title="New post" className="order-first lg:sticky lg:top-0 lg:order-none">
                    <form onSubmit={handleSubmit} className="space-y-3">
                        <label htmlFor="post-title" className="sr-only">Title</label><input id="post-title" className="field-sm" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" required />
                        <label htmlFor="post-content" className="sr-only">Text</label><textarea id="post-content" className="field-sm" rows={6} value={content} onChange={e => setContent(e.target.value)} placeholder="What's on your mind?" required />
                        <button type="submit" disabled={!title.trim() || !content.trim()} className="btn-primary w-full"><PlusIcon className="h-4 w-4" />Post</button>
                    </form>
                </Panel>
            </div>
        </div>
    );
};
