import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, BookText, CalendarCheck, ChartArea, ChevronRight, ChevronsUpDown, CirclePlay, CircleQuestionMark, ExternalLink, FolderKanban, GraduationCap, Headphones, House, Inbox, LifeBuoy, Lightbulb, MessageCircleQuestionMark, MessagesSquare, Network, NotebookPen, Repeat, Share2, Target, Video } from 'lucide-react';
import { LearningPlan, AppUser } from '../types';
import { FAQ_POST_ID, REQUEST_MODULE_POST_ID, SHARE_PLAN_POST_ID } from '../constants';
import { paths } from '../lib/paths';
import { planStatus } from '../lib/progress';
import { MyPlansModule } from './MyPlansModule';
import { HELP_READ } from './HelpDesk';
import * as db from '../services/db';
import { useScormCourses } from '../hooks/useScormCourses';
import { useBranding } from '../hooks/useBranding';
import { BrandLogo } from './BrandLogo';
import { scormToDo } from '../lib/scormCourses';
import {
  Sidebar as Frame, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu,
  SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from '@/src/components/ui/sidebar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/src/components/ui/collapsible';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/src/components/ui/dropdown-menu';

interface SidebarProps {
  reviewsDue: number;
  inboxUnread?: number;
  weakSpots?: number; // questions you keep missing (the review summary counts them)
  user: AppUser;
  learningPlans: LearningPlan[];
  activePlan: LearningPlan | null;
  onSelectPlan: (plan: LearningPlan) => void;
}

// Whether the sidebar shows names or only icons is remembered per browser (App keeps 'sidebar' in localStorage).
const GROUPS_KEY = 'lwa:sidebar-groups';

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

const shown = (n: number) => (n > 99 ? '99+' : String(n));

// The app's sidebar, built from shadcn/ui's Sidebar: names and icons, or icons only (the top bar's toggle, the rail
// along its edge, or Ctrl/Cmd+B); a slide-in sheet on phones and tablets.
export const Sidebar: React.FC<SidebarProps> = React.memo(({ reviewsDue, inboxUnread = 0, weakSpots = 0, user, learningPlans, activePlan, onSelectPlan }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const iconsOnly = state === 'collapsed' && !isMobile;
  const close = () => { if (isMobile) setOpenMobile(false); };
  const [openGroups, setOpenGroups] = useState<Record<GroupId, boolean>>(loadOpenGroups);

  // Replies on the help desk you haven't read: fetched on mount and whenever a help report is read.
  const [helpUnread, setHelpUnread] = useState(0);
  useEffect(() => {
    let live = true;
    const fetchCount = () => db.getHelpUnread().then(r => { if (live) setHelpUnread(r.count); }).catch(() => {});
    fetchCount();
    window.addEventListener(HELP_READ, fetchCount);
    return () => { live = false; window.removeEventListener(HELP_READ, fetchCount); };
  }, [user.id]);

  const toggleGroup = (id: GroupId) => {
    setOpenGroups(prev => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const [liveMeetVisible, setLiveMeetVisible] = useState(Boolean(user?.isAdmin));
  const branding = useBranding();  // also keeps the tab's name: "Notes · <app name>"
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
  }, [user?.isAdmin]);

  const current = activePlan || learningPlans.find(p => planStatus(p) === 'active') || learningPlans[0];
  const scorm = useScormCourses(user.id);
  const posts = [SHARE_PLAN_POST_ID, REQUEST_MODULE_POST_ID, FAQ_POST_ID].map(paths.post);

  // Core always-visible items at the top
  const primaryItems: Item[] = [
    ['Home', House, paths.home, pathname === paths.home || pathname.startsWith('/new/') || pathname === '/start'],
    ['Current plan', BookOpen, current && paths.plan(current.id), pathname.startsWith('/plans/')],
    // Only when the site has any: SCORM courses an admin uploaded, counting what a class assigned you and isn't done.
    ...(scorm.courses.length ? [[SCORM, CirclePlay, paths.scormCourses, pathname === paths.scormCourses, scormToDo(scorm.courses)] as Item] : []),
    ['Review', Repeat, paths.review, pathname === paths.review, reviewsDue],
    ['Inbox', Inbox, paths.inbox, pathname.startsWith(paths.inbox), inboxUnread],
  ];

  // Clean collapsible categories
  const sections: { id: GroupId; title: string; items: Item[] }[] = [
    {
      id: 'study',
      title: 'Study tools',
      items: [
        ['Study planner', CalendarCheck, paths.planner, pathname === paths.planner],
        ['Notes', NotebookPen, paths.notes, pathname === paths.notes],
        ['Podcasts', Headphones, paths.podcasts, pathname === paths.podcasts],
        ['Projects', FolderKanban, paths.projects, pathname === paths.projects],
      ],
    },
    {
      id: 'insights',
      title: 'Insights',
      items: [
        ['Analytics', ChartArea, paths.analytics, pathname === paths.analytics],
        ['Knowledge map', Network, paths.knowledgeMap, pathname === paths.knowledgeMap],
        ['Weak spots', Target, paths.weakSpots, pathname === paths.weakSpots, weakSpots],
      ],
    },
    {
      id: 'community',
      title: 'Community',
      items: [
        ['Forum', MessagesSquare, paths.forum, pathname.startsWith(paths.forum) && !posts.includes(pathname)],
        ...(liveMeetVisible ? [['Live Meet', Video, paths.liveChat, pathname === paths.liveChat] as Item] : []),
      ],
    },
  ];

  // Auto-expand any category containing the currently active route
  const activeGroup: GroupId | null =
    pathname === paths.planner || pathname === paths.notes || pathname === paths.podcasts || pathname === paths.projects
      ? 'study'
      : pathname === paths.analytics || pathname === paths.knowledgeMap || pathname === paths.weakSpots
        ? 'insights'
        : pathname.startsWith(paths.forum) || pathname === paths.liveChat
          ? 'community'
          : null;
  useEffect(() => {
    if (!activeGroup) return;
    setOpenGroups(prev => (prev[activeGroup] ? prev : { ...prev, [activeGroup]: true }));
  }, [activeGroup]);

  const help: [label: string, icon: Icon, to: string][] = [
    ['Sample course', GraduationCap, paths.sample],
    ['Share a plan', Share2, posts[0]],
    ['Request a feature', Lightbulb, posts[1]],
    ['Questions and answers', MessageCircleQuestionMark, posts[2]],
    ['Help desk', LifeBuoy, paths.helpDesk],
  ];
  const countOf = (to: string) => (to === paths.helpDesk ? helpUnread : 0);
  const from = pathname.startsWith(paths.helpDesk) ? undefined : { from: pathname };

  const helpActive = help.some(([, , to]) => to === pathname) || pathname.startsWith(paths.helpDesk);
  // "Inbox, 2 unread", "SCORM Courses, 4 to do", "Weak spots, 3 to work on", "Review, 5 ready": the same in both menus.
  const named = (label: string, count: number) =>
    count ? `${label}, ${count} ${label === 'Inbox' ? 'unread' : label === SCORM ? 'to do' : label === 'Weak spots' ? 'to work on' : 'ready'}` : label;

  const item = ([label, Icon, to, active, count = 0]: Item) => (
    <SidebarMenuItem key={label}>
      {to ? (
        <SidebarMenuButton asChild isActive={active} tooltip={label}>
          <Link to={to} onClick={close} aria-label={named(label, count)} aria-current={active ? 'page' : undefined}>
            <Icon />
            <span>{label}</span>
          </Link>
        </SidebarMenuButton>
      ) : (
        <SidebarMenuButton asChild tooltip="Start a plan first" className="cursor-default opacity-50 hover:bg-transparent">
          <span role="link" aria-disabled="true" aria-label={`${label} (start a plan first)`}>
            <Icon />
            <span>{label}</span>
          </span>
        </SidebarMenuButton>
      )}
      {count > 0 && <SidebarMenuBadge className="rounded-full bg-sidebar-primary/10 text-sidebar-foreground">{shown(count)}</SidebarMenuBadge>}
      {count > 0 && iconsOnly && <span className="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-full bg-sidebar-primary" aria-hidden="true" />}
    </SidebarMenuItem>
  );

  return (
    <Frame collapsible="icon" data-shell="sidebar">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={branding.appName || 'Learning with AI'}>
              <Link to={paths.home} onClick={close} aria-label={`${branding.appName || 'Learning with AI'}, home`}>
                <span className="flex aspect-square size-8 items-center justify-center overflow-hidden rounded-lg">
                  <BrandLogo branding={branding} className="size-8 rounded-lg" />
                </span>
                <span className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{branding.appName || 'Learning with AI'}</span>
                  {branding.tagline && <span className="truncate text-xs text-muted-foreground">{branding.tagline}</span>}
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent role="navigation" aria-label="Main">
        <SidebarGroup>
          <SidebarGroupLabel>Learn</SidebarGroupLabel>
          <SidebarMenu>{primaryItems.map(item)}</SidebarMenu>
        </SidebarGroup>

        {sections.map(sec => {
          const hasActive = sec.items.some(([, , , active]) => active);
          const waiting = sec.items.reduce((n, [, , , , count = 0]) => n + count, 0);
          const open = iconsOnly || openGroups[sec.id];
          return (
            <Collapsible key={sec.id} open={open} onOpenChange={() => toggleGroup(sec.id)} className="group/collapsible">
              <SidebarGroup>
                <SidebarGroupLabel asChild>
                  <CollapsibleTrigger aria-label={!open && waiting ? `${sec.title}, ${waiting} waiting` : undefined} className="w-full hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                    {sec.title}
                    {!open && hasActive && <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-sidebar-primary" aria-hidden="true" />}
                    {!open && waiting > 0 && <span className="ml-1.5 rounded-full bg-sidebar-primary/10 px-1.5 text-[11px] tabular-nums text-sidebar-foreground">{shown(waiting)}</span>}
                    <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                  </CollapsibleTrigger>
                </SidebarGroupLabel>
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu>{sec.items.map(item)}</SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}

        {isMobile && (
          <SidebarGroup>
            <MyPlansModule
              user={user}
              learningPlans={learningPlans}
              activePlan={activePlan}
              onSelectPlan={onSelectPlan}
              onStartNewPlan={() => navigate(paths.home)}
              onCloseSidebar={close}
            />
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton isActive={helpActive} aria-label={helpUnread > 0 ? 'Help, a new reply on the help desk' : 'Help'}>
                  <CircleQuestionMark />
                  <span>Help &amp; resources</span>
                  {helpActive && <span className="sr-only"> (you are on a Help page)</span>}
                  {helpUnread > 0 && <span className={`h-2 w-2 shrink-0 rounded-full bg-sidebar-primary ${iconsOnly ? 'absolute right-1 top-1' : ''}`} aria-hidden="true" />}
                  <ChevronsUpDown className="ml-auto" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent data-shell="menu" side={isMobile ? 'top' : 'right'} align="end" sideOffset={4} className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg">
                <DropdownMenuLabel>Help &amp; resources</DropdownMenuLabel>
                {help.map(([label, Icon, to]) => (
                  <DropdownMenuItem key={label} asChild>
                    <Link to={to} state={from} onClick={close}>
                      <Icon />
                      {label}
                      {countOf(to) > 0 && <span className="ml-auto rounded-full bg-primary/10 px-1.5 text-xs tabular-nums">{shown(countOf(to))}</span>}
                    </Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href="https://github.com/razorwill-cmd/learning-with-ai/blob/main/docs/MANUAL.md" target="_blank" rel="noopener noreferrer">
                    <BookText />
                    Complete manual
                    <ExternalLink className="ml-auto" />
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Frame>
  );
});
