import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { Menu, menuItem } from './Menu';

const weekday = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' });

// Dashboard: a small tag with the days in a row (never a big zero); it opens the last 7 days and the reminder setting.
export const StreakTag: React.FC = () => {
  const [s, setS] = useState<db.Streak | null>(null);
  useEffect(() => { db.getStreak().then(setS).catch(() => undefined); }, []);
  if (!s) return null;
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  const label = s.current ? `${days(s.current)} in a row` : 'Start a streak today';
  const line = s.today ? 'Done for today. Nice work.' : s.current ? 'Learn something today to keep it going.' : 'Finish a lesson or a review to start one.';
  return (
    <Menu place="below-start" panelClassName="w-72" buttonClassName={`pill px-3.5 py-1.5 hover:text-brand-text ${s.today ? 'text-brand-text' : ''}`}
      label={<><span className={`h-2 w-2 rounded-full ${s.today ? 'bg-brand-gold' : 'border border-brand-text-muted'}`} aria-hidden="true" />{label}</>}>
      <div className="space-y-4 p-2">
        <p className="text-sm">{line}{s.best > s.current ? ` Best: ${days(s.best)}.` : ''}</p>
        <ol className="flex justify-between" aria-label="The last 7 days">
          {s.week.map((d, i) => (
            <li key={d.day} className="flex flex-col items-center gap-1" title={new Date(d.day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })}>
              <span className={`h-6 w-6 rounded-full border ${d.active ? 'border-brand-gold bg-brand-gold' : i === 6 ? 'border-dashed border-brand-gold/70' : 'border-brand-border'}`} aria-label={d.active ? 'learned' : 'no learning'} />
              <span className="text-xs text-brand-text-muted">{weekday(d.day)}</span>
            </li>
          ))}
        </ol>
        <Link to={paths.settings + '#reminders'} className={menuItem}>Reminders</Link>
      </div>
    </Menu>
  );
};

const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

// Settings: a daily reminder in this browser, at a chosen hour, only on days without learning yet.
export const ReminderSettings: React.FC = () => {
  const [state, setState] = useState<{ on: boolean; hour: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const sub = async () => (await navigator.serviceWorker.register('/sw.js')).pushManager.getSubscription();
  useEffect(() => {
    if (!supported()) return;
    (async () => { const s = await sub(); setState(s ? { hour: 19, ...(await db.reminderStatus(s.endpoint)) } as { on: boolean; hour: number } : { on: false, hour: 19 }); })().catch(() => setState({ on: false, hour: 19 }));
  }, []);
  if (!supported()) return <p className="text-sm text-brand-text-muted">This browser cannot show reminders.</p>;
  if (!state) return null;

  const turnOn = async (hour: number) => {
    setBusy(true); setNote('');
    try {
      if (await Notification.requestPermission() !== 'granted') { setNote('Notifications are blocked for this site. Allow them in your browser\'s site settings, then try again.'); return; }
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const s = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64((await db.reminderKey()).key) });
      await db.saveReminder(s.toJSON(), hour);
      setState({ on: true, hour });
    } catch (e: any) { setNote(e?.message || 'Reminders could not be turned on.'); } finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true); setNote('');
    try { const s = await sub(); if (s) { await db.reminderOff(s.endpoint); await s.unsubscribe(); } setState({ ...state, on: false }); } catch (e: any) { setNote(e?.message || 'That did not work.'); } finally { setBusy(false); }
  };
  const test = async () => { setNote(''); try { const s = await sub(); if (s) { await db.testReminder(s.endpoint); setNote('Sent. It should appear in a moment.'); } } catch (e: any) { setNote(e?.message || 'The test could not be sent.'); } };

  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" role="switch" className="mt-1 h-4 w-4 accent-[rgb(var(--accent))]" checked={state.on} disabled={busy} onChange={e => (e.target.checked ? turnOn(state.hour) : turnOff())} />
        <span><span className="block font-medium">Daily reminder in this browser</span><span className="block text-sm text-brand-text-muted">Only on days you have not learned anything yet.</span></span></label>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="reminder-hour" className="text-brand-text-muted">At</label>
        <select id="reminder-hour" className="field-sm w-auto" value={state.hour} disabled={busy} onChange={e => { const h = Number(e.target.value); if (state.on) turnOn(h); else setState({ ...state, hour: h }); }}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </select>
        {state.on && <button onClick={test} className="btn-quiet px-3 py-1.5">Send a test</button>}
      </div>
      {note && <p role="status" className="mt-2 text-sm text-brand-text-muted">{note}</p>}
    </div>
  );
};
