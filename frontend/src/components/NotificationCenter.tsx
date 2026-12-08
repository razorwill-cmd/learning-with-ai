import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { BellIcon } from './icons/BellIcon';
import { notify } from './Toast';
import { loadNotificationPrefs, NOTIF_PREFS_EVENT, NotificationPrefs } from '../lib/notificationPrefs';

interface NotificationCenterProps {
  pendingInvitationCount: number;
  onViewInvitations: () => void;
  onViewSettings: () => void;
}

type FilterTab = 'all' | 'unread' | 'messages' | 'study';

const READ_KEY = 'lwa:read-notifications';

const loadRead = (): Set<string> => {
  try {
    const raw = JSON.parse(localStorage.getItem(READ_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(-200) : []);
  } catch {
    return new Set();
  }
};

const saveRead = (set: Set<string>) => {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify([...set].slice(-200)));
  } catch { /* ignore */ }
};

const KIND_META: Record<db.NotificationKind, { label: string; dot: string; pill: string }> = {
  dm: { label: 'Private DM', dot: 'bg-brand-accent', pill: 'bg-brand-accent/15 text-brand-gold-text' },
  invitation: { label: 'Invitation', dot: 'bg-purple-400', pill: 'bg-purple-500/15 text-purple-400' },
  forum_reply: { label: 'Forum', dot: 'bg-sky-400', pill: 'bg-sky-500/15 text-sky-400' },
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
  pendingInvitationCount,
  onViewInvitations,
  onViewSettings,
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<db.AppNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadRead());
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [tab, setTab] = useState<FilterTab>('all');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPrefs = () => setPrefs(loadNotificationPrefs());
    window.addEventListener(NOTIF_PREFS_EVENT, onPrefs);
    return () => window.removeEventListener(NOTIF_PREFS_EVENT, onPrefs);
  }, []);

  const refresh = () => {
    db.getNotifications()
      .then(setItems)
      .catch(() => undefined);
  };

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 30_000);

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
    if (!open) return;
    refresh();
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markRead = (id: string) => {
    setReadIds(prev => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveRead(next);
      return next;
    });
  };

  const markAllRead = () => {
    setReadIds(prev => {
      const next = new Set(prev);
      items.forEach(i => next.add(i.id));
      saveRead(next);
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
      if (tab === 'messages') return i.kind === 'dm' || i.kind === 'forum_reply' || i.kind === 'invitation';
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
    navigate(n.to);
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        title="Notifications"
        className="icon-btn relative"
      >
        <BellIcon className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-brand-accent px-1 text-[10px] font-bold text-brand-on-accent ring-2 ring-brand-bar">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="card absolute right-0 top-full z-50 mt-2 flex w-[340px] max-w-[92vw] flex-col overflow-hidden shadow-float sm:w-[390px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-brand-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-brand-text">Notifications</h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-brand-accent/15 px-2 py-0.5 text-[11px] font-semibold text-brand-gold-text">
                  {unreadCount} new
                </span>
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
          <div className="flex items-center gap-1 border-b border-brand-border bg-brand-surface-light/35 px-3 py-2 text-xs">
            {([
              ['all', 'All'],
              ['unread', 'Unread'],
              ['messages', 'Messages'],
              ['study', 'Study'],
            ] as const).map(([k, lbl]) => (
              <button
                aria-pressed={tab === k}
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                  tab === k
                    ? 'chip-on'
                    : 'text-brand-text-muted hover:text-brand-text'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Notification list */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-brand-border">
            {filtered.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-brand-text">All caught up</p>
                <p className="mt-1 text-xs text-brand-text-muted">
                  Direct messages, forum replies, invitations, and study reminders will show up here.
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
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.pill}`}>
                          {meta.label}
                        </span>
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
          <div className="flex items-center justify-between border-t border-brand-border bg-brand-surface-light/30 px-4 py-2.5 text-xs">
            <button
              type="button"
              onClick={() => { setOpen(false); onViewInvitations(); }}
              className="text-brand-text-muted hover:text-brand-text hover:underline"
            >
              Invitations{pendingInvitationCount > 0 ? ` (${pendingInvitationCount})` : ''}
            </button>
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
        </div>
      )}
    </div>
  );
};
