import React, { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppUser } from '../types';
import { ForumPostView } from '../components/ForumPostView';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Forum } from '../hooks/useForum';
import { Learning } from '../hooks/useLearning';
import { paths } from '../lib/paths';
import { Notice } from './Notice';

export const ForumPostPage: React.FC<{ user: AppUser; forum: Forum; learning: Learning }> = ({ user, forum, learning }) => {
  const { postId = '' } = useParams();
  const navigate = useNavigate();
  const { open, close } = forum;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { open(postId); return close; }, [postId]);
  if (forum.missing === postId) return <Notice title="Post not found" text="It may have been deleted." />;
  if (forum.post?.id !== postId) return <div className="page"><LoadingSpinner /></div>;
  return <ForumPostView key={postId} user={user} post={forum.post} comments={forum.comments} learningPlans={learning.plans} onAddComment={forum.addComment} onVoteOnPost={forum.votePost} onVoteOnComment={forum.voteComment} onCreatePlan={learning.setUpPlan} onCopyCourse={learning.copySharedCourse} onBack={() => navigate(paths.forum)} onSetPlanOfTheWeek={forum.featurePlan} />;
};
