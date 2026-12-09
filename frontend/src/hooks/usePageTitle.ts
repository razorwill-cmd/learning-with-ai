import { useEffect, useSyncExternalStore } from 'react';
import { ForumPost, LearningPlan, Lesson } from '../types';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';

const NAMES: Record<string, string> = {
  [paths.home]: 'Dashboard', '/start': 'New course', [paths.review]: 'Review', [paths.inbox]: 'Inbox', [paths.notes]: 'Notes', [paths.planner]: 'Study planner',
  [paths.podcasts]: 'Podcasts', [paths.scormCourses]: 'SCORM Courses', [paths.projects]: 'Projects', [paths.analytics]: 'Analytics', [paths.knowledgeMap]: 'Knowledge map',
  [paths.weakSpots]: 'Weak spots', [paths.forum]: 'Forum', [paths.liveChat]: 'Live Meet', [paths.tutor]: 'Tutor',
  [paths.invitations]: 'Invitations', [paths.profile]: 'Profile', [paths.settings]: 'Settings', [paths.admin]: 'Admin',
  [paths.issueTranscript]: 'Transcript', [paths.setup]: 'Add your Claude key', [paths.sample]: 'Sample course', [paths.helpDesk]: 'Help desk',
};

// A module's own pages (quiz, results, project), named after the module: "Quiz: Ownership and Borrowing".
const MODULE_PAGES: Record<string, string> = { quiz: 'Quiz', results: 'Quiz results', project: 'Project' };
export const modulePageName = (pathname: string, plan: LearningPlan | null): string | undefined => {
  if (/^\/plans\/[^/]+\/book$/.test(pathname)) return 'Course book';
  if (/^\/plans\/[^/]+\/certificate$/.test(pathname)) return 'Certificate';
  const m = pathname.match(/^\/plans\/[^/]+\/modules\/([^/]+)\/(quiz|results|project)$/);
  const module = m && plan?.modules.find(x => x.id === m[1]);
  return module ? `${MODULE_PAGES[m![2]]}: ${module.title}` : undefined;
};

// The name of the page at this address, for the browser tab and the top bar.
export const pageName = (pathname: string, plan: LearningPlan | null, lesson: Lesson | null, post: ForumPost | null): string | undefined =>
  lesson?.title || modulePageName(pathname, plan) || (pathname.startsWith('/plans/') && plan ? shortTitle(plan.title) : pathname.startsWith('/forum/') ? post?.title : pathname.startsWith('/inbox/') ? 'Inbox' : pathname.startsWith('/new/') ? 'New course' : pathname.startsWith('/help-desk/') ? 'Your report' : NAMES[pathname]);

// The app's name after the page's in the tab: Learning with AI, or the name an admin set in Branding (white label).
const DEFAULT_APP_NAME = 'Learning with AI';
let appName = DEFAULT_APP_NAME;
const appNameListeners = new Set<() => void>();
export const setAppName = (name?: string): void => {
  const next = name?.trim() || DEFAULT_APP_NAME;
  if (next === appName) return;
  appName = next;
  appNameListeners.forEach(l => l());
};
const onAppName = (l: () => void) => {
  appNameListeners.add(l);
  return () => { appNameListeners.delete(l); };
};

export const usePageTitle = (pathname: string, plan: LearningPlan | null, lesson: Lesson | null, post: ForumPost | null) => {
  const name = pageName(pathname, plan, lesson, post);
  const app = useSyncExternalStore(onAppName, () => appName);
  useEffect(() => { document.title = name ? `${name} · ${app}` : app; }, [name, app]);
};
