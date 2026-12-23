import React, { useEffect, useRef, useState } from 'react';
import {
  AtSign, BellOff, BellRing, BookOpenCheck, CalendarClock, CheckCheck, CircleCheck, GraduationCap,
  Inbox, Lightbulb, Mail, MailOpen, MessagesSquare, MessageSquareReply, Search, Settings2,
  Target, Undo2, UserPlus, Video, X,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import { useNavigate } from 'react-router-dom';
import { paths } from '../lib/paths';
import * as db from '../services/db';
import { BellIcon } from './icons/BellIcon';
import { notify } from './Toast';
import { loadNotificationPrefs, NOTIF_PREFS_EVENT, NOTIF_PREFS_KEY, NotificationPrefs } from '../lib/notificationPrefs';
import { Button } from '@/src/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface NotificationCenterProps {
  userId: string;
  pendingInvitationCount: number;
  onViewInvitations: () => void;
}

const filters = ['All', 'Unread', 'Community', 'Messages', 'Study'] as const;
type FilterTab = typeof filters[number];

const READ_KEY = 'lwa:read-notifications';

const loadRead = (userId: string): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(READ_KEY + ':' + userId) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(-200) : []);
  } catch {
    return new Set();
  }
};

const saveRead = (userId: string, set: Set<string>) => {
  try {
    localStorage.setItem(READ_KEY + ':' + userId, JSON.stringify([...set].slice(-200)));
  } catch { /* ignore */ }
};

const KIND_META = {
  dm: { label: 'Inbox', Icon: Inbox, group: 'Messages' },
  invitation: { label: 'Invitation', Icon: UserPlus, group: 'Messages' },
  forum_reply: { label: 'Reply', Icon: MessageSquareReply, group: 'Community' },
  forum_follow: { label: 'Following', Icon: MessagesSquare, group: 'Community' },
  forum_mention: { label: 'Mention', Icon: AtSign, group: 'Community' },
  forum_request: { label: 'Request update', Icon: Lightbulb, group: 'Community' },
  review: { label: 'Review', Icon: BookOpenCheck, group: 'Study' },
  weak_spots: { label: 'Weak spots', Icon: Target, group: 'Study' },
  planner: { label: 'Planner', Icon: CalendarClock, group: 'Study' },
} satisfies Record<db.NotificationKind, { label: string; Icon: typeof Inbox; group: FilterTab }>;

const describe = (item: db.AppNotification) => {
  if (item.to === paths.liveChat) return { label: 'Live Meet', Icon: Video, group: 'Messages' };
  if (item.id.startsWith('cohort:')) return { label: 'Assignment', Icon: GraduationCap, group: 'Study' };
  return KIND_META[item.kind];
};

