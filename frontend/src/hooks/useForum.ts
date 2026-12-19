import { useEffect, useRef, useState } from 'react';
import { AppUser, ForumComment, ForumPost, LearningPlan } from '../types';
import * as db from '../services/db';
import { summarizeLearningPlan } from '../services/aiService';
import { SHARE_PLAN_POST_ID } from '../constants';
import { attempt } from '../lib/attempt';
import { applyVote } from '../lib/votes';

export const useForum = (user: AppUser | null, plans: LearningPlan[], active = true) => {
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [post, setPost] = useState<ForumPost | null>(null);
  const [comments, setComments] = useState<ForumComment[]>([]);
  const [missing, setMissing] = useState<string | null>(null);
  const openId = useRef<string | null>(null);
  const loadedFor = useRef<string | null>(null);
  const latestUser = useRef(user?.id);
  latestUser.current = user?.id;

  const refresh = () => {
    const owner = latestUser.current;
    if (!owner) return Promise.resolve();
    loadedFor.current = owner;
    return db.getForumPosts()
      .then(list => { if (latestUser.current === owner) setPosts(list); })
      .catch(error => {
        if (loadedFor.current === owner) loadedFor.current = null;
        console.error('Loading the forum failed', error);
      });
  };
  const loadComments = async (postId: string) => {
    const fresh = await db.getCommentsForPost(postId);
    if (openId.current === postId) setComments(fresh); // ignore answers for a post that was closed
  };

  useEffect(() => {
    if (!user) {
      loadedFor.current = null;
      openId.current = null;
      setPosts([]);
      setPost(null);
      setComments([]);
      setMissing(null);
      return;
    }
    if (loadedFor.current && loadedFor.current !== user.id) {
      loadedFor.current = null;
      openId.current = null;
      setPosts([]);
      setPost(null);
      setComments([]);
      setMissing(null);
    }
    if (active && loadedFor.current !== user.id) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, active]);

  const open = async (postId: string) => {
    openId.current = postId;
    setMissing(null);
    setComments([]);
    setPost(prev => (prev?.id === postId ? prev : posts.find(p => p.id === postId) || null));
    try {
      const fresh = await db.getForumPost(postId);
      if (openId.current !== postId) return;
      if (!fresh) { setMissing(postId); return; }
      setPost(fresh);
      await loadComments(postId);
    } catch (error) {
      console.error('Loading the post failed', error);
      if (openId.current === postId && !posts.some(p => p.id === postId)) setMissing(postId);
    }
  };
  const close = () => { openId.current = null; };

  const addPost = (title: string, content: string) => attempt('Posting', async () => {
    await db.addForumPost({ userId: user!.id, userName: user!.name, userAvatar: user!.avatar, title, content });
    await refresh();
  });

  const addComment = async (content: string, sharedPlanId?: string): Promise<boolean> => {
    if (!user || !post) return false;
    const target = post;
    return attempt('Posting the comment', async () => {
      const shared = target.id === SHARE_PLAN_POST_ID ? plans.find(p => p.id === sharedPlanId) : undefined;
      await db.addCommentToPost({
        postId: target.id, userId: user.id, userName: user.name, userAvatar: user.avatar, content,
        ...(shared ? { sharedPlanTitle: shared.title, sharedPlanTopic: shared.topic, sharedPlanDescription: await summarizeLearningPlan(shared, user.model), sharedPlanId: shared.id } : {}),
      });
      await loadComments(target.id);
      const fresh = await db.getForumPost(target.id);
      if (fresh && openId.current === target.id) setPost(fresh);
      await refresh();
    });
  };

  const votePost = async (id: string, vote: 'up' | 'down') => {
    if (!user) return;
    setPosts(prev => prev.map(p => (p.id === id ? applyVote(p, user.id, vote) : p)));
    setPost(prev => (prev?.id === id ? applyVote(prev, user.id, vote) : prev));
    try {
      await db.handleVote('forumPosts', id, user.id, vote);
    } catch (error) {
      console.error('Vote failed', error);
      refresh();
      const fresh = await db.getForumPost(id).catch(() => null);
      if (fresh) setPost(prev => (prev?.id === id ? fresh : prev));
    }
  };

  const voteComment = async (id: string, vote: 'up' | 'down') => {
    if (!user || !post) return;
    setComments(prev => prev.map(c => (c.id === id ? applyVote(c, user.id, vote) : c)));
    try {
      await db.handleVote('forumComments', id, user.id, vote);
    } catch (error) {
      console.error('Vote failed', error);
      loadComments(post.id).catch(() => undefined);
    }
  };

  const featurePlan = async (commentId: string) => {
    if (!user?.isAdmin || !post) return;
    await attempt('Featuring the plan', async () => { await db.setPlanOfTheWeek(commentId); await loadComments(post.id); });
  };

  return { posts, post, comments, missing, open, close, addPost, addComment, votePost, voteComment, featurePlan };
};
export type Forum = ReturnType<typeof useForum>;
