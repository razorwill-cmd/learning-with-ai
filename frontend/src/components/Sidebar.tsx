

import React, { useMemo } from 'react';
import { LearningPlan, ForumPost, AppUser } from '../types';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { HomeIcon } from './icons/HomeIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { planStatus } from '../lib/progress';
import { XIcon } from './icons/XIcon';
import { MyPlansModule } from './MyPlansModule';
import { DocumentTextIcon } from './icons/DocumentTextIcon';
import { UsersIcon } from './icons/UsersIcon';
import { QuestionMarkCircleIcon } from './icons/QuestionMarkCircleIcon';
import { ShareIcon } from './icons/ShareIcon';
import { LightBulbIcon } from './icons/LightBulbIcon';
import { REQUEST_MODULE_POST_ID, FAQ_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { ChatBubbleLeftRightIcon } from './icons/ChatBubbleLeftRightIcon';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  user: AppUser;
  learningPlans: LearningPlan[];
  activePlan: LearningPlan | null;
  onSelectPlan: (plan: LearningPlan) => void;
  onStartNewPlan: () => void;
  onViewNotes: () => void;
  onViewForum: () => void;
  onViewLiveChat: () => void;
  forumPosts: ForumPost[];
  onViewForumPost: (post: ForumPost) => void;
  activeView: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  user,
  learningPlans,
  activePlan,
  onSelectPlan,
  onStartNewPlan,
  onViewNotes,
  onViewForum,
  onViewLiveChat,
  forumPosts,
  onViewForumPost,
  activeView
}) => {
  const pinnedPostsMap = useMemo(() => {
    const map = new Map<string, ForumPost>();
    if (forumPosts) {
      map.set(SHARE_PLAN_POST_ID, forumPosts.find(p => p.id === SHARE_PLAN_POST_ID)!);
      map.set(REQUEST_MODULE_POST_ID, forumPosts.find(p => p.id === REQUEST_MODULE_POST_ID)!);
      map.set(FAQ_POST_ID, forumPosts.find(p => p.id === FAQ_POST_ID)!);
    }
    return map;
  }, [forumPosts]);

  const handleLinkClick = (postId: string) => {
    const post = pinnedPostsMap.get(postId);
    if (post) {
      onViewForumPost(post);
      onClose();
    }
  };
  
  const handleViewClick = (viewFn: () => void) => {
    viewFn();
    onClose();
  }

  const current = activePlan || learningPlans.find(p => planStatus(p) === 'active') || learningPlans[0];
  type Item = [string, React.FC<{ className?: string }>, () => void, boolean, boolean?];
  const main: Item[] = [
    ['Home', HomeIcon, () => handleViewClick(onStartNewPlan), activeView === 'WELCOME'],
    ['Current plan', BookOpenIcon, () => { if (current) { onSelectPlan(current); onClose(); } }, ['VIEWING_PLAN', 'VIEWING_LESSON', 'TAKING_QUIZ', 'VIEWING_QUIZ_RESULTS'].includes(activeView), !current],
    ['Notes', DocumentTextIcon, () => handleViewClick(onViewNotes), activeView === 'VIEWING_NOTES'],
    ['Forum', UsersIcon, () => handleViewClick(onViewForum), activeView === 'VIEWING_FORUM' || activeView === 'VIEWING_FORUM_POST'],
    ['Live chat', ChatBubbleLeftRightIcon, () => handleViewClick(onViewLiveChat), activeView === 'VIEWING_LIVE_CHAT'],
  ];
  const extra: Item[] = [
    ['Share a plan', ShareIcon, () => handleLinkClick(SHARE_PLAN_POST_ID), false, !pinnedPostsMap.get(SHARE_PLAN_POST_ID)],
    ['Request a feature', LightBulbIcon, () => handleLinkClick(REQUEST_MODULE_POST_ID), false, !pinnedPostsMap.get(REQUEST_MODULE_POST_ID)],
    ['Help', QuestionMarkCircleIcon, () => handleLinkClick(FAQ_POST_ID), false, !pinnedPostsMap.get(FAQ_POST_ID)],
  ];
  const rail = ([label, Icon, go, active, disabled]: Item) => (
    <button key={label} onClick={go} disabled={disabled} aria-label={label} aria-current={active ? 'page' : undefined}
      className={`group relative grid h-11 w-11 place-items-center rounded-full transition disabled:opacity-30 ${active ? 'bg-brand-text text-brand-bg' : 'bg-brand-surface-light/70 text-brand-text-muted hover:text-brand-text'}`}>
      <Icon className="h-5 w-5" />
      <span className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-full bg-brand-text px-3 py-1.5 text-xs text-brand-bg group-hover:block group-focus-visible:block">{label}</span>
    </button>
  );
  const row = ([label, Icon, go, active, disabled]: Item) => (
    <button key={label} onClick={go} disabled={disabled} aria-current={active ? 'page' : undefined} className={`flex w-full items-center gap-3 rounded-full px-4 py-3 text-left disabled:opacity-30 ${active ? 'bg-brand-text text-brand-bg' : 'text-brand-text-muted hover:bg-brand-surface-light'}`}><Icon className="h-5 w-5" />{label}</button>
  );

  return (
    <>
      <aside className="z-30 m-3 mr-4 hidden w-[68px] flex-shrink-0 flex-col items-center rounded-[34px] border border-brand-border/50 bg-brand-surface py-5 lg:flex" style={{ backgroundImage: 'linear-gradient(180deg, rgb(var(--sheen) / .05), transparent)' }}>
        <button onClick={() => handleViewClick(onStartNewPlan)} aria-label="Learning with AI, home"><SiteLogoIcon className="h-10 w-10 text-brand-gold" /></button>
        <span className="my-4 h-px w-9 bg-brand-border" />
        <nav className="flex flex-1 flex-col items-center gap-2.5" aria-label="Main">{main.map(rail)}<span className="flex-1" />{extra.map(rail)}</nav>
      </aside>

      <div className={`fixed inset-0 z-30 bg-black/60 transition-opacity lg:hidden ${isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} aria-hidden="true" />
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-brand-surface transition-transform duration-300 lg:hidden ${isOpen ? 'translate-x-0' : 'invisible -translate-x-full'}`}>
        <div className="flex h-16 flex-shrink-0 items-center justify-between px-5"><span className="flex items-center gap-3 font-medium"><SiteLogoIcon className="h-8 w-8 text-brand-gold" />Learning with AI</span><button onClick={onClose} className="icon-btn" aria-label="Close menu"><XIcon className="h-5 w-5" /></button></div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-6" aria-label="Mobile">
          {main.map(row)}
          <div className="py-4"><MyPlansModule user={user} learningPlans={learningPlans} activePlan={activePlan} onSelectPlan={onSelectPlan} onStartNewPlan={onStartNewPlan} onCloseSidebar={onClose} /></div>
          {extra.map(row)}
        </nav>
      </aside>
    </>
  );
};