const relativeTime = (ts: number) => {
  const diff = Date.now() - ts;
  const mins = Math.floor(Math.abs(diff) / 60_000);
  if (mins < 1) return 'Now';
  const time = mins < 60 ? `${mins}m` : mins < 1440 ? `${Math.floor(mins / 60)}h` : `${Math.floor(mins / 1440)}d`;
  return diff < 0 ? `In ${time}` : `${time} ago`;
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  userId, pendingInvitationCount,
  onViewInvitations,
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<db.AppNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadRead(userId));
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [tab, setTab] = useState<FilterTab>('All');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [undoIds, setUndoIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPrefs = () => setPrefs(loadNotificationPrefs());
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === NOTIF_PREFS_KEY) onPrefs();
      if (!event.key || event.key === READ_KEY + ':' + userId) {
        setReadIds(loadRead(userId));
        setUndoIds([]);
      }
    };
    window.addEventListener(NOTIF_PREFS_EVENT, onPrefs);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(NOTIF_PREFS_EVENT, onPrefs);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const [failed, setFailed] = useState(false);
  const version = useRef(0);
  const refresh = () => {
    const current = ++version.current;
    db.getNotifications()
      .then(next => {
        if (current !== version.current) return;
        setItems(next);
        setLoaded(true);
        setFailed(false);
      }).catch(() => { if (current === version.current) setFailed(true); });
  };

  useEffect(() => {
    refresh();
    window.addEventListener('lwa:inbox-changed', refresh);
    const id = window.setInterval(() => { if (!document.hidden) refresh(); }, 30_000);

    // Real-time SSE push for instant meeting, Live Chat, and DM notifications
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/notifications/stream', { withCredentials: true });
      const handlePush = (ev: MessageEvent) => {
        refresh();
        window.dispatchEvent(new Event('lwa:features-changed'));
        try {
          const data = JSON.parse(ev.data || '{}') as { toast?: string };
          if (data.toast) notify(data.toast);
        } catch {
          /* ignore */
        }
      };
      es.addEventListener('forum-alert', refresh);
      es.addEventListener('forum-change', (event: MessageEvent) => {
        const { postId } = JSON.parse(event.data);
        window.dispatchEvent(new CustomEvent('lwa:forum-change', { detail: postId }));
      });
      es.addEventListener('meeting', handlePush);
      es.addEventListener('features', handlePush);
      es.addEventListener('dm', (ev: MessageEvent) => {
        window.dispatchEvent(new Event('lwa:dm-received'));
        handlePush(ev);
      });
      es.addEventListener('cohort', handlePush);
      es.addEventListener('inbox', (ev: MessageEvent) => {
        window.dispatchEvent(new Event('lwa:inbox-pushed'));
        handlePush(ev);
      });
    } catch {
      /* fallback to polling */
    }

    return () => {
      window.removeEventListener('lwa:inbox-changed', refresh);
      window.clearInterval(id);
      es?.close();
    };
  }, []);

  useEffect(() => {
    if (open) {
      refresh();
    } else {
      setQuery('');
      setSearching(false);
      setUndoIds([]);
      setTab('All');
    }
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo(0, 0);
  }, [tab, query]);

  const updateRead = (ids: string[], read: boolean, allowUndo = false) => {
    const next = new Set(readIds);
    for (const id of ids) {
      if (read) next.add(id);
      else next.delete(id);
    }
    setReadIds(next);
    saveRead(userId, next);
    setUndoIds(allowUndo ? ids : []);
  };

  // Pending invitations remain actionable after reading. Only actual unread alerts count on the bell.
  const enabled = items.filter(item => prefs[item.kind] !== false);
  const unread = enabled.filter(item => !readIds.has(item.id));
  const term = query.trim().toLowerCase();
  const filtered = enabled.filter(item => {
    const { label, group } = describe(item);
    if (tab === 'Unread' ? readIds.has(item.id) : tab !== 'All' && tab !== group) return false;
    return !term || [item.title, item.body, label].some(text => text.toLowerCase().includes(term));
  });
  const groups = [
    { label: 'New', entries: filtered.filter(item => !readIds.has(item.id)) },
    { label: 'Read', entries: filtered.filter(item => readIds.has(item.id)) },
  ];
  const muted = !Object.values(prefs).some(Boolean);

  const openNotification = (n: db.AppNotification) => {
    updateRead([n.id], true);
    setOpen(false);
    if (n.to.startsWith('#dm:')) {
      window.dispatchEvent(new CustomEvent('lwa:open-dm', { detail: { peerId: n.to.slice(4) } }));
      return;
    }
    if (n.kind.startsWith('forum_')) window.dispatchEvent(new CustomEvent('lwa:forum-change'));
    navigate(n.to);
  };

  const emptyTitle = term ? 'No matching alerts' : muted ? 'Alerts are off'
    : tab === 'All' || tab === 'Unread' ? 'All caught up' : `No ${tab.toLowerCase()} alerts`;
  const EmptyIcon = term ? Search : muted ? BellOff : CircleCheck;
  const shortcuts = [
    { label: 'Invitations', Icon: UserPlus, action: onViewInvitations },
    { label: 'Forum', Icon: MessagesSquare, action: () => navigate(paths.forum) },
    { label: 'Messages', Icon: Mail, action: () => window.dispatchEvent(new CustomEvent('lwa:open-dm')) },
    { label: 'Preferences', Icon: Settings2, action: () => navigate(paths.settings + '#alerts') },
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip><TooltipTrigger asChild><PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative text-muted-foreground"
          aria-label={unread.length ? `Notifications, ${unread.length} unread` : 'Notifications'}>
          <BellIcon className="h-5 w-5" />
          {unread.length > 0 && (
            <span className="absolute -right-0.5 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-brand-accent px-1 text-[10px] font-bold text-brand-on-accent ring-2 ring-brand-bar">
              {unread.length}
            </span>
          )}
        </Button>
      </PopoverTrigger></TooltipTrigger><TooltipContent>Notifications</TooltipContent></Tooltip>

      <PopoverContent data-shell="menu" align="end" sideOffset={8} collisionPadding={8}
        aria-label="Notification center"
        className="flex max-h-[min(86dvh,var(--radix-popover-content-available-height))] w-[466px] max-w-[calc(100vw-16px)] flex-col gap-0 overflow-y-auto rounded-2xl p-0 shadow-xl">
        <header className="shrink-0 space-y-2 border-b bg-gradient-to-br from-primary/10 via-transparent to-transparent p-3">
          <div className="flex items-center gap-2">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/25 bg-gradient-to-br from-primary/20 to-primary/5 text-brand-gold-text shadow-sm max-[360px]:hidden">
              <BellRing className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold tracking-tight">Notifications</h2>
              <div className="text-xs tabular-nums text-muted-foreground" role="status">
                {loaded ? `${unread.length} unread · ${enabled.length} total` : failed ? 'Offline' : 'Loading…'}
              </div>
            </div>
            {undoIds.length > 0 ? (
              <Button variant="ghost" size="sm" className="gap-1 px-2 text-brand-gold-text" onClick={() => updateRead(undoIds, false)}>
                <Undo2 />Undo
              </Button>
            ) : unread.length > 0 && (
              <Button variant="ghost" size="sm" className="gap-1 px-1 text-brand-gold-text" onClick={() => updateRead(unread.map(item => item.id), true, true)}>
                <CheckCheck className="max-[400px]:hidden" />Mark all read
              </Button>
            )}
            <div className="flex">
              <Button variant="ghost" size="icon" aria-label="Search notifications" aria-expanded={searching}
                className={searching ? 'bg-primary/10 text-brand-gold-text' : 'text-muted-foreground'}
                onClick={() => { setSearching(!searching); setQuery(''); }}>
                <Search />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Close notifications" className="text-muted-foreground" onClick={() => setOpen(false)}><X /></Button>
            </div>
          </div>
          {searching && (
            <input autoFocus type="search" aria-label="Search alerts" placeholder="Search alerts…"
              value={query} onChange={e => setQuery(e.target.value)}
              className="h-10 w-full rounded-xl border bg-background px-3 text-base outline-none focus:ring-1 focus:ring-primary sm:text-sm" />
          )}
          <ToggleGroup type="single" value={tab} variant="segmented" size="auto" aria-label="Filter notifications"
            className="w-full flex-wrap gap-0.5 rounded-xl border bg-brand-well/75 p-1">
            {filters.map(filter => (
              <ToggleGroupItem key={filter} value={filter} onClick={() => setTab(filter)}
                className="min-h-8 flex-auto rounded-lg px-1.5 text-xs data-[state=on]:text-brand-gold-text data-[state=on]:ring-1 data-[state=on]:ring-primary/30">
                {filter}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </header>

        <div ref={listRef} className="max-h-[452px] min-h-24 overflow-y-auto overscroll-contain bg-brand-well/40 px-2 pb-2">
          {failed && <div role="alert" className="flex items-center justify-between gap-2 p-3 text-xs">
            Couldn’t refresh notifications.<Button size="sm" variant="outline" onClick={refresh}>Retry</Button>
          </div>}
          {!loaded && !failed && <p className="py-8 text-center text-sm text-muted-foreground">Checking for alerts…</p>}
          {loaded && !failed && !filtered.length && (
            <div className="px-4 py-8 text-center">
              <EmptyIcon className="mx-auto mb-2 size-7 text-brand-gold-text" />
              <p className="text-sm font-semibold">{emptyTitle}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {term ? 'Try a different keyword or filter.' : muted ? 'Choose which alerts to receive in Preferences.'
                  : tab === 'Unread' ? 'You’ve read all your notifications.' : 'New notifications will appear here.'}
              </p>
              {(term || tab !== 'All') && !muted && (
                <Button variant="link" size="sm" onClick={() => { setTab('All'); setQuery(''); }}>Show all alerts</Button>
              )}
            </div>
          )}
          {groups.map(({ label, entries }) => entries.length > 0 && (
            <section key={label} aria-label={label} className="space-y-1.5">
              <h3 className="px-2 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {label} · {entries.length}
              </h3>
              {entries.map(item => {
                const isNew = !readIds.has(item.id);
                const { label: category, Icon } = describe(item);
                const action = isNew ? 'Mark as read' : 'Mark as unread';
                return (
                  <div key={item.id} className={`flex items-center rounded-xl border bg-card transition-colors hover:border-primary/50 ${isNew ? 'border-primary/25 bg-gradient-to-r from-primary/[.07] to-transparent' : ''}`}>
                    <button type="button" onClick={() => openNotification(item)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl py-3 pl-3 text-left focus-visible:outline-offset-[-2px]">
                      <span className={`relative grid size-9 shrink-0 place-items-center rounded-xl ${isNew ? 'bg-primary/10 text-brand-gold-text' : 'bg-muted text-muted-foreground'}`}>
                        <Icon className="size-[18px]" />
                        {isNew && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card"><span className="sr-only">Unread notification</span></span>}
                      </span>
                      <span className="min-w-0 flex-1 space-y-0.5 [overflow-wrap:anywhere]">
                        <span className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                          <span className={isNew ? 'font-medium text-brand-gold-text' : 'text-muted-foreground'}>{category}</span>
                          <time className="text-[11px] tabular-nums text-muted-foreground" title={new Date(item.createdAt).toLocaleString()}>{relativeTime(item.createdAt)}</time>
                        </span>
                        <span className={`block text-sm leading-snug ${isNew ? 'font-semibold' : 'font-medium'}`}>{item.title}</span>
                        {item.body && <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.body}</span>}
                      </span>
                    </button>
                    <Button variant="ghost" size="icon" className="mx-1 size-10 shrink-0 text-muted-foreground hover:text-brand-gold-text"
                      title={action} aria-label={`${action} — ${item.title}`} onClick={() => updateRead([item.id], isNew)}>
                      {isNew ? <MailOpen /> : <Mail />}
                    </Button>
                  </div>
                );
              })}
            </section>
          ))}
        </div>

        <footer className="grid shrink-0 grid-cols-4 border-t bg-card p-1.5">
          {shortcuts.map(({ label, Icon, action }) => (
            <button type="button" key={label} className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-[11px] font-medium text-muted-foreground hover:bg-primary/10 hover:text-brand-gold-text sm:text-xs"
              onClick={() => { setOpen(false); action(); }}>
              <span className="relative">
                <Icon className="size-4" />
                {label === 'Invitations' && pendingInvitationCount > 0 && (
                  <span className="absolute -top-1 left-full ml-1 text-[10px] font-semibold text-brand-gold-text">{pendingInvitationCount}</span>
                )}
              </span>
              {label}
            </button>
          ))}
        </footer>
      </PopoverContent>
    </Popover>
  );
};
