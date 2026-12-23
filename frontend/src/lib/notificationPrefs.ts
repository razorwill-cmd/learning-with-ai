import { NotificationKind } from '../services/db';

export const NOTIF_PREFS_KEY = 'lwa:notif-prefs';
export const NOTIF_PREFS_EVENT = 'lwa:notif-prefs-changed';

export type NotificationPrefs = Record<NotificationKind, boolean>;

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  dm: true,
  invitation: true,
  forum_reply: true,
  forum_mention: true,
  forum_follow: true,
  forum_request: true,
  review: true,
  weak_spots: true,
  planner: true,
};

export const loadNotificationPrefs = (): NotificationPrefs => {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTIF_PREFS_KEY) || '{}');
    return {
      dm: raw.dm !== false,
      invitation: raw.invitation !== false,
      forum_reply: raw.forum_reply !== false,
      forum_mention: raw.forum_mention !== false,
      forum_follow: raw.forum_follow !== false,
      forum_request: raw.forum_request !== false,
      review: raw.review !== false,
      weak_spots: raw.weak_spots !== false,
      planner: raw.planner !== false,
    };
  } catch {
    return { ...DEFAULT_NOTIF_PREFS };
  }
};

export const saveNotificationPrefs = (next: NotificationPrefs) => {
  try {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(NOTIF_PREFS_EVENT));
  } catch {
    /* ignore */
  }
};
