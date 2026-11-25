import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LearningPlan, AppUser } from '../types';
import { FAQ_POST_ID, REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { paths } from '../lib/paths';
import { planStatus } from '../lib/progress';
import { MyPlansModule } from './MyPlansModule';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { ChatBubbleLeftRightIcon } from './icons/ChatBubbleLeftRightIcon';
import { DocumentTextIcon } from './icons/DocumentTextIcon';
import { HomeIcon } from './icons/HomeIcon';
import { LightBulbIcon } from './icons/LightBulbIcon';
import { QuestionMarkCircleIcon } from './icons/QuestionMarkCircleIcon';
import { RepeatIcon } from './icons/RepeatIcon';
import { ShareIcon } from './icons/ShareIcon';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { UsersIcon } from './icons/UsersIcon';
import { XIcon } from './icons/XIcon';

interface SidebarProps {
  reviewsDue: number;
  isOpen: boolean;
  onClose: () => void;
  user: AppUser;
  learningPlans: LearningPlan[];
  activePlan: LearningPlan | null;
  onSelectPlan: (plan: LearningPlan) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ reviewsDue, isOpen, onClose, user, learningPlans, activePlan, onSelectPlan }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = activePlan || learningPlans.find(p => planStatus(p) === 'active') || learningPlans[0];
  type Item = [label: string, icon: React.FC<{ className?: string }>, to: string | undefined, active: boolean, count?: number];
  const posts = [SHARE_PLAN_POST_ID, REQUEST_MODULE_POST_ID, FAQ_POST_ID].map(paths.post);
  const main: Item[] = [
    ['Home', HomeIcon, paths.home, pathname === paths.home || pathname.startsWith('/new/')],
    ['Current plan', BookOpenIcon, current && paths.plan(current.id), pathname.startsWith('/plans/')],
    ['Review', RepeatIcon, paths.review, pathname === paths.review, reviewsDue],
    ['Notes', DocumentTextIcon, paths.notes, pathname === paths.notes],
    ['Forum', UsersIcon, paths.forum, pathname.startsWith(paths.forum) && !posts.includes(pathname)],
    ['Live chat', ChatBubbleLeftRightIcon, paths.liveChat, pathname === paths.liveChat],
  ];
  const extra: Item[] = [
    ['Share a plan', ShareIcon, posts[0], pathname === posts[0]],
    ['Request a feature', LightBulbIcon, posts[1], pathname === posts[1]],
    ['Help', QuestionMarkCircleIcon, posts[2], pathname === posts[2]],
  ];
  const railStyle = (active: boolean) => `group relative grid h-11 w-11 place-items-center rounded-full transition ${active ? 'bg-brand-text text-brand-bg' : 'bg-brand-surface-light/70 text-brand-text-muted hover:text-brand-text'}`;
  const badge = (count: number, where: string) => <span className={`grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-gold px-1 text-[11px] font-medium text-brand-ink ${where}`}>{count > 99 ? '99+' : count}</span>;
  const rail = ([label, Icon, to, active, count = 0]: Item) => to ? (
    <Link key={label} to={to} aria-label={count ? `${label}, ${count} ready` : label} aria-current={active ? 'page' : undefined} className={railStyle(active)}>
      <Icon className="h-5 w-5" />
      {count > 0 && badge(count, 'absolute -right-1 -top-1')}
      <span className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-full bg-brand-text px-3 py-1.5 text-xs text-brand-bg group-hover:block group-focus-visible:block">{label}</span>
    </Link>
  ) : <span key={label} className={`${railStyle(false)} opacity-30`} aria-hidden="true"><Icon className="h-5 w-5" /></span>;
  const row = ([label, Icon, to, active, count = 0]: Item) => to && (
    <Link key={label} to={to} onClick={onClose} aria-current={active ? 'page' : undefined} className={`flex w-full items-center gap-3 rounded-full px-4 py-3 ${active ? 'bg-brand-text text-brand-bg' : 'text-brand-text-muted hover:bg-brand-surface-light'}`}><Icon className="h-5 w-5" />{label}{count > 0 && badge(count, 'ml-auto')}</Link>
  );

  return (
    <>
      <aside className="z-30 m-3 mr-4 hidden w-[68px] flex-shrink-0 flex-col items-center rounded-[34px] border border-brand-border/50 bg-brand-surface py-5 lg:flex" style={{ backgroundImage: 'linear-gradient(180deg, rgb(var(--sheen) / .05), transparent)' }}>
        <Link to={paths.home} aria-label="Learning with AI, home"><SiteLogoIcon className="h-10 w-10 text-brand-gold" /></Link>
        <span className="my-4 h-px w-9 bg-brand-border" />
        <nav className="flex flex-1 flex-col items-center gap-2.5" aria-label="Main">{main.map(rail)}<span className="flex-1" />{extra.map(rail)}</nav>
      </aside>

      <div className={`fixed inset-0 z-30 bg-black/60 transition-opacity lg:hidden ${isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} aria-hidden="true" />
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-brand-surface transition-transform duration-300 lg:hidden ${isOpen ? 'translate-x-0' : 'invisible -translate-x-full'}`}>
        <div className="flex h-16 flex-shrink-0 items-center justify-between px-5"><span className="flex items-center gap-3 font-medium"><SiteLogoIcon className="h-8 w-8 text-brand-gold" />Learning with AI</span><button onClick={onClose} className="icon-btn" aria-label="Close menu"><XIcon className="h-5 w-5" /></button></div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-6" aria-label="Mobile">
          {main.map(row)}
          <div className="py-4"><MyPlansModule user={user} learningPlans={learningPlans} activePlan={activePlan} onSelectPlan={onSelectPlan} onStartNewPlan={() => navigate(paths.home)} onCloseSidebar={onClose} /></div>
          {extra.map(row)}
        </nav>
      </aside>
    </>
  );
};
