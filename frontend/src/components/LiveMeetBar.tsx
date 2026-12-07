import React, { useEffect, useMemo, useState } from 'react';
import { AppUser, ChatMember } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { notify } from './Toast';

interface LiveMeetBarProps {
  user: AppUser;
  members: ChatMember[];
  meetings: db.LiveMeeting[];
  activeCall: db.LiveMeeting | null;
  mode: 'hub' | 'modal-only';
  onJoinCall: (m: db.LiveMeeting) => void;
  onEndCall: () => void;
  onRefresh: () => Promise<void>;
  scheduleOpen: boolean;
  onOpenSchedule: () => void;
  onCloseSchedule: () => void;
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
  const joinUrl = m.externalUrl || `${window.location.origin}/live-chat`;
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
  members,
  meetings,
  activeCall,
  mode,
  onJoinCall,
  onEndCall,
  onRefresh,
  scheduleOpen,
  onOpenSchedule,
  onCloseSchedule,
}) => {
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
  const [isPrivate, setIsPrivate] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [memberSearch, setMemberSearch] = useState('');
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

  const liveMeetings = useMemo(() => meetings.filter(m => m.status === 'live'), [meetings]);
  const upcomingMeetings = useMemo(() => meetings.filter(m => m.status === 'scheduled'), [meetings]);
  const pastMeetings = useMemo(() => meetings.filter(m => m.status === 'ended'), [meetings]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return q ? members.filter(m => m.displayName.toLowerCase().includes(q)) : members;
  }, [members, memberSearch]);

  const toggleInvite = (uid: string) => {
    setSelectedUserIds(prev => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const joinMeeting = (m: db.LiveMeeting) => {
    if (m.externalUrl) {
      window.open(m.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    onJoinCall(m);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || creating) return;
    if (isPrivate && selectedUserIds.size === 0) {
      setFormError('Select at least one person to invite for a private meeting.');
      return;
    }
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
        isPrivate,
        invitedUserIds: isPrivate ? [...selectedUserIds] : undefined,
      });
      await onRefresh();
      setTitle('');
      setDescription('');
      setExternalUrl('');
      setStartNow(false);
      setIsPrivate(false);
      setSelectedUserIds(new Set());
      setMemberSearch('');
      onCloseSchedule();
      notify(startNow ? 'Live conference started & announced!' : 'Meeting scheduled & announced!');
      if (startNow && !created.externalUrl) onJoinCall(created);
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
      if (status === 'ended' && activeCall?.id === m.id) onEndCall();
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
      if (activeCall?.id === m.id) onEndCall();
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

  const renderMeetingCard = (m: db.LiveMeeting) => {
    const isLive = m.status === 'live';
    const isEnded = m.status === 'ended';
    return (
      <article
        key={m.id}
        className={`card p-5 transition ${
          isLive
            ? 'border-brand-bad/50 bg-brand-bad/[0.03]'
            : isEnded
              ? 'opacity-75'
              : 'hover:border-brand-gold/50'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {isLive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-bad/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-bad">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-bad" aria-hidden="true" />
                  Live Now
                </span>
              ) : isEnded ? (
                <span className="rounded-full border border-brand-border bg-brand-well px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-text-muted">
                  Ended
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-brand-gold/40 bg-brand-gold/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-gold-text">
                  {relativeCountdown(m.scheduledAt, now)}
                </span>
              )}

              {m.isPrivate ? (
                <span
                  title={m.invitedNames?.length ? `Invited: ${m.invitedNames.join(', ')}` : 'Private invite-only'}
                  className="inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-well px-2.5 py-0.5 text-[10px] font-semibold text-brand-text-muted"
                >
                  🔒 Invite-only{m.invitedNames?.length ? ` (${m.invitedNames.length})` : ''}
                </span>
              ) : (
                <span className="rounded-full border border-brand-border bg-brand-well px-2.5 py-0.5 text-[10px] font-medium text-brand-text-muted">
                  Open to all
                </span>
              )}

              <span className="text-xs text-brand-text-muted">
                {formatMeetingTime(m.scheduledAt)} · {m.durationMin} min · Host: {m.createdByName}
              </span>
            </div>

            <h3 className="mt-2 text-base font-semibold text-brand-text">{m.title}</h3>
            {m.description && (
              <p className="mt-1 text-xs leading-relaxed text-brand-text-muted">{m.description}</p>
            )}

            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-brand-text-muted">
              {m.rsvpCount > 0 && (
                <span className="rounded-full border border-brand-border bg-brand-well px-2.5 py-0.5 font-medium">
                  {m.rsvpCount} attending
                </span>
              )}
              {m.isPrivate && m.invitedNames && m.invitedNames.length > 0 && (
                <span className="truncate">
                  Guests: <span className="font-medium text-brand-text">{m.invitedNames.join(', ')}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {m.status === 'scheduled' && (
              <button
                type="button"
                disabled={busyId === m.id}
                onClick={() => void toggleRsvp(m)}
                className={`px-3 py-1.5 text-xs ${m.rsvped ? 'btn-primary' : 'btn-quiet'}`}
              >
                {m.rsvped ? 'Attending ✓' : 'RSVP'}
              </button>
            )}
            {!isEnded && (
              <>
                <button type="button" onClick={() => downloadIcs(m)} className="btn-quiet px-3 py-1.5 text-xs">
                  + Calendar
                </button>
                <button type="button" onClick={() => joinMeeting(m)} className="btn-primary px-4 py-1.5 text-xs">
                  {m.externalUrl ? 'Join Call ↗' : 'Join Call'}
                </button>
              </>
            )}
            {user.isAdmin && !isEnded && (
              isLive ? (
                <button
                  type="button"
                  disabled={busyId === m.id}
                  onClick={() => void setStatus(m, 'ended')}
                  className="btn-quiet px-3 py-1.5 text-xs hover:text-brand-bad"
                >
                  End Meet
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyId === m.id}
                  onClick={() => void setStatus(m, 'live')}
                  className="btn-quiet px-3 py-1.5 text-xs text-brand-gold-text"
                >
                  Go Live
                </button>
              )
            )}
            {user.isAdmin && (
              <button
                type="button"
                disabled={busyId === m.id}
                onClick={() => void removeMeeting(m)}
                className="rounded-md px-2.5 py-1.5 text-xs text-brand-text-muted hover:text-brand-bad"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <>
      {/* Full Conference & Meetings Hub (shown when "Meet" pill is active and not in a call) */}
      {mode === 'hub' && !activeCall && (
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-0.5">
          {/* 3-Stat Meet KPI Strip */}
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card p-4">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Live Now</dt>
              <dd className={`mt-1 text-2xl font-semibold tabular-nums ${liveMeetings.length ? 'text-brand-bad' : ''}`}>
                {liveMeetings.length}
              </dd>
            </div>
            <div className="card p-4">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Upcoming</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{upcomingMeetings.length}</dd>
            </div>
            <div className="card p-4">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Past Sessions</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{pastMeetings.length}</dd>
            </div>
          </dl>

          {meetings.length === 0 ? (
            <div className="card px-6 py-12 text-center">
              <h2 className="text-lg font-semibold">No meetings scheduled yet</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-brand-text-muted">
                {user.isAdmin
                  ? 'Schedule a public class session or invite specific people to a private video room with built-in screen sharing and side chat.'
                  : 'When an admin invites you to a live meeting, it will appear right here.'}
              </p>
              {user.isAdmin && (
                <button type="button" onClick={onOpenSchedule} className="btn-primary mt-5 px-5 py-2 text-xs">
                  + Schedule / Announce Meet
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {liveMeetings.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-brand-bad">Live Now</h2>
                  {liveMeetings.map(renderMeetingCard)}
                </section>
              )}
              {upcomingMeetings.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Upcoming</h2>
                  {upcomingMeetings.map(renderMeetingCard)}
                </section>
              )}
              {pastMeetings.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-brand-text-muted">Past Sessions</h2>
                  {pastMeetings.map(renderMeetingCard)}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Admin Schedule & Announce Modal (blurred backdrop + Invite People picker) */}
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
            className="sheen flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <h3 id="schedule-meet-title" className="text-base font-semibold text-brand-text">
                  Schedule or Start a Live Meet
                </h3>
                <p className="mt-0.5 text-xs text-brand-text-muted">
                  Invite everyone or pick specific people for a private video room.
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

              {/* Who can join? (Everyone vs Selected people only) */}
              <div className="space-y-2.5">
                <span className="block font-semibold uppercase tracking-wider text-brand-text-muted">Who can join?</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPrivate(false)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      !isPrivate
                        ? 'border-brand-gold bg-brand-gold/10 text-brand-text'
                        : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                    }`}
                  >
                    <span className="block font-semibold">Everyone</span>
                    <span className="block text-[11px] opacity-80">Open to all learners</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPrivate(true)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      isPrivate
                        ? 'border-brand-gold bg-brand-gold/10 text-brand-text'
                        : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                    }`}
                  >
                    <span className="block font-semibold">🔒 Selected people</span>
                    <span className="block text-[11px] opacity-80">Private invite-only room</span>
                  </button>
                </div>

                {isPrivate && (
                  <div className="rounded-xl border border-brand-border bg-brand-well p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="search"
                        value={memberSearch}
                        onChange={e => setMemberSearch(e.target.value)}
                        placeholder="Search people…"
                        className="field-sm w-44 py-1 text-xs"
                      />
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-semibold text-brand-gold-text">{selectedUserIds.size} selected</span>
                        <button
                          type="button"
                          onClick={() => setSelectedUserIds(new Set(members.map(m => m.id)))}
                          className="text-brand-text-muted hover:text-brand-text"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedUserIds(new Set())}
                          className="text-brand-text-muted hover:text-brand-text"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {filteredMembers.length === 0 ? (
                      <p className="py-3 text-center text-brand-text-muted">No matching learners found.</p>
                    ) : (
                      <ul className="max-h-36 space-y-1 overflow-y-auto pr-1">
                        {filteredMembers.map(m => {
                          const checked = selectedUserIds.has(m.id);
                          return (
                            <li key={m.id}>
                              <label
                                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition ${
                                  checked ? 'bg-brand-gold/15' : 'hover:bg-brand-surface'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleInvite(m.id)}
                                  className="h-3.5 w-3.5 accent-[rgb(var(--accent))]"
                                />
                                <Avatar avatar={m.avatar} className="h-6 w-6 flex-shrink-0 rounded-full" />
                                <span className="truncate font-medium text-brand-text">{m.displayName}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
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
                  placeholder="Meeting will be at 8:00 AM — bring your questions!"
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
                <span>
                  {isPrivate ? (
                    <>Send a private DM invite to each selected person</>
                  ) : (
                    <>Also post announcement message in <strong className="text-brand-text">#general</strong> chat</>
                  )}
                </span>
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
