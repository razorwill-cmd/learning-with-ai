import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import { useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { BellIcon } from './icons/BellIcon';
import { notify } from './Toast';
import { loadNotificationPrefs, NOTIF_PREFS_EVENT, NotificationPrefs } from '../lib/notificationPrefs';
import { Button } from '@/src/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface NotificationCenterProps {
  userId: string;
  pendingInvitationCount: number;
  onViewInvitations: () => void;
  onViewSettings: () => void;
}

type FilterTab = 'all' | 'unread' | 'messages' | 'community' | 'study';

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

const KIND_META: Record<db.NotificationKind, { label: string; dot: string; pill: string }> = {
  dm: { label: 'Private DM', dot: 'bg-brand-accent', pill: 'bg-brand-accent/15 text-brand-gold-text' },
  invitation: { label: 'Invitation', dot: 'bg-purple-400', pill: 'bg-purple-500/15 text-purple-400' },
  forum_reply: { label: 'Forum', dot: 'bg-sky-400', pill: 'bg-sky-500/15 text-sky-400' },
  forum_follow: { label: 'Following', dot: 'bg-primary', pill: 'bg-primary/10 text-brand-gold-text' },
  forum_mention: { label: 'Mention', dot: 'bg-primary', pill: 'bg-primary/10 text-brand-gold-text' },
  forum_request: { label: 'Request update', dot: 'bg-primary', pill: 'bg-primary/10 text-brand-gold-text' },
  review: { label: 'Review', dot: 'bg-emerald-400', pill: 'bg-emerald-500/15 text-emerald-400' },
  weak_spots: { label: 'Weak spots', dot: 'bg-red-400', pill: 'bg-red-500/15 text-red-400' },
  planner: { label: 'Planner', dot: 'bg-amber-400', pill: 'bg-amber-500/15 text-amber-400' },
};

