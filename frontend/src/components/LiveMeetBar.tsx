import React, { useEffect, useMemo, useState } from 'react';
import { AppUser } from '../types';
import * as db from '../services/db';
import { notify } from './Toast';

interface LiveMeetBarProps {
  user: AppUser;
  meetings: db.LiveMeeting[];
  onRefresh: () => Promise<void>;
  scheduleOpen: boolean;
  onCloseSchedule: () => void;
  onOpenSchedule: () => void;
}

const formatMeetingTime = (ts: number) =>
  new Date(ts).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const relativeCountdown = (ts: number, now: number) => {
  const diff = ts - now;
  if (diff <= 0) return 'Starting now';
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `Starts in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs < 24) return rem ? `Starts in ${hrs}h ${rem}m` : `Starts in ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `Starts in ${days}d`;
};

const toLocalDatetimeInput = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const downloadIcs = (m: db.LiveMeeting) => {
  const fmt = (ms: number) =>
    new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const start = fmt(m.scheduledAt);
  const end = fmt(m.scheduledAt + m.durationMin * 60_000);
  const joinUrl = m.externalUrl || `https://meet.jit.si/${encodeURIComponent(m.roomSlug)}`;
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Learning with AI//Live Meet//EN',
    'BEGIN:VEVENT',
    `UID:${m.id}@learningwithai`,
    `DTSTAMP:${fmt(Date.now())}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${esc(m.title)}`,
    `DESCRIPTION:${esc(`${m.description ? `${m.description}\n\n` : ''}Join: ${joinUrl}`)}`,
    `LOCATION:${esc(joinUrl)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${m.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'meeting'}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('Downloaded calendar invite (.ics).');
};

export const LiveMeetBar: React.FC<LiveMeetBarProps> = ({
  user,
  meetings,
  onRefresh,
  scheduleOpen,
  onCloseSchedule,
  onOpenSchedule,
}) => {
  const [activeCall, setActiveCall] = useState<db.LiveMeeting | null>(null);
  const [expandedStage, setExpandedStage] = useState(false);
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [busyId, setBusyId] = useState('');

  // Schedule modal form state
  const defaultTomorrow8am = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return toLocalDatetimeInput(d.getTime());
  };
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState(defaultTomorrow8am);
  const [durationMin, setDurationMin] = useState(60);
  const [externalUrl, setExternalUrl] = useState('');
  const [startNow, setStartNow] = useState(false);
  const [announceInChat, setAnnounceInChat] = useState(true);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!scheduleOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseSchedule();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scheduleOpen, onCloseSchedule]);

  const activeOrUpcoming = useMemo(
    () => meetings.filter(m => m.status === 'live' || m.status === 'scheduled'),
    [meetings],
  );
  const featured = activeOrUpcoming[0] || null;
  const displayName = user.username || user.name || 'Learner';

  const joinMeeting = (m: db.LiveMeeting) => {
    if (m.externalUrl) {
      window.open(m.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setActiveCall(m);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    setFormError('');
    try {
      const scheduledAt = startNow ? Date.now() : new Date(dateTime).getTime();
      if (!startNow && Number.isNaN(scheduledAt)) {
        setFormError('Please choose a valid date and time.');
        setCreating(false);
        return;
      }
      const created = await db.createLiveMeeting({
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledAt,
        durationMin,
        externalUrl: externalUrl.trim() || undefined,
        startNow,
        announceInChat,
      });
      await onRefresh();
      setTitle('');
      setDescription('');
      setExternalUrl('');
      setStartNow(false);
      onCloseSchedule();
      notify(startNow ? 'Live conference started & announced!' : 'Meeting scheduled & announced!');
      if (startNow && !created.externalUrl) setActiveCall(created);
    } catch (err: any) {
      setFormError(err?.message || 'Could not schedule meeting.');
    } finally {
      setCreating(false);
    }
  };

  const setStatus = async (m: db.LiveMeeting, status: 'live' | 'ended') => {
    setBusyId(m.id);
    try {
      await db.updateLiveMeetingStatus(m.id, status);
      await onRefresh();
      if (status === 'ended' && activeCall?.id === m.id) setActiveCall(null);
      notify(status === 'live' ? `"${m.title}" is now LIVE!` : `"${m.title}" ended.`);
    } catch (err: any) {
      notify(err?.message || 'Could not update meeting status.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const removeMeeting = async (m: db.LiveMeeting) => {
    setBusyId(m.id);
    try {
      await db.deleteLiveMeeting(m.id);
      if (activeCall?.id === m.id) setActiveCall(null);
      await onRefresh();
      notify('Meeting removed.');
    } catch (err: any) {
      notify(err?.message || 'Could not remove meeting.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const toggleRsvp = async (m: db.LiveMeeting) => {
    setBusyId(m.id);
    try {
      const res = await db.toggleMeetingRsvp(m.id);
      await onRefresh();
      notify(res.rsvped ? `You’re attending "${m.title}"!` : 'RSVP removed.');
    } catch (err: any) {
      notify(err?.message || 'Could not update RSVP.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const jitsiSrc = activeCall
    ? `https://meet.jit.si/${encodeURIComponent(activeCall.roomSlug)}#userInfo.displayName=${encodeURIComponent(JSON.stringify(displayName))}&config.prejoinPageEnabled=true`
    : '';

  return (
    <>
      {/* Embedded Live Conference Video Stage */}
      {activeCall && (
        <section className="card mb-4 overflow-hidden border-brand-gold/60">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-brand-surface-light/50 px-4 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-bad/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-bad">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-bad" aria-hidden="true" />
                In Call
              </span>
              <span className="truncate font-semibold text-brand-text">{activeCall.title}</span>
              <span className="hidden text-brand-text-muted sm:inline">· Hosted by {activeCall.createdByName}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setExpandedStage(v => !v)}
                className="btn-quiet px-2.5 py-1 text-[11px]"
              >
                {expandedStage ? 'Compact view' : 'Expand stage'}
              </button>
              <a
                href={`https://meet.jit.si/${encodeURIComponent(activeCall.roomSlug)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-quiet px-2.5 py-1 text-[11px]"
              >
                Pop out ↗
              </a>
              <button
                type="button"
                onClick={() => { setActiveCall(null); setExpandedStage(false); }}
                className="btn-danger px-2.5 py-1 text-[11px]"
              >
                Leave call
              </button>
            </div>
          </div>
          <div className={`w-full bg-black ${expandedStage ? 'h-[62vh]' : 'h-[340px]'}`}>
            <iframe
              title={`Conference room: ${activeCall.title}`}
              src={jitsiSrc}
              allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
              className="h-full w-full border-0"
            />
          </div>
        </section>
      )}

      {/* Pinned Live / Upcoming Session Banner */}
      {featured ? (
        <section
          className={`card mb-4 p-4 ${
            featured.status === 'live'
              ? 'border-brand-bad/50 bg-brand-bad/[0.04]'
              : 'border-brand-gold/50 bg-brand-gold/[0.05]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                {featured.status === 'live' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-bad/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-bad">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-bad" aria-hidden="true" />
                    Live Now
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-gold/40 bg-brand-gold/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-gold-text">
                    Upcoming Meet · {relativeCountdown(featured.scheduledAt, now)}
                  </span>
                )}
                <span className="text-xs font-medium text-brand-text-muted">
                  {formatMeetingTime(featured.scheduledAt)} · {featured.durationMin} min
                </span>
                <span className="text-xs text-brand-text-muted">· Host: {featured.createdByName}</span>
                {featured.rsvpCount > 0 && (
                  <span className="rounded-full border border-brand-border bg-brand-surface px-2 py-0.5 text-[11px] font-medium text-brand-text-muted">
                    {featured.rsvpCount} attending
                  </span>
                )}
              </div>

              <h2 className="mt-1.5 truncate text-base font-semibold text-brand-text">{featured.title}</h2>
              {featured.description && (
                <p className="mt-0.5 line-clamp-2 text-xs text-brand-text-muted">{featured.description}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {featured.status === 'scheduled' && (
                <button
                  type="button"
                  disabled={busyId === featured.id}
                  onClick={() => void toggleRsvp(featured)}
                  className={`px-3 py-1.5 text-xs ${featured.rsvped ? 'btn-primary' : 'btn-quiet'}`}
                >
                  {featured.rsvped ? 'Attending ✓' : 'RSVP'}
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadIcs(featured)}
                className="btn-quiet px-3 py-1.5 text-xs"
              >
                + Calendar
              </button>
              <button
                type="button"
                onClick={() => joinMeeting(featured)}
                className="btn-primary px-4 py-1.5 text-xs"
              >
                {featured.externalUrl ? 'Join Call ↗' : activeCall?.id === featured.id ? 'In Call ✓' : 'Join Call'}
              </button>

              {user.isAdmin && (
                <>
                  {featured.status === 'scheduled' ? (
                    <button
                      type="button"
                      disabled={busyId === featured.id}
                      onClick={() => void setStatus(featured, 'live')}
                      className="btn-quiet px-3 py-1.5 text-xs text-brand-gold-text"
                    >
                      Go Live
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === featured.id}
                      onClick={() => void setStatus(featured, 'ended')}
                      className="btn-quiet px-3 py-1.5 text-xs hover:text-brand-bad"
                    >
                      End Meet
                    </button>
                  )}
                </>
              )}

              {meetings.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowAllSessions(v => !v)}
                  className="btn-quiet px-3 py-1.5 text-xs"
                >
                  {showAllSessions ? 'Hide schedule' : `Schedule (${meetings.length})`}
                </button>
              )}
            </div>
          </div>

          {/* Expandable Schedule List */}
          {showAllSessions && meetings.length > 1 && (
            <div className="mt-3.5 space-y-2 border-t border-brand-border/70 pt-3">
              {meetings.map(m => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-border/70 bg-brand-surface px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          m.status === 'live'
                            ? 'bg-brand-bad/15 text-brand-bad'
                            : m.status === 'scheduled'
                              ? 'bg-brand-gold/15 text-brand-gold-text'
                              : 'bg-brand-well text-brand-text-muted'
                        }`}
                      >
                        {m.status}
                      </span>
                      <span className="truncate font-semibold text-brand-text">{m.title}</span>
                      <span className="text-brand-text-muted">· {formatMeetingTime(m.scheduledAt)} ({m.durationMin}m)</span>
                      {m.rsvpCount > 0 && <span className="text-brand-text-muted">· {m.rsvpCount} attending</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {m.status !== 'ended' && (
                      <button type="button" onClick={() => joinMeeting(m)} className="btn-quiet px-2.5 py-1 text-[11px]">
                        Join
                      </button>
                    )}
                    {user.isAdmin && (
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void removeMeeting(m)}
                        className="rounded px-2 py-1 text-[11px] text-brand-text-muted hover:text-brand-bad"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="card mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-2 w-2 rounded-full bg-brand-text-muted/50" aria-hidden="true" />
            <span className="text-brand-text-muted">
              No live conference scheduled yet.{' '}
              {user.isAdmin ? 'Schedule or start a Live Meet to notify learners and open a video room.' : 'Admins will post upcoming live meetings here.'}
            </span>
          </div>
          {user.isAdmin && (
            <button type="button" onClick={onOpenSchedule} className="btn-primary px-3.5 py-1.5 text-xs">
              + Schedule / Announce Meet
            </button>
          )}
        </section>
      )}

      {/* Admin Schedule & Announce Modal (blurred backdrop) */}
      {scheduleOpen && user.isAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-meet-title"
          onClick={onCloseSchedule}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <h3 id="schedule-meet-title" className="text-base font-semibold text-brand-text">
                  Schedule or Start a Live Meet
                </h3>
                <p className="mt-0.5 text-xs text-brand-text-muted">
                  Announce a meeting time (e.g. 8:00 AM), notify learners, and open a built-in video room.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseSchedule}
                aria-label="Close"
                className="rounded-lg border border-brand-border px-2.5 py-1 text-xs text-brand-text-muted hover:text-brand-text"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 overflow-y-auto px-5 py-4 text-xs">
              <div>
                <label htmlFor="meet-title" className="mb-1 block font-semibold uppercase tracking-wider text-brand-text-muted">
                  Meeting title
                </label>
                <input
                  id="meet-title"
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g. Morning Study Session · 8:00 AM"
                  className="field-sm"
                />
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-brand-border bg-brand-well px-3 py-2.5">
                <input
                  id="meet-start-now"
                  type="checkbox"
                  checked={startNow}
                  onChange={e => setStartNow(e.target.checked)}
                  className="h-4 w-4 accent-[rgb(var(--accent))]"
                />
                <label htmlFor="meet-start-now" className="cursor-pointer font-medium text-brand-text">
                  Start live right now (opens conference room immediately)
                </label>
              </div>

              {!startNow && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="meet-when" className="mb-1 block font-semibold uppercase tracking-wider text-brand-text-muted">
                      Date &amp; time
                    </label>
                    <input
                      id="meet-when"
                      type="datetime-local"
                      required
                      value={dateTime}
                      onChange={e => setDateTime(e.target.value)}
                      className="field-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="meet-dur" className="mb-1 block font-semibold uppercase tracking-wider text-brand-text-muted">
                      Duration
                    </label>
                    <select
                      id="meet-dur"
                      value={durationMin}
                      onChange={e => setDurationMin(Number(e.target.value))}
                      className="field-sm"
                    >
                      <option value={30}>30 minutes</option>
                      <option value={45}>45 minutes</option>
                      <option value={60}>60 minutes</option>
                      <option value={90}>90 minutes</option>
                      <option value={120}>2 hours</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="meet-desc" className="mb-1 block font-semibold uppercase tracking-wider text-brand-text-muted">
                  Agenda / announcement note <span className="font-normal normal-case opacity-75">(optional)</span>
                </label>
                <textarea
                  id="meet-desc"
                  rows={2}
                  maxLength={1000}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="Meeting will be at 8:00 AM — bring your Module 2 questions!"
                  className="field-sm"
                />
              </div>

              <div>
                <label htmlFor="meet-ext" className="mb-1 block font-semibold uppercase tracking-wider text-brand-text-muted">
                  External Zoom / Google Meet link <span className="font-normal normal-case opacity-75">(optional)</span>
                </label>
                <input
                  id="meet-ext"
                  type="url"
                  value={externalUrl}
                  onChange={e => setExternalUrl(e.target.value)}
                  placeholder="Leave blank to use built-in video conference room"
                  className="field-sm font-mono"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-brand-text-muted">
                <input
                  type="checkbox"
                  checked={announceInChat}
                  onChange={e => setAnnounceInChat(e.target.checked)}
                  className="h-4 w-4 accent-[rgb(var(--accent))]"
                />
                <span>Also post announcement message in <strong className="text-brand-text">#general</strong> chat</span>
              </label>

              {formError && <p role="alert" className="notice-bad">{formError}</p>}

              <div className="flex items-center justify-end gap-2 border-t border-brand-border pt-3">
                <button type="button" onClick={onCloseSchedule} className="btn-quiet px-4 py-1.5 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={creating || !title.trim()} className="btn-primary px-5 py-1.5 text-xs">
                  {creating ? 'Saving…' : startNow ? 'Start Live Meet' : 'Schedule & Announce'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
