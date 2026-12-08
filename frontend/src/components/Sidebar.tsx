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
import { ChevronDownIcon } from './icons/ChevronDownIcon';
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
import { PlayIcon } from './icons/PlayIcon';
import { ChatBubbleOvalLeftEllipsisIcon } from './icons/ChatBubbleOvalLeftEllipsisIcon';
import { HELP_READ } from './HelpDesk';
import * as db from '../services/db';
import { useScormCourses } from '../hooks/useScormCourses';
import { setAppName } from '../hooks/usePageTitle';
import { scormToDo } from '../lib/scormCourses';

interface SidebarProps {
  reviewsDue: number;
  inboxUnread?: number;
  weakSpots?: number; // questions you keep missing (the review summary counts them)
  isOpen: boolean;
  onClose: () => void;
  user: AppUser;
  learningPlans: LearningPlan[];
  activePlan: LearningPlan | null;
  onSelectPlan: (plan: LearningPlan) => void;
}

// Remembered per browser: 'collapsed' shows only icons, 'open' (the default) shows names too.
const KEY = 'sidebar';
const GROUPS_KEY = 'lwa:sidebar-groups';
const wasCollapsed = () => { try { return localStorage.getItem(KEY) === 'collapsed'; } catch { return false; } };

type GroupId = 'study' | 'insights' | 'community';
type Icon = React.FC<{ className?: string }>;
type Item = [label: string, icon: Icon, to: string | undefined, active: boolean, count?: number];
const SCORM = 'SCORM Courses';

