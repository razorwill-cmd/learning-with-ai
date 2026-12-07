import React, { useEffect, useState } from 'react';
import { AppUser, LearningPlan, Lesson } from '../types';
import { CurrentPlanDropdown } from './CurrentPlanDropdown';
import { AppearanceButton } from './Appearance';
import { LogoutIcon } from './icons/LogoutIcon';
import { ChatBubbleIcon } from './icons/ChatBubbleIcon';
import { ChatBubbleLeftRightIcon } from './icons/ChatBubbleLeftRightIcon';
import { UserCircleIcon } from './icons/UserCircleIcon';
import { SettingsIcon } from './icons/SettingsIcon';
import { Link } from 'react-router-dom';
import { Job } from '../services/db';
import { jobPath, jobTitle } from '../hooks/useJobs';
import { Avatar } from './Avatar';
import { ShieldCheckIcon } from './icons/ShieldCheckIcon';
import { MenuIcon } from './icons/MenuIcon';
import { NotificationCenter } from './NotificationCenter';
import { Menu, menuItem } from './Menu';

export interface Crumb { label: string; to?: string }

interface TopBarProps {
  user: AppUser;
  crumbs: Crumb[];
  onLogout: () => void;
  onOpenSidebar: () => void;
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

export const TopBar: React.FC<TopBarProps> = ({
  user,
  crumbs,
  onLogout,
  onOpenSidebar,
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
    <header data-shell="bar" className="sheen z-20 flex flex-shrink-0 items-center justify-between gap-3 border-b border-brand-border bg-brand-bar px-3 py-2.5 sm:px-6 lg:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <button onClick={onOpenSidebar} className="icon-btn lg:hidden" aria-label="Open menu"><MenuIcon className="h-5 w-5" /></button>
        {picker && <div className="min-w-0 xl:hidden"><CurrentPlanDropdown plan={plan!} activeLesson={lesson!} onSelectLesson={onSelectLesson!} /></div>}
        {crumbs.length > 0 && (
          <nav aria-label="You are here" className={`min-w-0 ${picker ? 'hidden xl:block' : 'hidden sm:block'}`}>
            <ol className="flex min-w-0 items-center gap-2 text-sm">
              {crumbs.map((c, i) => (
                <li key={i} className="flex min-w-0 items-center gap-2">
                  {i > 0 && <span className="text-brand-text-muted" aria-hidden="true">/</span>}
                  {c.to ? <Link to={c.to} className="truncate text-brand-text-muted hover:text-brand-text">{c.label}</Link> : <span className="truncate font-medium" aria-current="page">{c.label}</span>}
                </li>
              ))}
            </ol>
          </nav>
        )}
        {job && <Link to={jobPath(job)} className="pill min-w-0 max-w-[260px] px-3.5 py-2 hover:text-brand-text"><span className="h-2.5 w-2.5 flex-shrink-0 animate-pulse rounded-full bg-brand-gold" /><span className="truncate">{jobTitle(job)}</span></Link>}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2">
        {offline && (
          <span className="rounded-full border border-brand-gold/40 bg-brand-gold/15 px-2.5 py-1 text-xs font-medium text-brand-gold-text" title="You are offline — cached courses, lessons, flashcards, and notes remain available.">
            Offline mode
          </span>
        )}
        {installPrompt && (
          <button type="button" onClick={handleInstall} className="btn-quiet px-3 text-xs" title="Install as an offline-ready app">
            Install app
          </button>
        )}
        {search}
        {showDmButton && onToggleDm && (
          <button
            type="button"
            onClick={onToggleDm}
            className="btn-quiet relative px-3 sm:px-3.5"
            aria-label={dmUnread > 0 ? `Messages, ${dmUnread} unread` : 'Messages'}
            title="Private Admin ↔ Learner messages"
          >
            <ChatBubbleLeftRightIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Messages</span>
            {dmUnread > 0 && (
              <span className="ml-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-gold px-1 text-[10px] font-bold text-brand-ink">
                {dmUnread > 9 ? '9+' : dmUnread}
              </span>
            )}
          </button>
        )}
        <button onClick={onToggleChat} className="btn-quiet px-3 sm:px-4" aria-label="Ask the tutor"><ChatBubbleIcon className="h-4 w-4" /><span className="hidden sm:inline">Ask the tutor</span></button>
        <NotificationCenter
          pendingInvitationCount={pendingInvitationCount}
          onViewInvitations={onViewInvitations}
          onViewSettings={onViewSettings}
        />
        <div className="hidden sm:block"><AppearanceButton variant="icon" /></div>
        <Menu
          ariaLabel="Account menu"
          buttonClassName="flex items-center gap-2 rounded-full p-1 hover:bg-brand-surface-light"
          label={<><Avatar avatar={user.avatar} className="h-9 w-9 rounded-full" /><span className="hidden max-w-[130px] truncate pr-2 text-sm md:block">{user.username || user.name}</span></>}
        >
          <p className="truncate px-3 pb-2 pt-1 font-semibold">{user.username || user.name}</p>
          <button className={menuItem} onClick={onViewProfile}><UserCircleIcon className="h-5 w-5" />Profile</button>
          <button className={menuItem} onClick={onViewSettings}><SettingsIcon className="h-5 w-5" />Settings</button>
          {user.isAdmin && <button className={menuItem} onClick={onViewAdmin}><ShieldCheckIcon className="h-5 w-5" />Admin</button>}
          <button className={`${menuItem} text-brand-bad`} onClick={onLogout}><LogoutIcon className="h-5 w-5" />Sign out</button>
        </Menu>
      </div>
    </header>
  );
};
