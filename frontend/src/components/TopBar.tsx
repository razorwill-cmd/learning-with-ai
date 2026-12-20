import React, { Fragment, useEffect, useState } from 'react';
import { LogOut, MessageSquare, MessagesSquare, Settings, ShieldCheck, User } from 'lucide-react';
import { SidebarTrigger } from '@/src/components/ui/sidebar';
import { Separator } from '@/src/components/ui/separator';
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
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    const onInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    try {
      installPrompt.prompt();
      await installPrompt.userChoice;
    } catch { /* ignore */ }
    setInstallPrompt(null);
  };

  return (
    <header data-shell="bar" className="z-20 flex h-14 flex-shrink-0 items-center justify-between gap-1.5 border-b bg-brand-bar px-2 sm:gap-3 sm:px-4">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
        <SidebarTrigger aria-label="Show or hide the menu" />
        <Separator orientation="vertical" className="mr-1 hidden h-4 sm:block" />
        {picker && <div className="hidden min-w-0 flex-1 sm:block xl:hidden"><CurrentPlanDropdown plan={plan!} activeLesson={lesson!} onSelectLesson={onSelectLesson!} /></div>}
        {crumbs.length > 0 && (
          <Breadcrumb aria-label="You are here" className={`min-w-0 ${picker ? 'hidden xl:block' : 'hidden sm:block'}`}>
            <BreadcrumbList className="flex-nowrap">
              {crumbs.map((c, i) => (
                <Fragment key={i}>
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem className="min-w-0">
                    {c.to ? <BreadcrumbLink asChild><Link to={c.to} className="truncate">{c.label}</Link></BreadcrumbLink> : <BreadcrumbPage className="truncate">{c.label}</BreadcrumbPage>}
                  </BreadcrumbItem>
                </Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        )}
        {job && <Link to={jobPath(job)} className={badgeVariants({ variant: 'outline', className: 'min-w-0 max-w-[260px] gap-2 py-1 font-normal' })}><span className="h-2 w-2 flex-shrink-0 animate-pulse rounded-full bg-primary" /><span className="shimmer truncate">{jobTitle(job)}</span></Link>}
      </div>
      <div className="flex flex-shrink-0 items-center gap-1 sm:gap-2">
        {offline && (
          <Badge variant="secondary" title="You are offline — cached courses, lessons, flashcards, and notes remain available.">Offline mode</Badge>
        )}
        {installPrompt && (
          <Tooltip><TooltipTrigger asChild><Button type="button" variant="outline" size="sm" onClick={handleInstall}>Install app</Button></TooltipTrigger><TooltipContent>Install as an offline-ready app</TooltipContent></Tooltip>
        )}
        {search}
        {showDmButton && onToggleDm && (
          <Tooltip><TooltipTrigger asChild><Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleDm}
            aria-label={dmUnread > 0 ? `Messages, ${dmUnread} unread` : 'Messages'}
          >
            <MessagesSquare />
            <span className="hidden xl:inline">Messages</span>
            {dmUnread > 0 && <Badge className="h-5 min-w-5 justify-center rounded-full px-1 tabular-nums">{dmUnread > 9 ? '9+' : dmUnread}</Badge>}
          </Button></TooltipTrigger><TooltipContent>Private Admin ↔ Learner messages</TooltipContent></Tooltip>
        )}
        <Tooltip><TooltipTrigger asChild><Button type="button" variant="outline" size="sm" onClick={onToggleChat} aria-label="Ask the tutor"><MessageSquare /><span className="hidden lg:inline">Ask the tutor</span></Button></TooltipTrigger><TooltipContent>Ask the tutor</TooltipContent></Tooltip>
        <NotificationCenter key={user.id} userId={user.id}
          pendingInvitationCount={pendingInvitationCount}
          onViewInvitations={onViewInvitations}
          onViewSettings={onViewSettings}
        />
        <AppearanceButton variant="icon" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" className="h-auto gap-2 rounded-full p-1 pr-1 xl:pr-3" aria-label="Account menu">
              <Avatar avatar={user.avatar} className="h-8 w-8 rounded-full" />
              <span className="hidden max-w-[120px] truncate text-sm font-medium xl:block">{user.username || user.name}</span>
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
