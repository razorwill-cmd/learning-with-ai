import { useEffect } from 'react';
import { ForumPost, LearningPlan, Lesson } from '../types';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';

const NAMES: Record<string, string> = {
  [paths.home]: 'Dashboard', '/start': 'New course', [paths.review]: 'Review', [paths.notes]: 'Notes', [paths.forum]: 'Forum', [paths.liveChat]: 'Live chat', [paths.tutor]: 'Tutor',
  [paths.invitations]: 'Invitations', [paths.profile]: 'Profile', [paths.settings]: 'Settings', [paths.admin]: 'Admin', [paths.issueTranscript]: 'Transcript', [paths.setup]: 'Finish setting up', [paths.sample]: 'Sample course',
};

// The name of the page at this address, for the browser tab and the top bar.
export const pageName = (pathname: string, plan: LearningPlan | null, lesson: Lesson | null, post: ForumPost | null): string | undefined =>
  lesson?.title || (pathname.startsWith('/plans/') && plan ? shortTitle(plan.title) : pathname.startsWith('/forum/') ? post?.title : pathname.startsWith('/new/') ? 'New course' : NAMES[pathname]);

export const usePageTitle = (pathname: string, plan: LearningPlan | null, lesson: Lesson | null, post: ForumPost | null) => {
  const name = pageName(pathname, plan, lesson, post);
  useEffect(() => { document.title = name ? `${name} · Learning with AI` : 'Learning with AI'; }, [name]);
};