const relativeTime = (ts: number) => {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  userId, pendingInvitationCount,
  onViewInvitations,
  onViewSettings,
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<db.AppNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadRead(userId));
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [tab, setTab] = useState<FilterTab>('all');

  useEffect(() => {
    const onPrefs = () => setPrefs(loadNotificationPrefs());
    window.addEventListener(NOTIF_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(NOTIF_PREFS_EVENT, onPrefs);
  }, []);

  const [failed, setFailed] = useState(false);
  const version = useRef(0);
  const refresh = () => {
    const current = ++version.current;
    db.getNotifications()
      .then(next => {
        if (current !== version.current) return;
        setItems(next);
        setFailed(false);
      }).catch(() => { if (current === version.current) setFailed(true); });
  };

  useEffect(() => {
    refresh();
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
      window.clearInterval(id);
      es?.close();
    };
  }, []);

  useEffect(() => {
    if (open) refresh(); // the Popover handles Escape and a click outside
  }, [open]);

  const markRead = (id: string) => {
    setReadIds(prev => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveRead(userId, next);
      return next;
    });
  };

  const markAllRead = () => {
    setReadIds(prev => {
      const next = new Set(prev);
      items.forEach(i => next.add(i.id));
      saveRead(userId, next);
      return next;
    });
  };

  const enabledItems = useMemo(
    () => items.filter(i => prefs[i.kind] !== false),
    [items, prefs],
  );

  const unreadCount = useMemo(() => {
    const fromItems = enabledItems.filter(i => !readIds.has(i.id)).length;
    return prefs.invitation ? Math.max(fromItems, pendingInvitationCount) : fromItems;
  }, [enabledItems, readIds, pendingInvitationCount, prefs.invitation]);

  const filtered = useMemo(() => {
    return enabledItems.filter(i => {
      if (tab === 'unread') return !readIds.has(i.id);
      if (tab === 'messages') return i.kind === 'dm' || i.kind === 'invitation';
      if (tab === 'community') return i.kind.startsWith('forum_');
      if (tab === 'study') return i.kind === 'review' || i.kind === 'weak_spots' || i.kind === 'planner';
      return true;
    });
  }, [enabledItems, readIds, tab]);

  const openNotification = (n: db.AppNotification) => {
    markRead(n.id);
    setOpen(false);
    if (n.to.startsWith('#dm:')) {
      window.dispatchEvent(new CustomEvent('lwa:open-dm', { detail: { peerId: n.to.slice(4) } }));
      return;
    }
    if (n.kind.startsWith('forum_')) window.dispatchEvent(new CustomEvent('lwa:forum-change'));
    navigate(n.to);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip><TooltipTrigger asChild><PopoverTrigger asChild>
      <Button variant="ghost" size="icon" className="text-muted-foreground relative"
        type="button"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
       
      >
        <BellIcon className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-brand-accent px-1 text-[10px] font-bold text-brand-on-accent ring-2 ring-brand-bar">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </Button>
      </PopoverTrigger></TooltipTrigger><TooltipContent>Notifications</TooltipContent></Tooltip>

        <PopoverContent
          data-shell="menu"
          align="end"
          sideOffset={8}
          aria-label="Notification center"
          className="flex max-h-[min(82dvh,var(--radix-popover-content-available-height))] w-[420px] max-w-[94vw] flex-col gap-0 overflow-hidden p-0"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-brand-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-brand-text">Notifications</h2>
              {unreadCount > 0 && (
                <Badge variant="secondary" className="bg-brand-accent/15 text-[11px] font-semibold text-brand-gold-text">
                  {unreadCount} new
                </Badge>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-medium text-brand-gold-text hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* Filter pills */}
          <ToggleGroup type="single" value={String(tab)} variant="chip" size="auto" className="flex w-full shrink-0 flex-wrap items-center justify-start gap-1 border-b border-brand-border bg-brand-surface-light/35 px-2 py-2 text-xs">
            {([
              ['all', 'All'],
              ['unread', 'Unread'],
              ['community', 'Community'],
              ['messages', 'Messages'],
              ['study', 'Study'],
            ] as const).map(([k, lbl]) => (
              <ToggleGroupItem value={String(k)}
               
                key={k}
               
                onClick={() => setTab(k)}
                className="rounded-full px-2 py-1 font-medium"
              >
                {lbl}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {failed && <div role="alert" className="flex items-center justify-between gap-2 p-3 text-xs">
            Couldn’t refresh notifications.<Button size="sm" variant="outline" onClick={refresh}>Retry</Button>
          </div>}
          {/* Notification list */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-brand-border">
            {failed && !filtered.length ? null : filtered.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-brand-text">All caught up</p>
                <p className="mt-1 text-xs text-brand-text-muted">
                  {tab === 'community' ? 'Mentions, replies, followed discussions and request updates will appear here.' :
                    'Direct messages, community activity, invitations and study reminders will appear here.'}
                </p>
              </div>
            ) : (
              filtered.map(n => {
                const unread = !readIds.has(n.id);
                const meta = KIND_META[n.kind];
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => openNotification(n)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-brand-surface-light ${
                      unread ? 'bg-brand-accent/[.05]' : ''
                    }`}
                  >
                    <span className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${unread ? meta.dot : 'bg-brand-text/20'}`} />
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="secondary" className={`text-[10px] font-semibold uppercase tracking-wide ${meta.pill}`}>
                          {meta.label}
                        </Badge>
                        <span className="text-[11px] tabular-nums text-brand-text-muted">{relativeTime(n.createdAt)}</span>
                      </div>
                      <p className={`mt-1 text-sm leading-snug ${unread ? 'font-semibold text-brand-text' : 'font-medium text-brand-text/85'}`}>
                        {n.title}
                      </p>
                      {n.body && <p className="mt-0.5 line-clamp-2 text-xs text-brand-text-muted">{n.body}</p>}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer links */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-border bg-brand-surface-light/30 px-3 py-2.5 text-xs">
            <button
              type="button"
              onClick={() => { setOpen(false); onViewInvitations(); }}
              className="text-brand-text-muted hover:text-brand-text hover:underline"
            >
              Invitations{pendingInvitationCount > 0 ? ` (${pendingInvitationCount})` : ''}
            </button>
            <button type="button" className="text-brand-gold-text" onClick={() => { setOpen(false); navigate('/forum'); }}>Forum</button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => { setOpen(false); window.dispatchEvent(new CustomEvent('lwa:open-dm')); }}
                className="text-brand-text-muted hover:text-brand-text hover:underline"
              >
                Messages
              </button>
              <button
                type="button"
                onClick={() => { setOpen(false); onViewSettings(); }}
                className="text-brand-text-muted hover:text-brand-text hover:underline"
              >
                Preferences
              </button>
            </div>
          </div>
        </PopoverContent>
    </Popover>
  );
};
