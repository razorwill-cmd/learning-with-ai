import { emptyHub, emptyMark, type Mark } from '../lib/communityHub';
import { useEffect, useRef, useState } from 'react';
import { AppUser, ForumComment, ForumPost, LearningPlan, RequestInfo, RequestStatus } from '../types';
import * as db from '../services/db';
import { REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { attempt } from '../lib/attempt';
import { notify } from '../components/Toast';
import { applyVote } from '../lib/votes';

export const useForum = (user: AppUser | null, plans: LearningPlan[], active = true) => {
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [post, setPost] = useState<ForumPost | null>(null);
  const [comments, setComments] = useState<ForumComment[]>([]);
  const [commentState, setCommentState] = useState<'loading' | 'ready' | 'error'>('loading');
  const commentVersion = useRef(0);
  const [missing, setMissing] = useState<string | null>(null);
  const openId = useRef<string | null>(null);
  const loadedFor = useRef<string | null>(null);
  const latestUser = useRef(user?.id);
  latestUser.current = user?.id;

  const [hub, setHub] = useState(emptyHub);
  const [hubError, setHubError] = useState(false);
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const listVersion = useRef(0);
  const marksVersion = useRef(0);
  const refresh = async () => {
    const owner = latestUser.current;
    if (!owner) return;
    loadedFor.current = owner;
    const version = ++listVersion.current;
    const marks = marksVersion.current;
    const current = () => latestUser.current === owner && listVersion.current === version;
    await Promise.all([
      db.getForumPosts().then(list => {
        if (current()) { setPosts(list); setListState('ready'); }
      }).catch(() => {
        if (current()) { loadedFor.current = null; setListState('error'); }
      }),
      db.getForumHub().then(data => {
        if (!current()) return;
        setHub(prev => marks === marksVersion.current ? data : { ...data, marks: prev.marks });
        setHubError(false);
      }).catch(() => { if (current()) setHubError(true); }),
    ]);
  };

  const setMark = (id: string, key: keyof Mark, value: boolean) => attempt('Updating discussion', async () => {
    const owner = latestUser.current;
    await db.setForumMark(id, key, value);
    if (latestUser.current !== owner) return;
    marksVersion.current++;
    setHub(prev => ({ ...prev, marks: { ...prev.marks, [id]: { ...(prev.marks[id] || emptyMark), [key]: value } } }));
  });
  const loadComments = async (postId: string) => {
    const version = ++commentVersion.current;
    try {
      const fresh = await db.getCommentsForPost(postId);
      if (openId.current !== postId || version !== commentVersion.current) return;
      setComments(fresh);
      setCommentState('ready');
    } catch (error) {
      if (openId.current === postId && version === commentVersion.current) setCommentState('error');
      throw error;
    }
  };

  useEffect(() => {
    if (!user || loadedFor.current !== user.id) {
      setHub(emptyHub);
      setListState('loading');
      setHubError(false);
    }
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
    if (!active) return;
    void refresh();
    let timer: number | undefined;
    let dirty = false;
    const changed = (event: Event) => {
      const target = (event as CustomEvent<string>).detail;
      if (target === openId.current || !target) dirty = true;
      if (timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        void refresh();
        if (dirty && openId.current) void loadComments(openId.current).catch(() => undefined);
        dirty = false;
      }, 350);
    };
    window.addEventListener('lwa:forum-change', changed);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('lwa:forum-change', changed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, active]);

  const open = async (postId: string) => {
    openId.current = postId;
    commentVersion.current++;
    setCommentState('loading');
    setMissing(null);
    setComments([]);
    setPost(prev => (prev?.id === postId ? prev : posts.find(p => p.id === postId) || null));
    try {
      const fresh = await db.getForumPost(postId);
      if (openId.current !== postId) return;
      if (!fresh) { setMissing(postId); return; }
      setPost(fresh);
      await loadComments(postId).catch(error => console.error('Loading replies failed', error));
    } catch (error) {
      if (openId.current === postId) setCommentState('error');
      console.error('Loading the post failed', error);
      if (openId.current === postId && !posts.some(p => p.id === postId)) setMissing(postId);
    }
  };
  const close = () => { openId.current = null; };

  const addPost = (title: string, content: string) => attempt('Posting', async () => {
    await db.addForumPost({ userId: user!.id, userName: user!.name, userAvatar: user!.avatar, title, content });
    await refresh();
  });

  const addComment = async (content: string, share?: { planId: string; copy: boolean; description: string }): Promise<boolean> => {
    if (!user || !post) return false;
    const target = post;
    return attempt('Posting the comment', async () => {
      const shared = target.id === SHARE_PLAN_POST_ID ? plans.find(p => p.id === share?.planId) : undefined;
      if (target.id === SHARE_PLAN_POST_ID && (!shared || (share?.copy && shared.ownerId !== user.id))) {
        throw new Error('This course is no longer available to share. Please choose another.');
      }
      await db.addCommentToPost({
        postId: target.id, userId: user.id, userName: user.name, userAvatar: user.avatar, content,
        ...(shared && share ? {
          sharedPlanTitle: shared.title, sharedPlanTopic: shared.topic || shared.title,
          sharedPlanDescription: share.description, sharedPlanId: share.copy ? shared.id : undefined,
        } : {}),
      });
      if (shared) {
        // A failed refresh after a successful share must not invite a duplicate post.
        await refreshGallery();
        void refresh();
        return;
      }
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
      notify('Your vote could not be saved. Please try again.', 'error');
      loadComments(post.id).catch(() => undefined);
    }
  };

  const refreshRequests = async () => {
    if (openId.current !== REQUEST_MODULE_POST_ID) return;
    // A successful write followed by a failed refresh must not invite a duplicate submission.
    await loadComments(REQUEST_MODULE_POST_ID).catch(() => undefined);
  };

  const submitRequest = async (content: string, requestInfo: RequestInfo) => {
    if (!user || post?.id !== REQUEST_MODULE_POST_ID) return false;
    return attempt('Posting your suggestion', async () => {
      await db.addCommentToPost({ postId: REQUEST_MODULE_POST_ID, userId: user.id, userName: user.name, userAvatar: user.avatar, content, requestInfo });
      await refreshRequests();
      void refresh();
    });
  };

  const updateRequest = (id: string, status: RequestStatus, response: string) =>
    attempt('Updating this request', async () => {
      await db.updateFeatureRequest(id, status, response);
      await refreshRequests();
    });

  const refreshGallery = async () => {
    if (openId.current === SHARE_PLAN_POST_ID) await loadComments(SHARE_PLAN_POST_ID).catch(() => undefined);
  };

  const featurePlan = async (commentId: string, featured: boolean) => {
    if (!user?.isAdmin || post?.id !== SHARE_PLAN_POST_ID) return false;
    return attempt('Updating the featured plan', async () => {
      await db.setPlanOfTheWeek(commentId, featured);
      void refresh();
      await refreshGallery();
    });
  };

  return { posts, post, comments, hub, hubError, listState, refresh, setMark, commentState, submitRequest, updateRequest, refreshRequests, missing, open, close, addPost, addComment, votePost, voteComment, featurePlan, refreshGallery };
};
export type Forum = ReturnType<typeof useForum>;