const loadOpenGroups = (): Record<GroupId, boolean> => {
  const defaults: Record<GroupId, boolean> = { study: true, insights: false, community: true };
  try {
    const raw = JSON.parse(localStorage.getItem(GROUPS_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      return {
        study: typeof raw.study === 'boolean' ? raw.study : defaults.study,
        insights: typeof raw.insights === 'boolean' ? raw.insights : defaults.insights,
        community: typeof raw.community === 'boolean' ? raw.community : defaults.community,
      };
    }
  } catch { /* ignore */ }
  return defaults;
};

export const Sidebar: React.FC<SidebarProps> = ({ reviewsDue, inboxUnread = 0, weakSpots = 0, isOpen, onClose, user, learningPlans, activePlan, onSelectPlan }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(wasCollapsed);
  const [openGroups, setOpenGroups] = useState<Record<GroupId, boolean>>(loadOpenGroups);

  // Replies on the help desk you haven't read: fetched again on each page, and when a report is opened.
  const [helpUnread, setHelpUnread] = useState(0);
  useEffect(() => {
    let live = true;
    const fetchCount = () => db.getHelpUnread().then(r => { if (live) setHelpUnread(r.count); }).catch(() => {});
    fetchCount();
    window.addEventListener(HELP_READ, fetchCount);
    return () => { live = false; window.removeEventListener(HELP_READ, fetchCount); };
  }, [pathname]);

  const toggle = () => setCollapsed(c => {
    try { localStorage.setItem(KEY, c ? 'open' : 'collapsed'); } catch { /* private window */ }
    return !c;
  });

  const toggleGroup = (id: GroupId) => {
    setOpenGroups(prev => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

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
      setAppName(b.appName); // the tab keeps the page's name: "Notes · <app name>"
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
  const scorm = useScormCourses(user.id);
  const posts = [SHARE_PLAN_POST_ID, REQUEST_MODULE_POST_ID, FAQ_POST_ID].map(paths.post);

  // Core always-visible items at the top
  const primaryItems: Item[] = [
    ['Home', HomeIcon, paths.home, pathname === paths.home || pathname.startsWith('/new/') || pathname === '/start'],
    ['Current plan', BookOpenIcon, current && paths.plan(current.id), pathname.startsWith('/plans/')],
    // Only when the site has any: SCORM courses an admin uploaded, counting what a class assigned you and isn't done.
    ...(scorm.courses.length ? [[SCORM, PlayIcon, paths.scormCourses, pathname === paths.scormCourses, scormToDo(scorm.courses)] as Item] : []),
    ['Review', RepeatIcon, paths.review, pathname === paths.review, reviewsDue],
    ['Inbox', ChatBubbleLeftRightIcon, paths.inbox, pathname.startsWith(paths.inbox), inboxUnread],
  ];

  // Clean collapsible categories
  const sections: { id: GroupId; title: string; items: Item[] }[] = [
    {
      id: 'study',
      title: 'Study tools',
      items: [
        ['Study planner', ClipboardCheckIcon, paths.planner, pathname === paths.planner],
        ['Notes', DocumentTextIcon, paths.notes, pathname === paths.notes],
        ['Podcasts', SpeakerIcon, paths.podcasts, pathname === paths.podcasts],
        ['Projects', ClipboardCheckIcon, paths.projects, pathname === paths.projects],
      ],
    },
    {
      id: 'insights',
      title: 'Insights',
      items: [
        ['Analytics', TargetIcon, paths.analytics, pathname === paths.analytics],
        ['Knowledge map', LightBulbIcon, paths.knowledgeMap, pathname === paths.knowledgeMap],
        ['Weak spots', TargetIcon, paths.weakSpots, pathname === paths.weakSpots, weakSpots],
      ],
    },
    {
      id: 'community',
      title: 'Community',
      items: [
        ['Forum', UsersIcon, paths.forum, pathname.startsWith(paths.forum) && !posts.includes(pathname)],
        ...(liveMeetVisible ? [['Live Meet', ChatBubbleLeftRightIcon, paths.liveChat, pathname === paths.liveChat] as Item] : []),
      ],
    },
  ];

  // Auto-expand any category containing the currently active route
  useEffect(() => {
    for (const sec of sections) {
      if (sec.items.some(([, , , active]) => active) && !openGroups[sec.id]) {
        setOpenGroups(prev => ({ ...prev, [sec.id]: true }));
      }
    }
  }, [pathname]);

  const help: [label: string, icon: Icon, to: string][] = [
    ['Sample course', BookOpenIcon, paths.sample],
    ['Share a plan', ShareIcon, posts[0]],
    ['Request a feature', LightBulbIcon, posts[1]],
    ['Questions and answers', QuestionMarkCircleIcon, posts[2]],
    ['Help desk', ChatBubbleOvalLeftEllipsisIcon, paths.helpDesk],
  ];
  const countOf = (to: string) => (to === paths.helpDesk ? helpUnread : 0);
  const from = pathname.startsWith(paths.helpDesk) ? undefined : { from: pathname };

  const helpActive = help.some(([, , to]) => to === pathname) || pathname.startsWith(paths.helpDesk);
  const badge = (count: number, where: string) => (
    <span className={`grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-text px-1 text-[11px] font-semibold text-brand-bg ring-2 ring-brand-surface ${where}`}>
      {count > 99 ? '99+' : count}
    </span>
  );

  const shape = (active: boolean) =>
    `group relative flex h-9 items-center rounded-lg text-[13.5px] transition-all ${
      collapsed ? 'w-10 justify-center' : 'w-full gap-2.5 px-2.5'
    } ${
      active
        ? 'bg-brand-gold font-semibold text-brand-ink shadow-sm'
        : 'text-brand-text/90 hover:bg-brand-text/[.06] hover:text-brand-text'
    }`;
  const iconTone = (active: boolean) => (active ? '' : 'text-brand-gold-text/90 group-hover:text-brand-gold-text');
  const tip = (label: string) =>
    collapsed && (
      <span className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-lg bg-brand-text px-3 py-1.5 text-xs font-medium text-brand-bg shadow-lg group-hover:block group-focus-visible:block">
        {label}
      </span>
    );

  // "Inbox, 2 unread", "SCORM Courses, 4 to do", "Weak spots, 3 to work on", "Review, 5 ready": the same in both menus.
  const named = (label: string, count: number) =>
    count ? `${label}, ${count} ${label === 'Inbox' ? 'unread' : label === SCORM ? 'to do' : label === 'Weak spots' ? 'to work on' : 'ready'}` : label;

  // Desktop item
  const item = ([label, Icon, to, active, count = 0]: Item) =>
    to ? (
      <Link
        key={label}
        to={to}
        aria-label={named(label, count)}
        aria-current={active ? 'page' : undefined}
        className={shape(active)}
      >
        <Icon className={`h-[18px] w-[18px] flex-shrink-0 ${iconTone(active)}`} />
        {!collapsed && <span className="truncate">{label}</span>}
        {count > 0 && badge(count, collapsed ? 'absolute -right-1.5 -top-1.5' : 'ml-auto')}
        {tip(label)}
      </Link>
    ) : (
      <span
        key={label}
        role="link"
        aria-disabled="true"
        aria-label={`${label} (start a plan first)`}
        title="Start a plan first"
        className={`${shape(false)} cursor-default opacity-40 hover:bg-transparent`}
      >
        <Icon className="h-[18px] w-[18px] flex-shrink-0" />
        {!collapsed && <span className="truncate">{label}</span>}
      </span>
    );

  // Mobile drawer item
  const row = ([label, Icon, to, active, count = 0]: Item) =>
    to && (
      <Link
        key={label}
        to={to}
        state={to === paths.helpDesk ? from : undefined}
        onClick={onClose}
        aria-label={named(label, count)}
        aria-current={active ? 'page' : undefined}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
          active ? 'bg-brand-gold font-semibold text-brand-ink shadow-sm' : 'text-brand-text hover:bg-brand-text/[.06]'
        }`}
      >
        <Icon className={`h-5 w-5 ${iconTone(active)}`} />
        <span>{label}</span>
        {count > 0 && badge(count, 'ml-auto')}
      </Link>
    );

  // A closed group shows the total of its items' counts, so a count is never hidden behind it.
  const sectionHeader = (id: GroupId, title: string, hasActive: boolean, count = 0) => {
    const open = openGroups[id];
    const waiting = !open && count > 0;
    return (
      <button
        type="button"
        onClick={() => toggleGroup(id)}
        aria-expanded={open}
        aria-label={waiting ? `${title}, ${count} waiting` : undefined}
        className="mt-3 flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-brand-text-muted/80 transition hover:bg-brand-text/[.04] hover:text-brand-text"
      >
        <span className="flex items-center gap-1.5">
          <span>{title}</span>
          {!open && hasActive && <span className="h-1.5 w-1.5 rounded-full bg-brand-gold" aria-hidden="true" />}
          {waiting && badge(count, 'ml-0.5 tracking-normal')}
        </span>
        <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
      </button>
    );
  };

  return (
    <>
      <aside
        data-shell="sidebar"
        className={`sheen z-30 hidden h-full flex-shrink-0 flex-col border-r border-brand-border bg-brand-sidebar py-4 transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-[68px] items-center' : 'w-60 px-3'
        }`}
      >
        {/* Brand Header */}
        <Link
          to={paths.home}
          aria-label={`${branding.appName || 'Learning with AI'}, home`}
          className={`flex items-center gap-2.5 font-semibold tracking-tight ${collapsed ? '' : 'px-1.5'}`}
        >
          {branding.logoUrl ? (
            <img src={branding.logoUrl} alt="" className="h-8 w-8 flex-shrink-0 rounded-lg object-contain" />
          ) : (
            <SiteLogoIcon className="h-8 w-8 flex-shrink-0 text-brand-gold" />
          )}
          {!collapsed && <span className="truncate text-[15px]">{branding.appName || 'Learning with AI'}</span>}
        </Link>

        {/* Scrollable Organized Navigation */}
        <nav
          className={`mt-5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto border-t border-brand-border/50 pr-0.5 pt-4 ${collapsed ? 'items-center' : ''}`}
          aria-label="Main"
        >
          {/* Pinned Core Navigation */}
          <div className={`flex flex-col gap-0.5 ${collapsed ? 'items-center' : ''}`}>
            {!collapsed && (
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-brand-text-muted/80">
                Learn
              </p>
            )}
            {primaryItems.map(item)}
          </div>

          {/* Collapsible Categories */}
          {sections.map(sec => {
            const hasActive = sec.items.some(([, , , active]) => active);
            const waiting = sec.items.reduce((n, [, , , , count = 0]) => n + count, 0);
            const open = collapsed || openGroups[sec.id];
            return (
              <div key={sec.id} className={`flex flex-col gap-0.5 ${collapsed ? 'items-center' : ''}`}>
                {collapsed ? (
                  <span className="my-2.5 h-px w-7 bg-brand-border/80" aria-hidden="true" />
                ) : (
                  sectionHeader(sec.id, sec.title, hasActive, waiting)
                )}
                {open && sec.items.map(item)}
              </div>
            );
          })}
        </nav>

        {/* Bottom Utility Footer */}
        <div className={`mt-2 flex flex-col gap-1 border-t border-brand-border/70 pt-3 ${collapsed ? 'items-center' : ''}`}>
          <Menu
            place="above-start"
            ariaLabel="Help"
            buttonClassName={`${shape(false)} ${helpActive ? 'bg-brand-text/[.08] font-medium' : ''}`}
            label={
              <>
                <QuestionMarkCircleIcon className={`h-[18px] w-[18px] flex-shrink-0 ${iconTone(false)}`} />
                {!collapsed && <span>Help &amp; resources</span>}
                {helpActive && <span className="sr-only"> (you are on a Help page)</span>}
                {helpUnread > 0 && (
                  <>
                    <span
                      className={`h-2 w-2 rounded-full bg-brand-gold ${collapsed ? 'absolute right-1.5 top-1.5' : 'ml-auto'}`}
                      aria-hidden="true"
                    />
                    <span className="sr-only">, a new reply on the help desk</span>
                  </>
                )}
                {tip('Help & resources')}
              </>
            }
          >
            {help.map(([label, Icon, to]) => (
              <Link key={label} to={to} state={from} className={menuItem}>
                <Icon className="h-4 w-4" />
                {label}
                {countOf(to) > 0 && badge(countOf(to), 'ml-auto')}
              </Link>
            ))}
            <a
              href="https://github.com/razorwill-cmd/learning-with-ai/blob/main/docs/MANUAL.md"
              target="_blank"
              rel="noopener noreferrer"
              className={menuItem}
            >
              <BookOpenIcon className="h-4 w-4" />
              Complete manual ↗
            </a>
          </Menu>
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
            className={shape(false)}
          >
            {collapsed ? (
              <>
                <ArrowRightIcon className="h-[18px] w-[18px]" />
                {tip('Expand menu')}
              </>
            ) : (
              <>
                <ArrowLeftIcon className="h-[18px] w-[18px] flex-shrink-0 text-brand-text-muted" />
                <span className="text-brand-text-muted">Collapse</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Drawer */}
      <div
        className={`fixed inset-0 z-30 bg-black/60 backdrop-blur-xs transition-opacity lg:hidden ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        data-shell="drawer"
        className={`sheen fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-brand-sidebar transition-transform duration-300 lg:hidden ${
          isOpen ? 'translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <div className="flex h-16 flex-shrink-0 items-center justify-between px-5">
          <span className="flex items-center gap-2.5 font-semibold">
            {branding.logoUrl ? (
              <img src={branding.logoUrl} alt="" className="h-8 w-8 rounded-lg object-contain" />
            ) : (
              <SiteLogoIcon className="h-8 w-8 text-brand-gold" />
            )}
            {branding.appName || 'Learning with AI'}
          </span>
          <button onClick={onClose} className="icon-btn" aria-label="Close menu">
            <XIcon className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-6" aria-label="Mobile">
          {primaryItems.map(row)}
          {sections.map(sec => {
            const hasActive = sec.items.some(([, , , active]) => active);
            const waiting = sec.items.reduce((n, [, , , , count = 0]) => n + count, 0);
            return (
              <div key={sec.id}>
                {sectionHeader(sec.id, sec.title, hasActive, waiting)}
                {openGroups[sec.id] && <div className="mt-0.5 space-y-0.5">{sec.items.map(row)}</div>}
              </div>
            );
          })}
          <div className="py-4">
            <MyPlansModule
              user={user}
              learningPlans={learningPlans}
              activePlan={activePlan}
              onSelectPlan={onSelectPlan}
              onStartNewPlan={() => navigate(paths.home)}
              onCloseSidebar={onClose}
            />
          </div>
          <p className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-brand-text-muted/80">
            Help &amp; resources
          </p>
          {help.map(([label, Icon, to]) =>
            row([label, Icon, to, to === paths.helpDesk ? pathname.startsWith(to) : pathname === to, countOf(to)]),
          )}
        </nav>
      </aside>
    </>
  );
};
