
import React, { useState, useRef, useEffect } from 'react';
import { AppUser, LearningPlan, Lesson } from '../types';
import { CurrentPlanDropdown } from './CurrentPlanDropdown';
import { ThemeToggle } from './ThemeToggle';
import { LogoutIcon } from './icons/LogoutIcon';
import { ChatBubbleIcon } from './icons/ChatBubbleIcon';
import { UserCircleIcon } from './icons/UserCircleIcon';
import { SettingsIcon } from './icons/SettingsIcon';
import { Link } from 'react-router-dom';
import { Job } from '../services/db';
import { jobPath, jobTitle } from '../hooks/useJobs';
import { Avatar } from './Avatar';
import { ShieldCheckIcon } from './icons/ShieldCheckIcon';
import { MenuIcon } from './icons/MenuIcon';
import { BellIcon } from './icons/BellIcon';

interface TopBarProps {
  user: AppUser;
  onLogout: () => void;
  onOpenSidebar: () => void;
  onToggleChat: () => void;
  onViewProfile: () => void;
  onViewSettings: () => void;
  onViewAdmin: () => void;
  pendingInvitationCount: number;
  onViewInvitations: () => void;
  job?: Job;
  plan?: LearningPlan | null;
  lesson?: Lesson | null;
  onSelectLesson?: (lesson: Lesson) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  onLogout,
  onOpenSidebar,
  onToggleChat,
  onViewProfile,
  onViewSettings,
  onViewAdmin,
  pendingInvitationCount,
  onViewInvitations,
  job,
  plan,
  lesson,
  onSelectLesson,
}) => {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMenuItemClick = (action: () => void) => {
    action();
    setIsUserMenuOpen(false);
  };

  const item = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium hover:bg-brand-surface-light';
  return (
    <header className="z-20 flex flex-shrink-0 items-center justify-between gap-3 px-3 py-3 sm:px-6 lg:pl-1 lg:pr-5">
      <div className="flex min-w-0 items-center gap-2">
        <button onClick={onOpenSidebar} className="icon-btn lg:hidden" aria-label="Open menu"><MenuIcon className="h-5 w-5" /></button>
        {job && <Link to={jobPath(job)} className="pill min-w-0 max-w-[260px] px-3.5 py-2 hover:text-brand-text"><span className="h-2.5 w-2.5 flex-shrink-0 animate-pulse rounded-full bg-brand-gold" /><span className="truncate">{jobTitle(job)}</span></Link>}
        {onSelectLesson && plan && lesson ? <div className="min-w-0 xl:hidden"><CurrentPlanDropdown plan={plan} activeLesson={lesson} onSelectLesson={onSelectLesson} /></div> : <p className="hidden truncate text-sm sm:block text-brand-text-muted">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>}
      </div>
      <div className="flex flex-shrink-0 items-center gap-2">
        <button onClick={onToggleChat} className="btn-quiet px-4"><ChatBubbleIcon className="h-4 w-4" /><span>Ask the tutor</span></button>
        <button onClick={onViewInvitations} className="icon-btn relative" aria-label={`Invitations, ${pendingInvitationCount} waiting`} title="Invitations">
          <BellIcon className="h-5 w-5" />
          {pendingInvitationCount > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-brand-text px-1 text-xs font-bold text-brand-bg ring-2 ring-brand-bg">{pendingInvitationCount > 9 ? '9+' : pendingInvitationCount}</span>}
        </button>
        <ThemeToggle />
        <div ref={menuRef} className="relative" onKeyDown={e => e.key === 'Escape' && setIsUserMenuOpen(false)}>
          <button onClick={() => setIsUserMenuOpen(v => !v)} className="flex items-center gap-2 rounded-full p-1 hover:bg-brand-surface-light" aria-haspopup="true" aria-expanded={isUserMenuOpen} aria-label="Account menu"><Avatar avatar={user.avatar} className="h-9 w-9 rounded-full" /><span className="hidden max-w-[130px] truncate pr-2 text-sm md:block">{user.name}</span></button>
          {isUserMenuOpen && (
            <div className="card absolute right-0 top-full z-30 mt-2 w-60 p-2 shadow-float">
              <p className="truncate px-3 pb-2 pt-1 font-semibold">{user.name}</p>
              <button className={item} onClick={() => handleMenuItemClick(onViewProfile)}><UserCircleIcon className="h-5 w-5" />Profile</button>
              <button className={item} onClick={() => handleMenuItemClick(onViewSettings)}><SettingsIcon className="h-5 w-5" />Settings</button>
              {user.isAdmin && <button className={item} onClick={() => handleMenuItemClick(onViewAdmin)}><ShieldCheckIcon className="h-5 w-5" />Admin</button>}
              <button className={`${item} text-brand-bad`} onClick={onLogout}><LogoutIcon className="h-5 w-5" />Sign out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
