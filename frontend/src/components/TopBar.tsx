import React, { Fragment, useEffect, useState } from 'react';
import { ChevronDown, Download, House, LogOut, MessagesSquare, Settings, ShieldCheck, Sparkles, User, WifiOff } from 'lucide-react';
import { SidebarTrigger, useSidebar } from '@/src/components/ui/sidebar';
import { Modal } from './Modal';
import { paths } from '../lib/paths';
import { Button } from '@/src/components/ui/button';
import { Badge, badgeVariants } from '@/src/components/ui/badge';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/src/components/ui/breadcrumb';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/src/components/ui/dropdown-menu';
import { AppUser, LearningPlan, Lesson } from '../types';
import { CurrentPlanDropdown } from './CurrentPlanDropdown';
import { AppearanceButton } from './Appearance';
import { Link } from 'react-router-dom';
import { Job } from '../services/db';
import { jobPath, jobTitle } from '../hooks/useJobs';
import { Avatar } from './Avatar';
import { NotificationCenter } from './NotificationCenter';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// The browser can offer installation while the sign-in screen is still visible.
let pendingInstall: InstallPrompt | undefined;
let installed = false;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    pendingInstall = e as InstallPrompt;
  });
  window.addEventListener('appinstalled', () => { installed = true; pendingInstall = undefined; });
}

function InstallApp() {
  const [hidden, setHidden] = useState(() => installed || window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const hide = () => setHidden(true);
    window.addEventListener('appinstalled', hide);
    return () => window.removeEventListener('appinstalled', hide);
  }, []);
  if (hidden) return null;
  const install = async () => {
    const prompt = pendingInstall;
    if (!prompt) { setHelp(true); return; }
    pendingInstall = undefined;
    setBusy(true);
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === 'accepted') setHidden(true);
    } catch { setHelp(true); }
    finally { setBusy(false); }
  };
  return <>
    <Tooltip><TooltipTrigger asChild>
      <Button variant="ghost" size="icon" aria-label="Install app" disabled={busy} onClick={install}><Download /></Button>
    </TooltipTrigger><TooltipContent>Install app</TooltipContent></Tooltip>
    {help && <Modal label="Install app" className="max-w-sm p-6" closeButton onClose={() => setHelp(false)}>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Download className="size-5 text-brand-gold-text" />Install app</h2>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-muted-foreground">
        <p>Your browser hasn’t offered an install prompt. Check its menu for <strong className="text-foreground">Install app</strong> or <strong className="text-foreground">Add to Home Screen</strong>.</p>
        <p>On iPhone or iPad, open the Share menu and look for Add to Home Screen.</p>
        <p>If neither option appears, check whether you already installed the app or try opening the site over HTTPS.</p>
      </div>
      <Button className="mt-5 w-full" onClick={() => setHelp(false)}>Done</Button>
    </Modal>}
  </>;
}

export interface Crumb { label: string; to?: string }

