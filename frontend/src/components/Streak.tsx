import React, { useEffect, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Switch } from '@/src/components/ui/switch';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { Menu, menuItem } from './Menu';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';

const weekday = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' });

// Dashboard: a small tag with the days in a row (never a big zero); opens the last 7 days, Streak Freezes, and reminders.
export const StreakTag: React.FC = () => {
  const [s, setS] = useState<db.Streak | null>(null);
  const [freezing, setFreezing] = useState(false);

  const load = () => { db.getStreak().then(setS).catch(() => undefined); };
  useEffect(() => {
    load();
    window.addEventListener('lwa:streak-changed', load);
    return () => window.removeEventListener('lwa:streak-changed', load);
  }, []);

  if (!s) return null;

  const applyFreeze = async (day: 'today' | 'yesterday') => {
    if (freezing) return;
    setFreezing(true);
    try {
      const next = await db.freezeStreakDay(day);
      setS(next);
      notify(day === 'yesterday' ? 'Yesterday rescued with a Streak Freeze!' : 'Rest day active — your streak is protected today.');
    } catch (e: any) {
      notify(e?.message || 'Could not apply Streak Freeze.');
    } finally {
      setFreezing(false);
    }
  };

  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
  const label = s.current ? `${days(s.current)} in a row` : 'Start a streak today';
  const line = s.today
    ? 'Done for today. Nice work.'
    : s.frozenToday
      ? 'Rest day active — your streak is protected today.'
      : s.canRescueYesterday
        ? 'Missed yesterday? Use a Streak Freeze to keep your streak alive.'
        : s.current
          ? 'Learn something today to keep it going.'
          : 'Finish a lesson or a review to start one.';

  const freezesLeft = s.freezesLeft ?? 2;
  const freezesMax = s.freezesMax ?? 2;

  return (
    <Menu
      place="below-start"
      panelClassName="w-80"
      variant="outline"
      buttonClassName={`h-8 rounded-full px-3.5 font-normal text-muted-foreground ${s.today || s.frozenToday ? 'text-foreground' : ''}`}
      label={
        <>
          <span
            className={`h-2 w-2 rounded-full ${
              s.today ? 'bg-brand-gold' : s.frozenToday ? 'bg-sky-400' : s.canRescueYesterday ? 'bg-amber-400' : 'border border-brand-text-muted'
            }`}
            aria-hidden="true"
          />
          {label}
          {s.frozenToday && <span className="ml-1 text-[10px] font-semibold uppercase text-sky-400">Rest</span>}
        </>
      }
    >
      <div className="space-y-3.5 p-2">
        <p className="text-sm">{line}{s.best > s.current ? ` Best: ${days(s.best)}.` : ''}</p>
        <ol className="flex justify-between" aria-label="The last 7 days">
          {s.week.map((d, i) => (
            <li
              key={d.day}
              className="flex flex-col items-center gap-1"
              title={`${new Date(d.day + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })}${d.frozen ? ' (Streak Freeze)' : ''}`}
            >
              <span
                className={`grid h-6 w-6 place-items-center rounded-full border text-[10px] ${
                  d.active
                    ? 'border-brand-gold bg-brand-gold'
                    : d.frozen
                      ? 'border-sky-400 bg-sky-400/20 text-sky-400'
                      : i === 6
                        ? 'border-dashed border-brand-gold/70'
                        : 'border-brand-border'
                }`}
                aria-label={d.active ? 'learned' : d.frozen ? 'streak freeze' : 'no learning'}
              >
                {d.frozen ? '❄' : ''}
              </span>
              <span className="text-xs text-brand-text-muted">{weekday(d.day)}</span>
            </li>
          ))}
        </ol>

        {/* Weekly Streak Freezes / Grace Days */}
        <div className="rounded-lg border border-brand-border bg-brand-text/[.03] p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-brand-text">Streak Freezes</span>
            <span className="tabular-nums text-sky-400 font-semibold">{freezesLeft} / {freezesMax} left this week</span>
          </div>
          <p className="mt-0.5 text-[11px] text-brand-text-muted">
            Life happens — take up to 2 rest days per week without losing your streak.
          </p>
          {s.canRescueYesterday && (
            <Button className="mt-2 w-full py-1.5 text-xs"
              type="button"
              disabled={freezing}
              onClick={() => applyFreeze('yesterday')}
            >
              {freezing ? 'Applying…' : 'Rescue yesterday (use 1 freeze)'}
            </Button>
          )}
          {!s.today && !s.frozenToday && !s.canRescueYesterday && freezesLeft > 0 && s.current > 0 && (
            <Button variant="outline" className="mt-2 w-full py-1.5 text-xs"
              type="button"
              disabled={freezing}
              onClick={() => applyFreeze('today')}
            >
              {freezing ? 'Applying…' : 'Take a rest day (freeze today)'}
            </Button>
          )}
        </div>

        <Link to={paths.settings + '#reminders'} className={menuItem}>Reminders &amp; alerts</Link>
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
      <label className="flex cursor-pointer items-start gap-3"><Switch className="mt-0.5" checked={state.on} disabled={busy} onCheckedChange={on => (on ? turnOn(state.hour) : turnOff())} />
        <span><span className="block font-medium">Daily reminder in this browser</span><span className="block text-sm text-brand-text-muted">Only on days you have not learned anything yet.</span></span></label>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="reminder-hour" className="text-brand-text-muted">At</label>
        <Dropdown id="reminder-hour" className="field-sm w-auto" value={state.hour} disabled={busy} onChange={e => { const h = Number(e.target.value); if (state.on) turnOn(h); else setState({ ...state, hour: h }); }}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </Dropdown>
        {state.on && <Button variant="outline" className="px-3 py-1.5" onClick={test}>Send a test</Button>}
      </div>
      {note && <p role="status" className="mt-2 text-sm text-brand-text-muted">{note}</p>}
    </div>
  );
};
