import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LearningPlan, AppUser } from '../types';
import { FAQ_POST_ID, REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { paths } from '../lib/paths';
import { planStatus } from '../lib/progress';
import { Menu, menuItem } from './Menu';
import { MyPlansModule } from './MyPlansModule';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { ArrowRightIcon } from './icons/ArrowRightIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { ClipboardCheckIcon } from './icons/ClipboardCheckIcon';
import { SpeakerIcon } from './icons/SpeakerIcon';
import { ChatBubbleLeftRightIcon } from './icons/ChatBubbleLeftRightIcon';
import { DocumentTextIcon } from './icons/DocumentTextIcon';
import { HomeIcon } from './icons/HomeIcon';
import { LightBulbIcon } from './icons/LightBulbIcon';
import { QuestionMarkCircleIcon } from './icons/QuestionMarkCircleIcon';
import { TargetIcon } from './icons/TargetIcon';
import { RepeatIcon } from './icons/RepeatIcon';
import { ShareIcon } from './icons/ShareIcon';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { UsersIcon } from './icons/UsersIcon';
import { XIcon } from './icons/XIcon';
import { ChatBubbleOvalLeftEllipsisIcon } from './icons/ChatBubbleOvalLeftEllipsisIcon';
import { HELP_READ } from './HelpDesk';
import * as db from '../services/db';

interface SidebarProps {
  reviewsDue: number;
  isOpen: boolean;
  onClose: () => void;
  user: AppUser;
  learningPlans: LearningPlan[];
  activePlan: LearningPlan | null;
  onSelectPlan: (plan: LearningPlan) => void;
}

// Remembered per browser: 'collapsed' shows only icons, 'open' (the default) shows names too.
const KEY = 'sidebar';
const wasCollapsed = () => { try { return localStorage.getItem(KEY) === 'collapsed'; } catch { return false; } };

type Icon = React.FC<{ className?: string }>;
type Item = [label: string, icon: Icon, to: string | undefined, active: boolean, count?: number];

export const Sidebar: React.FC<SidebarProps> = ({ reviewsDue, isOpen, onClose, user, learningPlans, activePlan, onSelectPlan }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(wasCollapsed);
  // Replies on the help desk you haven't read: fetched again on each page, and when a report is opened.
  const [helpUnread, setHelpUnread] = useState(0);
  useEffect(() => {
    let live = true;
    const fetchCount = () => db.getHelpUnread().then(r => { if (live) setHelpUnread(r.count); }).catch(() => {});
    fetchCount();
    window.addEventListener(HELP_READ, fetchCount);
    return () => { live = false; window.removeEventListener(HELP_READ, fetchCount); };
  }, [pathname]);
  const toggle = () => setCollapsed(c => { try { localStorage.setItem(KEY, c ? 'open' : 'collapsed'); } catch { /* private window */ } return !c; });

  const [liveMeetVisible, setLiveMeetVisible] = useState(Boolean(user?.isAdmin));
  const [branding, setBranding] = useState<db.BrandingConfig>({ appName: 'Learning with AI', logoUrl: '', tagline: '' });
  useEffect(() => {
    let live = true;
    const load = () => {
      db.getFeatures()
        .then(f => {
          if (live) setLiveMeetVisible(Boolean(user?.isAdmin || f.liveMeet || f.liveChat));
        })
        .catch(() => {
          if (live && user?.isAdmin) setLiveMeetVisible(true);
        });
    };
    load();
    window.addEventListener('lwa:features-changed', load);
    return () => { live = false; window.removeEventListener('lwa:features-changed', load); };
  }, [user?.isAdmin, pathname]);

  useEffect(() => {
    let live = true;
    const apply = (b: db.BrandingConfig) => {
      if (!live) return;
      setBranding(b);
      if (b.appName) document.title = b.appName;
    };
    db.getBranding().then(apply).catch(() => undefined);
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<db.BrandingConfig>).detail;
      if (detail) apply(detail);
      else db.getBranding().then(apply).catch(() => undefined);
    };
    window.addEventListener('lwa:branding-changed', onChange);
    return () => { live = false; window.removeEventListener('lwa:branding-changed', onChange); };
  }, []);

  const current = activePlan || learningPlans.find(p => planStatus(p) === 'active') || learningPlans[0];
  const posts = [SHARE_PLAN_POST_ID, REQUEST_MODULE_POST_ID, FAQ_POST_ID].map(paths.post);
  const communityItems: Item[] = [
    ['Forum', UsersIcon, paths.forum, pathname.startsWith(paths.forum) && !posts.includes(pathname)],
    ...(liveMeetVisible ? [['Live Meet', ChatBubbleLeftRightIcon, paths.liveChat, pathname === paths.liveChat] as Item] : []),
  ];
  const groups: [title: string, items: Item[]][] = [
    ['Learn', [
      ['Home', HomeIcon, paths.home, pathname === paths.home || pathname.startsWith('/new/')],
      ['Current plan', BookOpenIcon, current && paths.plan(current.id), pathname.startsWith('/plans/')],
      ['Review', RepeatIcon, paths.review, pathname === paths.review, reviewsDue],
      ['Projects', ClipboardCheckIcon, paths.projects, pathname === paths.projects],
      ['Podcasts', SpeakerIcon, paths.podcasts, pathname === paths.podcasts],
      ['Knowledge map', LightBulbIcon, paths.knowledgeMap, pathname === paths.knowledgeMap],
      ['Analytics', TargetIcon, paths.analytics, pathname === paths.analytics],
      ['Study planner', ClipboardCheckIcon, paths.planner, pathname === paths.planner],
      ['Weak spots', TargetIcon, paths.weakSpots, pathname === paths.weakSpots],
      ['Notes', DocumentTextIcon, paths.notes, pathname === paths.notes],
    ]],
    ['Community', communityItems],
  ];
  const help: [label: string, icon: Icon, to: string][] = [
    ['Sample course', BookOpenIcon, paths.sample],
    ['Share a plan', ShareIcon, posts[0]],
    ['Request a feature', LightBulbIcon, posts[1]],
    ['Questions and answers', QuestionMarkCircleIcon, posts[2]],
    ['Help desk', ChatBubbleOvalLeftEllipsisIcon, paths.helpDesk],
  ];
  const countOf = (to: string) => (to === paths.helpDesk ? helpUnread : 0);
  const from = pathname.startsWith(paths.helpDesk) ? undefined : { from: pathname }; // the help desk attaches the page you came from

  const helpActive = help.some(([, , to]) => to === pathname) || pathname.startsWith(paths.helpDesk); // on a Help page: Help is the active item
  const badge = (count: number, where: string) => <span className={`grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-text px-1 text-xs font-medium text-brand-bg ring-2 ring-brand-surface ${where}`}>{count > 99 ? '99+' : count}</span>;
  // Mac sidebar: the selected item is filled with the accent; others show their icon in the accent's text shade.
  const shape = (active: boolean) => `group relative flex h-9 items-center rounded-md text-sm transition ${collapsed ? 'w-10 justify-center' : 'w-full gap-2.5 px-2.5'} ${active ? 'bg-brand-gold font-medium text-brand-ink' : 'text-brand-text hover:bg-brand-text/[.06]'}`;
  const iconTone = (active: boolean) => (active ? '' : 'text-brand-gold-text');
  const tip = (label: string) => collapsed && <span className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-lg bg-brand-text px-3 py-1.5 text-xs text-brand-bg group-hover:block group-focus-visible:block">{label}</span>;

  // Desktop: names next to icons, or icons alone when collapsed. Every link keeps its name for screen readers.
  const item = ([label, Icon, to, active, count = 0]: Item) => to ? (
    <Link key={label} to={to} aria-label={count ? `${label}, ${count} ready` : label} aria-current={active ? 'page' : undefined} className={shape(active)}>
      <Icon className={`h-5 w-5 flex-shrink-0 ${iconTone(active)}`} />
      {!collapsed && <span className="truncate">{label}</span>}
      {count > 0 && badge(count, collapsed ? 'absolute -right-1.5 -top-1.5' : 'ml-auto')}
      {tip(label)}
    </Link>
  ) : (
    <span key={label} role="link" aria-disabled="true" aria-label={`${label} (start a plan first)`} title="Start a plan first" className={`${shape(false)} cursor-default opacity-40 hover:bg-transparent`}><Icon className="h-5 w-5 flex-shrink-0" />{!collapsed && <span className="truncate">{label}</span>}</span>
  );

  // Phone and tablet drawer: always with names.
  const row = ([label, Icon, to, active, count = 0]: Item) => to && (
    <Link key={label} to={to} state={to === paths.helpDesk ? from : undefined} onClick={onClose} aria-current={active ? 'page' : undefined} className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 ${active ? 'bg-brand-gold font-medium text-brand-ink' : 'text-brand-text hover:bg-brand-text/[.06]'}`}><Icon className={`h-5 w-5 ${iconTone(active)}`} />{label}{count > 0 && badge(count, 'ml-auto')}</Link>
  );
  const heading = (title: string) => <p className="px-3 pb-1 pt-4 text-xs font-medium text-brand-text-muted">{title}</p>;

  return (
    <>
      <aside data-shell="sidebar" className={`z-30 hidden h-full flex-shrink-0 flex-col border-r border-brand-border bg-brand-sidebar py-4 lg:flex ${collapsed ? 'w-[68px] items-center' : 'w-56 px-3'}`}>
        <Link to={paths.home} aria-label={`${branding.appName || 'Learning with AI'}, home`} className={`flex items-center gap-3 font-medium ${collapsed ? '' : 'px-1'}`}>
          {branding.logoUrl ? <img src={branding.logoUrl} alt="" className="h-9 w-9 flex-shrink-0 rounded-md object-contain" /> : <SiteLogoIcon className="h-9 w-9 flex-shrink-0 text-brand-gold" />}
          {!collapsed && <span className="truncate">{branding.appName || 'Learning with AI'}</span>}
        </Link>
        <nav className={`mt-3 flex flex-1 flex-col gap-1 ${collapsed ? 'items-center' : ''}`} aria-label="Main">
          {groups.map(([title, items]) => (
            <React.Fragment key={title}>
              {collapsed ? <span className="my-3 h-px w-8 bg-brand-border" aria-hidden="true" /> : heading(title)}
              {items.map(item)}
            </React.Fragment>
          ))}
        </nav>
        <div className={`flex flex-col gap-1 border-t border-brand-border/70 pt-3 ${collapsed ? 'items-center' : ''}`}>
          <Menu place="above-start" ariaLabel="Help" buttonClassName={`${shape(false)} ${helpActive ? 'bg-brand-text/[.08] font-medium' : ''}`} label={<><QuestionMarkCircleIcon className={`h-5 w-5 flex-shrink-0 ${iconTone(false)}`} />{!collapsed && <span>Help</span>}{helpActive && <span className="sr-only"> (you are on a Help page)</span>}{helpUnread > 0 && <><span className={`h-2 w-2 rounded-full bg-brand-gold ${collapsed ? 'absolute right-1.5 top-1.5' : 'ml-auto'}`} aria-hidden="true" /><span className="sr-only">, a new reply on the help desk</span></>}{tip('Help')}</>}>
            {help.map(([label, Icon, to]) => <Link key={label} to={to} state={from} className={menuItem}><Icon className="h-4 w-4" />{label}{countOf(to) > 0 && badge(countOf(to), 'ml-auto')}</Link>)}
          </Menu>
          <button type="button" onClick={toggle} aria-label={collapsed ? 'Expand menu' : 'Collapse menu'} className={shape(false)}>
            {collapsed ? <><ArrowRightIcon className="h-5 w-5" />{tip('Expand menu')}</> : <><ArrowLeftIcon className="h-5 w-5 flex-shrink-0" /><span>Collapse</span></>}
          </button>
        </div>
      </aside>

      <div className={`fixed inset-0 z-30 bg-black/60 transition-opacity lg:hidden ${isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} aria-hidden="true" />
      <aside data-shell="drawer" className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-brand-sidebar transition-transform duration-300 lg:hidden ${isOpen ? 'translate-x-0' : 'invisible -translate-x-full'}`}>
        <div className="flex h-16 flex-shrink-0 items-center justify-between px-5"><span className="flex items-center gap-3 font-medium">{branding.logoUrl ? <img src={branding.logoUrl} alt="" className="h-8 w-8 rounded-md object-contain" /> : <SiteLogoIcon className="h-8 w-8 text-brand-gold" />}{branding.appName || 'Learning with AI'}</span><button onClick={onClose} className="icon-btn" aria-label="Close menu"><XIcon className="h-5 w-5" /></button></div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-6" aria-label="Mobile">
          {groups.map(([title, items]) => <React.Fragment key={title}>{heading(title)}{items.map(row)}</React.Fragment>)}
          <div className="py-4"><MyPlansModule user={user} learningPlans={learningPlans} activePlan={activePlan} onSelectPlan={onSelectPlan} onStartNewPlan={() => navigate(paths.home)} onCloseSidebar={onClose} /></div>
          {heading('Help')}
          {help.map(([label, Icon, to]) => row([label, Icon, to, to === paths.helpDesk ? pathname.startsWith(to) : pathname === to, countOf(to)]))}
        </nav>
      </aside>
    </>
  );
};