interface TopBarProps {
  user: AppUser;
  crumbs: Crumb[];
  onLogout: () => void;
  onToggleChat: () => void;
  onToggleDm?: () => void;
  dmUnread?: number;
  showDmButton?: boolean;
  onViewProfile: () => void;
  onViewSettings: () => void;
  onViewAdmin: () => void;
  pendingInvitationCount: number;
  onViewInvitations: () => void;
  job?: Job;
  plan?: LearningPlan | null;
  lesson?: Lesson | null;
  onSelectLesson?: (lesson: Lesson) => void;
  search?: React.ReactNode; // the Search button
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  user,
  crumbs,
  onLogout,
  onToggleChat,
  onToggleDm,
  dmUnread = 0,
  showDmButton = false,
  onViewProfile,
  onViewSettings,
  onViewAdmin,
  pendingInvitationCount,
  onViewInvitations,
  job,
  plan,
  lesson,
  onSelectLesson,
  search,
}) => {
  const picker = Boolean(onSelectLesson && plan && lesson); // narrow lesson pages swap the trail for a lesson picker
  const [offline, setOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false));
  const { isMobile, open, openMobile } = useSidebar();

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <header data-shell="bar" className="nav-bar z-20 flex shrink-0 items-center gap-2 border-b">
      <div className="nav-location flex min-w-0 flex-1 items-center">
        <Tooltip><TooltipTrigger asChild>
          <SidebarTrigger aria-label="Show or hide the menu" aria-expanded={isMobile ? openMobile : open} className="size-9 shrink-0 rounded-xl" />
        </TooltipTrigger><TooltipContent>Toggle menu · Ctrl/⌘ B</TooltipContent></Tooltip>
        {picker && <div className="hidden min-w-0 flex-1 sm:block xl:hidden"><CurrentPlanDropdown plan={plan!} activeLesson={lesson!} onSelectLesson={onSelectLesson!} /></div>}
        {crumbs.length > 0 && (
          <Breadcrumb aria-label="You are here" className={`nav-trail min-w-0 ${picker ? 'hidden xl:block' : ''}`}>
            <BreadcrumbList className="flex-nowrap">
              <BreadcrumbItem className="nav-home">
                <BreadcrumbLink asChild><Link to={paths.home} aria-label="Go to dashboard"><House className="size-4" /></Link></BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="nav-home" />
              {crumbs.map((c, i) => (
                <Fragment key={i}>
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem className="min-w-0">
                    {c.to ? <BreadcrumbLink asChild><Link to={c.to} className="truncate">{c.label}</Link></BreadcrumbLink> : <BreadcrumbPage className="truncate font-semibold">{c.label}</BreadcrumbPage>}
                  </BreadcrumbItem>
                </Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        )}
        {job && <Link to={jobPath(job)} aria-label={jobTitle(job)} title={jobTitle(job)}
          className={badgeVariants({ variant: 'outline', className: 'nav-job min-w-0 max-w-[220px] gap-2 py-1 font-normal' })}>
          <span className="size-2 shrink-0 animate-pulse rounded-full bg-primary" /><span className="shimmer truncate">{jobTitle(job)}</span>
        </Link>}
      </div>
      <div className="nav-actions flex shrink-0 items-center">
        {offline && <Badge variant="secondary" role="status" className="nav-offline" title="You are offline. Cached lessons, flashcards and notes remain available.">
          <WifiOff className="size-4" /><span>Offline mode</span>
        </Badge>}
        {search}
        <Tooltip><TooltipTrigger asChild>
          <Button type="button" variant="ghost" className="nav-tutor" onClick={onToggleChat} aria-label="Ask the tutor">
            <Sparkles /><span>Ask the tutor</span>
          </Button>
        </TooltipTrigger><TooltipContent>Ask the tutor</TooltipContent></Tooltip>
        <InstallApp />
        {showDmButton && onToggleDm && (
          <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon" className="relative"
            onClick={onToggleDm} aria-label={dmUnread > 0 ? `Messages, ${dmUnread} unread` : 'Messages'}>
            <MessagesSquare />
            {dmUnread > 0 && <span className="absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">{dmUnread > 9 ? '9+' : dmUnread}</span>}
          </Button></TooltipTrigger><TooltipContent>Private messages</TooltipContent></Tooltip>
        )}
        <NotificationCenter key={user.id} userId={user.id}
          pendingInvitationCount={pendingInvitationCount}
          onViewInvitations={onViewInvitations}
          onViewSettings={onViewSettings}
        />
        <AppearanceButton variant="icon" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" className="nav-account gap-2 rounded-full p-1" aria-label="Account menu">
              <Avatar avatar={user.avatar} className="h-8 w-8 rounded-full" />
              <span className="nav-name max-w-[110px] truncate text-sm font-medium">{user.username || user.name}</span>
              <ChevronDown className="nav-name text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent data-shell="menu" align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <span className="block truncate text-sm font-medium">{user.name || user.username}</span>
              {user.username && user.name && <span className="block truncate text-xs text-muted-foreground">@{user.username}</span>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onViewProfile}><User />Profile</DropdownMenuItem>
            <DropdownMenuItem onSelect={onViewSettings}><Settings />Settings</DropdownMenuItem>
            {user.isAdmin && <DropdownMenuItem onSelect={onViewAdmin}><ShieldCheck />Admin</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onLogout} className="text-destructive focus:text-destructive"><LogOut />Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
});
