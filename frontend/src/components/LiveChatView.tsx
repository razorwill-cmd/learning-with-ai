import React, { useState, useEffect, useRef, useMemo } from 'react';
import { PageHeader } from './Page';
import { AppUser, LiveChatMessage, ChatMember, DirectMessage, UserAvatar } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { TrashIcon } from './icons/TrashIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { renderMarkdown } from '../lib/markdown';
import { notify } from './Toast';
import { scrollBehavior } from '../lib/motion';
import { LiveMeetBar } from './LiveMeetBar';

interface LiveChatViewProps {
  user: AppUser;
  onBack: () => void;
}

const CHANNELS = [
  { id: 'general', name: 'general', desc: 'Community lounge, introductions, and daily wins.' },
  { id: 'study-help', name: 'study-help', desc: 'Ask questions and get unstuck on lessons or quizzes.' },
  { id: 'showcase', name: 'showcase', desc: 'Share completed projects, courses, and milestones.' },
  { id: 'off-topic', name: 'off-topic', desc: 'Casual chat, tools, and everything else.' },
] as const;

type Room =
  | { kind: 'channel'; id: string }
  | { kind: 'dm'; peerId: string };

interface UnifiedMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: UserAvatar;
  content: string;
  createdAt: number;
}

const dayLabel = (ts: number) => {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return 'Today';
  const y = new Date(now.getTime() - 86_400_000);
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

const timeShort = (ts: number) =>
  new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const LiveChatView: React.FC<LiveChatViewProps> = ({ user, onBack }) => {
  const [room, setRoom] = useState<Room>({ kind: 'channel', id: 'general' });
  const [messages, setMessages] = useState<UnifiedMessage[]>([]);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [disabled, setDisabled] = useState(false);
  const [input, setInput] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [msgQuery, setMsgQuery] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [meetings, setMeetings] = useState<db.LiveMeeting[]>([]);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const refreshMeetings = async () => {
    try {
      const list = await db.getLiveMeetings();
      setMeetings(list);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const pollMeetings = async () => {
      try {
        const list = await db.getLiveMeetings();
        if (alive) setMeetings(list);
      } catch { /* ignore */ }
      if (alive) timer = setTimeout(pollMeetings, 10_000);
    };
    pollMeetings();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  const latestTsRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const myDisplayName = user.username || user.name;

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: scrollBehavior() });
  };

  // Poll member list & unread DM counters every 6 seconds
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const fetchMembers = async () => {
      try {
        const list = await db.getChatMembers();
        if (alive) setMembers(list);
      } catch (err: any) {
        if (err?.status === 403 && alive) {
          setDisabled(true);
          return;
        }
      }
      if (alive) timer = setTimeout(fetchMembers, 6000);
    };
    fetchMembers();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  // Poll active room messages every 2.5 seconds
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    latestTsRef.current = 0;
    setMessages([]);
    setMsgQuery('');

    const normalizeChannel = (m: LiveChatMessage): UnifiedMessage => ({
      id: m.id,
      senderId: m.userId,
      senderName: m.userName,
      senderAvatar: m.userAvatar,
      content: m.content,
      createdAt: m.createdAt,
    });

    const normalizeDm = (m: DirectMessage): UnifiedMessage => ({
      id: m.id,
      senderId: m.senderId,
      senderName: m.senderName,
      senderAvatar: m.senderAvatar,
      content: m.content,
      createdAt: m.createdAt,
    });

    const poll = async () => {
      try {
        const since = latestTsRef.current;
        const fresh: UnifiedMessage[] =
          room.kind === 'channel'
            ? (await db.getLiveChatMessages(since ? since - 1 : undefined, room.id)).map(normalizeChannel)
            : (await db.getDirectMessages(room.peerId, since ? since - 1 : undefined)).map(normalizeDm);

        if (stopped) return;
        if (room.kind === 'dm') {
          setMembers(prev => prev.map(m => (m.id === room.peerId ? { ...m, unreadCount: 0 } : m)));
        }
        if (fresh.length > 0) {
          latestTsRef.current = Math.max(since, fresh[fresh.length - 1].createdAt);
          setMessages(prev => {
            const known = new Set(prev.map(m => m.id));
            const add = fresh.filter(m => !known.has(m.id));
            return add.length ? [...prev, ...add] : prev;
          });
        }
      } catch (error: any) {
        if (error?.status === 403) {
          if (!stopped) setDisabled(true);
          return;
        }
      }
      if (!stopped) timer = setTimeout(poll, 2500);
    };

    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [room]);

  useEffect(() => {
    if (!msgQuery.trim()) scrollToBottom();
  }, [messages.length, msgQuery]);

  const activeChannel = room.kind === 'channel' ? CHANNELS.find(c => c.id === room.id) || CHANNELS[0] : null;
  const activePeer = room.kind === 'dm' ? members.find(m => m.id === room.peerId) || null : null;

  const totalUnreadDms = useMemo(
    () => members.reduce((sum, m) => sum + (m.unreadCount || 0), 0),
    [members],
  );

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return q ? members.filter(m => m.displayName.toLowerCase().includes(q)) : members;
  }, [members, memberQuery]);

  const visibleMessages = useMemo(() => {
    const q = msgQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(m => m.content.toLowerCase().includes(q) || m.senderName.toLowerCase().includes(q));
  }, [messages, msgQuery]);

  const openRoom = (next: Room) => {
    setRoom(next);
    setMobileMenuOpen(false);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || isSending) return;

    const tempId = `temp-${Date.now()}`;
    const optimistic: UnifiedMessage = {
      id: tempId,
      senderId: user.id,
      senderName: myDisplayName,
      senderAvatar: user.avatar,
      content: text,
      createdAt: Date.now(),
    };

    setIsSending(true);
    setMessages(prev => [...prev, optimistic]);
    setInput('');

    try {
      if (room.kind === 'channel') {
        const sent = await db.sendLiveChatMessage(text, room.id);
        const unified: UnifiedMessage = {
          id: sent.id,
          senderId: sent.userId,
          senderName: sent.userName,
          senderAvatar: sent.userAvatar,
          content: sent.content,
          createdAt: sent.createdAt,
        };
        latestTsRef.current = Math.max(latestTsRef.current, sent.createdAt);
        setMessages(prev => [...prev.filter(m => m.id !== tempId && m.id !== unified.id), unified]);
      } else {
        const sent = await db.sendDirectMessage(room.peerId, text);
        const unified: UnifiedMessage = {
          id: sent.id,
          senderId: sent.senderId,
          senderName: sent.senderName,
          senderAvatar: sent.senderAvatar,
          content: sent.content,
          createdAt: sent.createdAt,
        };
        latestTsRef.current = Math.max(latestTsRef.current, sent.createdAt);
        setMessages(prev => [...prev.filter(m => m.id !== tempId && m.id !== unified.id), unified]);
        setMembers(prev =>
          prev.map(m =>
            m.id === room.peerId ? { ...m, lastMessageAt: sent.createdAt, lastMessagePreview: text.slice(0, 90) } : m,
          ),
        );
      }
    } catch {
      setMessages(prev => prev.filter(m => m.id !== tempId));
      setInput(text);
      notify('Your message was not sent. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleDelete = async (msg: UnifiedMessage) => {
    setMessages(prev => prev.filter(m => m.id !== msg.id));
    try {
      if (room.kind === 'channel') await db.deleteLiveChatMessage(msg.id);
      else await db.deleteDirectMessage(msg.id);
    } catch {
      notify('Could not delete message.');
    }
  };

  const handleQuote = (msg: UnifiedMessage) => {
    const snippet = msg.content.trim().split('\n')[0].slice(0, 120);
    const quote = `> **${msg.senderName}**: ${snippet}\n\n`;
    setInput(prev => (prev.trim() ? `${prev.trimEnd()}\n\n${quote}` : quote));
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const insertCode = () => {
    setInput(prev => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}\`\`\`\n\n\`\`\``);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  if (disabled) {
    return (
      <div className="page">
        <PageHeader title="Live Meet & Chat" intro="Live Meet & Chat is turned off on this server." onBack={onBack} />
        <div className="card p-6 text-sm text-brand-text-muted">
          An administrator can turn Live Meet &amp; Chat on from <strong>Admin → Branding &amp; Features</strong>.
        </div>
      </div>
    );
  }

  return (
    <div className="page-fixed">
      <div className="flex min-h-0 w-full flex-1 flex-col">
        <PageHeader
          title="Live Meet & Chat"
          intro="Live video conference sessions, scheduled announcements, study channels, and direct messages."
          onBack={onBack}
        >
          {user.isAdmin && (
            <button
              type="button"
              onClick={() => setScheduleOpen(true)}
              className="btn-primary px-3.5 py-1.5 text-xs"
            >
              + Schedule / Announce Meet
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(v => !v)}
            className="btn-quiet px-3 py-1.5 text-xs lg:hidden"
          >
            {mobileMenuOpen ? 'Close menu' : `Channels & DMs${totalUnreadDms > 0 ? ` (${totalUnreadDms})` : ''}`}
          </button>
        </PageHeader>

        <LiveMeetBar
          user={user}
          meetings={meetings}
          onRefresh={refreshMeetings}
          scheduleOpen={scheduleOpen}
          onCloseSchedule={() => setScheduleOpen(false)}
          onOpenSchedule={() => setScheduleOpen(true)}
        />

        {/* Compact 4-Stat Strip matching Dashboard, Review, Projects, Podcasts & Planner */}
        <div className="mb-4 hidden grid-cols-2 gap-3 sm:grid sm:grid-cols-4">
          <div className="card px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Active room</p>
            <p className="mt-0.5 truncate text-base font-semibold text-brand-text">
              {activeChannel ? `#${activeChannel.name}` : activePeer ? activePeer.displayName : 'Direct Message'}
            </p>
          </div>
          <div className="card px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Messages</p>
            <p className="mt-0.5 text-base font-semibold tabular-nums text-brand-text">{messages.length}</p>
          </div>
          <div className="card px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Community</p>
            <p className="mt-0.5 text-base font-semibold tabular-nums text-brand-text">
              {members.length + 1} {members.length === 0 ? 'learner' : 'learners'}
            </p>
          </div>
          <div className="card px-4 py-3">
            <p className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Unread DMs</p>
            <p className={`mt-0.5 text-base font-semibold tabular-nums ${totalUnreadDms > 0 ? 'text-brand-gold-text' : 'text-brand-text'}`}>
              {totalUnreadDms}
            </p>
          </div>
        </div>

        <div className="relative grid min-h-0 flex-1 gap-4 lg:grid-cols-[272px_minmax(0,1fr)]">
          {/* Left Sidebar Card: Channels + Direct Messages */}
          <aside
            className={`${
              mobileMenuOpen ? 'absolute inset-0 z-20 flex' : 'hidden lg:flex'
            } card min-h-0 flex-col overflow-hidden`}
          >
            {/* Channels */}
            <div className="p-3">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">
                Channels
              </p>
              <ul className="mt-1.5 space-y-1">
                {CHANNELS.map(ch => {
                  const active = room.kind === 'channel' && room.id === ch.id;
                  return (
                    <li key={ch.id}>
                      <button
                        type="button"
                        onClick={() => openRoom({ kind: 'channel', id: ch.id })}
                        className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition ${
                          active
                            ? 'bg-brand-gold font-semibold text-brand-ink shadow-sm'
                            : 'text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text'
                        }`}
                      >
                        <span className={active ? 'text-brand-ink/80' : 'text-brand-gold-text'}>#</span>
                        <span className="truncate">{ch.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Direct Messages */}
            <div className="flex min-h-0 flex-1 flex-col border-t border-brand-border/70 p-3">
              <div className="flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">
                  Direct Messages
                </p>
                {totalUnreadDms > 0 && (
                  <span className="rounded-full bg-brand-gold px-1.5 py-0.5 text-[10px] font-bold text-brand-ink">
                    {totalUnreadDms}
                  </span>
                )}
              </div>

              <input
                type="search"
                value={memberQuery}
                onChange={e => setMemberQuery(e.target.value)}
                placeholder="Find a learner…"
                className="field-sm mt-2 w-full py-1.5 text-xs"
              />

              <ul className="mt-2 flex-1 space-y-1 overflow-y-auto">
                {filteredMembers.length === 0 ? (
                  <li className="px-2 py-4 text-center text-xs text-brand-text-muted">
                    {members.length === 0 ? 'No other members yet.' : 'No matching learners.'}
                  </li>
                ) : (
                  filteredMembers.map(m => {
                    const active = room.kind === 'dm' && room.peerId === m.id;
                    return (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => openRoom({ kind: 'dm', peerId: m.id })}
                          className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition ${
                            active
                              ? 'bg-brand-gold text-brand-ink shadow-sm'
                              : 'text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text'
                          }`}
                        >
                          <Avatar avatar={m.avatar} className="h-7 w-7 flex-shrink-0 rounded-full" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`truncate text-sm ${
                                  active
                                    ? 'font-semibold text-brand-ink'
                                    : m.unreadCount > 0
                                      ? 'font-semibold text-brand-text'
                                      : ''
                                }`}
                              >
                                {m.displayName}
                              </span>
                              {m.isAdmin && (
                                <span
                                  className={`rounded px-1 py-px text-[9px] font-semibold uppercase ${
                                    active
                                      ? 'bg-brand-ink/15 text-brand-ink'
                                      : 'bg-brand-text/[.08] text-brand-text-muted'
                                  }`}
                                >
                                  Admin
                                </span>
                              )}
                            </div>
                            {m.lastMessagePreview && (
                              <p
                                className={`truncate text-[11px] ${
                                  active ? 'text-brand-ink/75' : 'text-brand-text-muted/80'
                                }`}
                              >
                                {m.lastMessagePreview}
                              </p>
                            )}
                          </div>
                          {m.unreadCount > 0 && (
                            <span
                              className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${
                                active ? 'bg-brand-ink text-brand-gold' : 'bg-brand-gold text-brand-ink'
                              }`}
                            >
                              {m.unreadCount}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          </aside>

          {/* Right Chat Canvas Card */}
          <section className="card flex min-h-0 flex-col overflow-hidden">
            {/* Room Header */}
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/70 px-5 py-3">
              {activeChannel ? (
                <div className="min-w-0">
                  <h2 className="flex items-center gap-1.5 text-base font-semibold text-brand-text">
                    <span className="text-brand-gold-text">#</span>
                    <span>{activeChannel.name}</span>
                  </h2>
                  <p className="truncate text-xs text-brand-text-muted">{activeChannel.desc}</p>
                </div>
              ) : activePeer ? (
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar avatar={activePeer.avatar} className="h-8 w-8 rounded-full" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-brand-text">{activePeer.displayName}</h2>
                      <span className="rounded-full border border-brand-gold/40 bg-brand-gold/10 px-2 py-0.5 text-[10px] font-semibold text-brand-gold-text">
                        Private DM
                      </span>
                    </div>
                    <p className="text-xs text-brand-text-muted">Only visible to you and {activePeer.displayName}</p>
                  </div>
                </div>
              ) : (
                <h2 className="text-base font-semibold text-brand-text">Direct Message</h2>
              )}

              <input
                type="search"
                value={msgQuery}
                onChange={e => setMsgQuery(e.target.value)}
                placeholder="Search messages…"
                className="field-sm w-44 py-1.5 text-xs sm:w-52"
              />
            </header>

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {visibleMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center">
                  <p className="text-base font-semibold text-brand-text">
                    {msgQuery
                      ? `No messages matching “${msgQuery}”`
                      : activeChannel
                        ? `Welcome to #${activeChannel.name}`
                        : `Start a private chat with ${activePeer?.displayName || 'this learner'}`}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-brand-text-muted">
                    {msgQuery
                      ? 'Try a different keyword.'
                      : 'Supports Markdown formatting, code blocks, and voice dictation.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {visibleMessages.map((msg, i) => {
                    const prev = i > 0 ? visibleMessages[i - 1] : null;
                    const showDate = !prev || dayLabel(prev.createdAt) !== dayLabel(msg.createdAt);
                    const grouped =
                      !showDate &&
                      prev &&
                      prev.senderId === msg.senderId &&
                      msg.createdAt - prev.createdAt < 5 * 60_000;
                    const isMine = msg.senderId === user.id;
                    const canDelete = isMine || (room.kind === 'channel' && user.isAdmin);
                    const canDmSender = room.kind === 'channel' && !isMine && members.some(m => m.id === msg.senderId);

                    return (
                      <React.Fragment key={msg.id}>
                        {showDate && (
                          <div className="my-4 flex items-center gap-3">
                            <div className="h-px flex-1 bg-brand-border/70" />
                            <span className="rounded-full border border-brand-border/70 bg-brand-surface-light px-2.5 py-0.5 text-[11px] font-medium text-brand-text-muted">
                              {dayLabel(msg.createdAt)}
                            </span>
                            <div className="h-px flex-1 bg-brand-border/70" />
                          </div>
                        )}

                        <div
                          className={`group relative flex items-start gap-3 rounded-lg px-2.5 py-1.5 transition hover:bg-brand-text/[.04] ${
                            grouped ? '' : 'mt-2 pt-1.5'
                          }`}
                        >
                          {grouped ? (
                            <span className="w-8 flex-shrink-0 pt-0.5 text-right text-[10px] tabular-nums text-brand-text-muted/0 group-hover:text-brand-text-muted">
                              {timeShort(msg.createdAt)}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!canDmSender}
                              onClick={() => canDmSender && openRoom({ kind: 'dm', peerId: msg.senderId })}
                              title={canDmSender ? `Message ${msg.senderName} privately` : undefined}
                              className={canDmSender ? 'cursor-pointer' : 'cursor-default'}
                            >
                              <Avatar avatar={msg.senderAvatar} className="mt-0.5 h-8 w-8 flex-shrink-0 rounded-full" />
                            </button>
                          )}

                          <div className="min-w-0 flex-1">
                            {!grouped && (
                              <div className="flex items-baseline gap-2">
                                <button
                                  type="button"
                                  disabled={!canDmSender}
                                  onClick={() => canDmSender && openRoom({ kind: 'dm', peerId: msg.senderId })}
                                  className={`text-sm font-semibold ${
                                    isMine ? 'text-brand-gold-text' : 'text-brand-text'
                                  } ${canDmSender ? 'hover:underline' : ''}`}
                                >
                                  {msg.senderName}
                                </button>
                                <span className="text-[11px] tabular-nums text-brand-text-muted">{timeShort(msg.createdAt)}</span>
                              </div>
                            )}
                            <div
                              className="prose max-w-none text-sm leading-relaxed text-brand-text [&_p]:my-0.5"
                              dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }}
                            />
                          </div>

                          {/* Hover action toolbar */}
                          <div className="absolute -top-2.5 right-2 hidden items-center gap-0.5 rounded-md border border-brand-border bg-brand-surface p-0.5 text-[11px] shadow-card group-hover:flex">
                            <button
                              type="button"
                              onClick={() => handleQuote(msg)}
                              className="rounded px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                            >
                              Quote
                            </button>
                            {canDmSender && (
                              <button
                                type="button"
                                onClick={() => openRoom({ kind: 'dm', peerId: msg.senderId })}
                                className="rounded px-2 py-0.5 text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text"
                              >
                                DM
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(msg)}
                                className="rounded p-1 text-brand-text-muted hover:bg-brand-bad/15 hover:text-brand-bad"
                                aria-label="Delete message"
                                title="Delete"
                              >
                                <TrashIcon className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Rich Multiline Composer matching .field / .composer across the app */}
            <footer className="flex-shrink-0 border-t border-brand-border/70 bg-brand-surface px-4 py-3">
              <form onSubmit={handleSend} className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 items-end gap-1.5 rounded-md border border-brand-border bg-brand-well px-2.5 py-1.5 transition focus-within:border-brand-gold-text focus-within:ring-2 focus-within:ring-brand-gold-text/25">
                  <VoiceInputButton
                    label="Dictate message"
                    onTranscript={spoken => setInput(prev => (prev.trim() ? `${prev.trimEnd()} ${spoken}` : spoken))}
                  />
                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={
                      activeChannel
                        ? `Message #${activeChannel.name}… (Shift+Enter for new line)`
                        : `Message ${activePeer?.displayName || 'learner'} privately…`
                    }
                    className="max-h-32 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-sm text-brand-text placeholder:text-brand-text-muted focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={insertCode}
                    title="Insert code block"
                    className="rounded-md px-1.5 py-1 font-mono text-xs text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
                  >
                    {'</>'}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isSending || !input.trim()}
                  className="send"
                  aria-label="Send message"
                >
                  <PaperPlaneIcon className="h-5 w-5" />
                </button>
              </form>
            </footer>
          </section>
        </div>
      </div>
    </div>
  );
};
