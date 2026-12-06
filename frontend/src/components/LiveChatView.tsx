import React, { useState, useEffect, useRef, useMemo } from 'react';
import { PageHeader } from './Page';
import { AppUser, LiveChatMessage, ChatMember, DirectMessage, UserAvatar } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { TrashIcon } from './icons/TrashIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { renderMarkdown } from '../lib/markdown';
import { notify } from './Toast';
import { scrollBehavior } from '../lib/motion';
import { LiveMeetBar } from './LiveMeetBar';
import { ConferenceRoom } from './ConferenceRoom';

interface ParsedAttachment {
  id: string;
  kind: 'image' | 'video' | 'file';
  filename: string;
  sizeBytes: number;
  url: string;
}

interface PendingUpload {
  key: string;
  file: File;
  kind: 'image' | 'video' | 'file';
  previewUrl?: string;
}

const ATT_RE = /\[\[att:([a-zA-Z0-9_-]+)\|(image|video|file)\|([^|\]]+)\|(\d+)\]\]/g;
const QUICK_EMOJIS = ['👍', '❤️', '🎉', '🔥', '💡', '😂', '🚀', '✅', '🙌', '👀'];
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const formatBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

const fileExt = (name: string) => {
  const m = /\.([a-zA-Z0-9]{1,6})$/.exec(name);
  return m ? m[1].toUpperCase() : 'FILE';
};

const classifyFile = (f: File): 'image' | 'video' | 'file' => {
  const t = (f.type || '').toLowerCase();
  if (t.startsWith('image/') && t !== 'image/svg+xml') return 'image';
  if (t.startsWith('video/')) return 'video';
  return 'file';
};

const parseMessageAttachments = (raw: string): { text: string; attachments: ParsedAttachment[] } => {
  const attachments: ParsedAttachment[] = [];
  const text = raw
    .replace(ATT_RE, (_m, id, kind, filename, size) => {
      attachments.push({
        id,
        kind: kind as 'image' | 'video' | 'file',
        filename,
        sizeBytes: Number(size) || 0,
        url: `/api/chat/attachments/${encodeURIComponent(id)}`,
      });
      return '';
    })
    .trim();
  return { text, attachments };
};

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
  const [viewTab, setViewTab] = useState<'meet' | 'chat'>('meet');
  const [activeCall, setActiveCall] = useState<db.LiveMeeting | null>(null);
  const [showCallChat, setShowCallChat] = useState(true);
  const [liveChatOpen, setLiveChatOpen] = useState(false);
  const [togglingChat, setTogglingChat] = useState(false);

  useEffect(() => {
    let alive = true;
    db.getFeatures().then(f => { if (alive) setLiveChatOpen(Boolean(f.liveChat)); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const toggleStandaloneChat = async () => {
    if (!user.isAdmin || togglingChat) return;
    setTogglingChat(true);
    try {
      const res = await db.setLiveChatEnabled(!liveChatOpen);
      setLiveChatOpen(Boolean(res.liveChat));
      window.dispatchEvent(new Event('lwa:features-changed'));
      notify(res.liveChat ? 'Live Chat started — learners can now see it in their sidebar.' : 'Live Chat ended for learners.');
    } catch (err: any) {
      notify(err?.message || 'Could not toggle Live Chat.', 'error');
    } finally {
      setTogglingChat(false);
    }
  };
  const [pendingFiles, setPendingFiles] = useState<PendingUpload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; filename: string } | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const stageFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (!incoming.length) return;
    const next: PendingUpload[] = [];
    for (const file of incoming) {
      if (file.size > MAX_UPLOAD_BYTES) {
        notify(`"${file.name}" exceeds the 25 MB upload limit.`, 'error');
        continue;
      }
      const kind = classifyFile(file);
      const previewUrl = kind === 'image' ? URL.createObjectURL(file) : undefined;
      next.push({ key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, file, kind, previewUrl });
    }
    if (!next.length) return;
    setPendingFiles(prev => [...prev, ...next].slice(0, 4));
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const removePending = (key: string) => {
    setPendingFiles(prev => {
      const target = prev.find(p => p.key === key);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter(p => p.key !== key);
    });
  };

  const refreshMeetings = async () => {
    try {
      const list = await db.getLiveMeetings();
      setMeetings(list);
      setActiveCall(cur => {
        if (!cur) return null;
        const stillLive = list.find(m => m.id === cur.id && m.status !== 'ended');
        if (!stillLive) {
          window.dispatchEvent(new Event('lwa:features-changed'));
          return null;
        }
        return stillLive;
      });
    } catch {
      setMeetings([]);
      setActiveCall(null);
      window.dispatchEvent(new Event('lwa:features-changed'));
    }
  };

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const pollMeetings = async () => {
      try {
        const list = await db.getLiveMeetings();
        if (alive) {
          setMeetings(list);
          setActiveCall(cur => {
            if (!cur) return null;
            const stillLive = list.find(m => m.id === cur.id && m.status !== 'ended');
            if (!stillLive) {
              window.dispatchEvent(new Event('lwa:features-changed'));
              return null;
            }
            return stillLive;
          });
        }
      } catch {
        if (alive) {
          setMeetings([]);
          setActiveCall(null);
          window.dispatchEvent(new Event('lwa:features-changed'));
        }
      }
      if (alive) timer = setTimeout(pollMeetings, 6_000);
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
    const rawText = input.trim();
    if ((!rawText && pendingFiles.length === 0) || isSending) return;

    const filesToUpload = [...pendingFiles];
    setIsSending(true);
    setEmojiOpen(false);

    let uploadedTokens: string[] = [];
    try {
      if (filesToUpload.length > 0) {
        const uploaded = await Promise.all(filesToUpload.map(p => db.uploadChatAttachment(p.file)));
        uploadedTokens = uploaded.map(
          a => `[[att:${a.id}|${a.kind}|${a.filename.replace(/[|\]]+/g, '_')}|${a.sizeBytes}]]`,
        );
      }
    } catch (err: any) {
      notify(err?.message || 'Could not upload attachment. Try again.', 'error');
      setIsSending(false);
      return;
    }

    const combined = [rawText, ...uploadedTokens].filter(Boolean).join('\n');
    const tempId = `temp-${Date.now()}`;
    const optimistic: UnifiedMessage = {
      id: tempId,
      senderId: user.id,
      senderName: myDisplayName,
      senderAvatar: user.avatar,
      content: combined,
      createdAt: Date.now(),
    };

    filesToUpload.forEach(p => { if (p.previewUrl) URL.revokeObjectURL(p.previewUrl); });
    setPendingFiles([]);
    setMessages(prev => [...prev, optimistic]);
    setInput('');

    try {
      if (room.kind === 'channel') {
        const sent = await db.sendLiveChatMessage(combined, room.id);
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
        const sent = await db.sendDirectMessage(room.peerId, combined);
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
        const preview = rawText || (filesToUpload[0] ? `Sent ${filesToUpload[0].file.name}` : 'Sent an attachment');
        setMembers(prev =>
          prev.map(m =>
            m.id === room.peerId ? { ...m, lastMessageAt: sent.createdAt, lastMessagePreview: preview.slice(0, 90) } : m,
          ),
        );
      }
    } catch {
      setMessages(prev => prev.filter(m => m.id !== tempId));
      setInput(rawText);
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

  const liveCount = useMemo(() => meetings.filter(m => m.status === 'live').length, [meetings]);

  if (disabled) {
    return (
      <div className="page">
        <PageHeader title="Live Meet & Chat" intro="This session has ended." onBack={onBack} />
        <div className="card mx-auto my-8 flex max-w-md flex-col items-center gap-3 px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-well text-2xl">
            📹
          </span>
          <h2 className="text-base font-semibold text-brand-text">Live Meet ended</h2>
          <p className="text-xs leading-relaxed text-brand-text-muted">
            The host ended this session. When an admin starts a new Live Meet or Live Chat, the link will appear in your sidebar.
          </p>
          <button type="button" onClick={onBack} className="btn-primary mt-2 px-5 py-2 text-xs">
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-fixed">
      <div className="flex min-h-0 w-full flex-1 flex-col">
        {!activeCall && (
          <PageHeader
            title="Live Meet & Chat"
            intro="Private & public video conferences, scheduled announcements, study channels, and direct messages."
            onBack={onBack}
          >
            {/* 2 Top Pills: Meet | Live Chat */}
            <div className="inline-flex rounded-full border border-brand-border bg-brand-well p-0.5 text-xs" role="tablist" aria-label="Live Meet views">
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'meet'}
                onClick={() => setViewTab('meet')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition ${
                  viewTab === 'meet'
                    ? 'bg-brand-gold text-brand-ink shadow-sm'
                    : 'text-brand-text-muted hover:text-brand-text'
                }`}
              >
                <span>Meet</span>
                {liveCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      viewTab === 'meet' ? 'bg-brand-ink/20 text-brand-ink' : 'bg-brand-bad/15 text-brand-bad'
                    }`}
                  >
                    {liveCount} live
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'chat'}
                onClick={() => setViewTab('chat')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition ${
                  viewTab === 'chat'
                    ? 'bg-brand-gold text-brand-ink shadow-sm'
                    : 'text-brand-text-muted hover:text-brand-text'
                }`}
              >
                <span>Live Chat</span>
                {totalUnreadDms > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      viewTab === 'chat' ? 'bg-brand-ink/20 text-brand-ink' : 'bg-brand-gold/20 text-brand-gold-text'
                    }`}
                  >
                    {totalUnreadDms}
                  </span>
                )}
              </button>
            </div>

            {user.isAdmin && (
              <button
                type="button"
                onClick={() => setScheduleOpen(true)}
                className="btn-primary px-3.5 py-1.5 text-xs"
              >
                + Schedule / Announce Meet
              </button>
            )}
            {viewTab === 'chat' && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(v => !v)}
                className="btn-quiet px-3 py-1.5 text-xs lg:hidden"
              >
                {mobileMenuOpen ? 'Close menu' : `Channels & DMs${totalUnreadDms > 0 ? ` (${totalUnreadDms})` : ''}`}
              </button>
            )}
          </PageHeader>
        )}

        <LiveMeetBar
          user={user}
          members={members}
          meetings={meetings}
          activeCall={activeCall}
          mode={!activeCall && viewTab === 'meet' ? 'hub' : 'modal-only'}
          onJoinCall={m => { setRoom({ kind: 'channel', id: 'general' }); setActiveCall(m); setShowCallChat(true); }}
          onEndCall={() => setActiveCall(null)}
          onRefresh={refreshMeetings}
          scheduleOpen={scheduleOpen}
          onOpenSchedule={() => setScheduleOpen(true)}
          onCloseSchedule={() => setScheduleOpen(false)}
        />

        {/* Admin Live Chat Session Control Bar (start/end standalone Live Chat on its own) */}
        {!activeCall && viewTab === 'chat' && user.isAdmin && (
          <div
            className={`card mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
              liveChatOpen ? 'border-brand-good/40 bg-brand-good/[0.05]' : ''
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                  liveChatOpen ? 'animate-pulse bg-brand-good' : 'bg-brand-text-muted/50'
                }`}
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold text-brand-text">
                  {liveChatOpen ? 'Standalone Live Chat is OPEN for learners' : 'Standalone Live Chat is currently closed'}
                </span>
                <span className="ml-2 hidden text-brand-text-muted sm:inline">
                  {liveChatOpen
                    ? 'Learners see Live Meet & Chat in their sidebar until you end it.'
                    : 'Learners only see chat when you start Live Chat here or start a Live Meet.'}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={togglingChat}
              onClick={() => void toggleStandaloneChat()}
              className={liveChatOpen ? 'btn-quiet px-3.5 py-1.5 text-xs hover:text-brand-bad' : 'btn-primary px-3.5 py-1.5 text-xs'}
            >
              {togglingChat ? 'Updating…' : liveChatOpen ? 'End Live Chat' : 'Start Live Chat'}
            </button>
          </div>
        )}

        {/* Learner notice when chat is closed (only scheduled meet, not live yet) */}
        {!activeCall && viewTab === 'chat' && !user.isAdmin && !liveChatOpen && liveCount === 0 && (
          <div className="card mb-4 px-4 py-3 text-xs text-brand-text-muted">
            Chat is currently read-only — it unlocks automatically when the admin starts a Live Meet or opens Live Chat.
          </div>
        )}

        {/* Compact 4-Stat Strip (shown on Live Chat tab when not in a call) */}
        {!activeCall && viewTab === 'chat' && (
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
        )}

        {/* Clean fallback card when a learner has no active/scheduled Meet (prevents blank screen after Admin ends Meet) */}
        {!activeCall && !user.isAdmin && meetings.length === 0 && (viewTab === 'meet' || !liveChatOpen) && (
          <div className="card mx-auto my-8 flex max-w-md flex-col items-center gap-3 px-6 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-well text-2xl">
              📹
            </span>
            <h2 className="text-base font-semibold text-brand-text">
              {liveChatOpen ? 'No active Live Meet right now' : 'Live Meet ended'}
            </h2>
            <p className="text-xs leading-relaxed text-brand-text-muted">
              {liveChatOpen
                ? 'No video meeting is currently running, but Live Chat is open.'
                : 'The host ended this session. When an admin starts a new Live Meet or Live Chat, the link will appear in your sidebar.'}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              {liveChatOpen && (
                <button type="button" onClick={() => setViewTab('chat')} className="btn-primary px-4 py-2 text-xs">
                  Open Live Chat
                </button>
              )}
              <button type="button" onClick={onBack} className={liveChatOpen ? 'btn-quiet px-4 py-2 text-xs' : 'btn-primary px-4 py-2 text-xs'}>
                Return to Dashboard
              </button>
            </div>
          </div>
        )}

        {(activeCall || (viewTab === 'chat' && (user.isAdmin || liveChatOpen || meetings.length > 0))) && (
        <div
          className={`relative grid min-h-0 flex-1 gap-4 ${
            activeCall
              ? showCallChat
                ? 'lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]'
                : 'grid-cols-1'
              : 'lg:grid-cols-[272px_minmax(0,1fr)]'
          }`}
        >
          {/* Active Native Self-Hosted WebRTC Conference Room (Full-Height Left Column when in a call) */}
          {activeCall && (
            <ConferenceRoom
              meeting={activeCall}
              user={user}
              showChat={showCallChat}
              onToggleChat={() => setShowCallChat(v => !v)}
              onLeave={() => {
                setActiveCall(null);
                void refreshMeetings();
              }}
              onEndMeeting={
                user.isAdmin && activeCall.status !== 'ended'
                  ? async () => {
                      try {
                        await db.updateLiveMeetingStatus(activeCall.id, 'ended');
                        setActiveCall(null);
                        await refreshMeetings();
                        notify(`"${activeCall.title}" ended.`);
                      } catch {
                        notify('Could not end meeting.', 'error');
                      }
                    }
                  : undefined
              }
            />
          )}

          {/* Left Sidebar Card: Channels + Direct Messages (hidden during active call) */}
          {!activeCall && (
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
          )}

          {/* Right Chat Canvas Card (hidden if user clicks "Hide chat" in full-screen call theater) */}
          {(!activeCall || showCallChat) && (
          <section
            onDragOver={e => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                setDragging(true);
              }
            }}
            onDragLeave={e => {
              if (e.currentTarget === e.target) setDragging(false);
            }}
            onDrop={e => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.length) stageFiles(e.dataTransfer.files);
            }}
            className="card relative flex min-h-0 flex-col overflow-hidden"
          >
            {/* Drag & Drop Frosted Overlay */}
            {dragging && (
              <div
                onDragLeave={() => setDragging(false)}
                className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-brand-surface/85 p-6 backdrop-blur-sm"
              >
                <div className="rounded-2xl border-2 border-dashed border-brand-gold bg-brand-gold/10 px-8 py-6 text-center">
                  <p className="text-base font-semibold text-brand-gold-text">Drop images, videos, or files here</p>
                  <p className="mt-1 text-xs text-brand-text-muted">Up to 4 attachments · 25 MB max per file</p>
                </div>
              </div>
            )}
            {/* Room Header */}
            <header className={`flex items-center justify-between gap-2 border-b border-brand-border/70 ${activeCall ? 'px-4 py-2.5' : 'flex-wrap px-5 py-3'}`}>
              {activeChannel ? (
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="flex items-center gap-1 text-sm font-semibold text-brand-text sm:text-base">
                      <span className="text-brand-gold-text">#</span>
                      <span className="truncate">{activeChannel.name}</span>
                    </h2>
                    {activeCall && (
                      <span className="rounded-full border border-brand-border bg-brand-well px-2 py-0.5 text-[10px] font-medium text-brand-text-muted">
                        Meeting chat
                      </span>
                    )}
                  </div>
                  {!activeCall && <p className="truncate text-xs text-brand-text-muted">{activeChannel.desc}</p>}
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
                    {!activeCall && <p className="text-xs text-brand-text-muted">Only visible to you and {activePeer.displayName}</p>}
                  </div>
                </div>
              ) : (
                <h2 className="text-base font-semibold text-brand-text">Direct Message</h2>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="search"
                  value={msgQuery}
                  onChange={e => setMsgQuery(e.target.value)}
                  placeholder={activeCall ? 'Search…' : 'Search messages…'}
                  className={`field-sm py-1 text-xs ${activeCall ? 'w-24 sm:w-28' : 'w-44 sm:w-52'}`}
                />
                {user.isAdmin && room.kind === 'channel' && messages.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await db.clearLiveChatChannel(room.id);
                        latestTsRef.current = 0;
                        setMessages([]);
                        notify(`Cleared #${room.id} chat.`);
                      } catch {
                        notify('Could not clear chat.', 'error');
                      }
                    }}
                    title={`Clear all messages in #${room.id}`}
                    className="btn-quiet px-2 py-1 text-[11px] hover:text-brand-bad"
                  >
                    Clear
                  </button>
                )}
                {activeCall && (
                  <button
                    type="button"
                    onClick={() => setShowCallChat(false)}
                    title="Collapse chat to expand Live Meet"
                    aria-label="Collapse chat"
                    className="btn-quiet px-2 py-1 text-xs font-semibold"
                  >
                    »
                  </button>
                )}
              </div>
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
                            {(() => {
                              const { text, attachments } = parseMessageAttachments(msg.content);
                              return (
                                <>
                                  {text && (
                                    <div
                                      className="prose max-w-none text-sm leading-relaxed text-brand-text [&_p]:my-0.5"
                                      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
                                    />
                                  )}
                                  {attachments.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-2.5">
                                      {attachments.map(att => {
                                        if (att.kind === 'image') {
                                          return (
                                            <div key={att.id} className="group/att relative overflow-hidden rounded-xl border border-brand-border bg-brand-well">
                                              <button
                                                type="button"
                                                onClick={() => setLightbox({ url: att.url, filename: att.filename })}
                                                className="block cursor-zoom-in focus:outline-none"
                                                title={`View ${att.filename}`}
                                              >
                                                <img
                                                  src={att.url}
                                                  alt={att.filename}
                                                  loading="lazy"
                                                  className="max-h-[300px] max-w-[360px] object-cover transition group-hover/att:brightness-95"
                                                />
                                              </button>
                                              <a
                                                href={`${att.url}?download=1`}
                                                download={att.filename}
                                                title={`Download ${att.filename}`}
                                                className="absolute bottom-2 right-2 hidden items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm group-hover/att:inline-flex"
                                              >
                                                <DownloadIcon className="h-3 w-3" />
                                                Save
                                              </a>
                                            </div>
                                          );
                                        }
                                        if (att.kind === 'video') {
                                          return (
                                            <div key={att.id} className="w-full max-w-md overflow-hidden rounded-xl border border-brand-border bg-black">
                                              <video
                                                src={att.url}
                                                controls
                                                preload="metadata"
                                                className="max-h-[340px] w-full"
                                              />
                                              <div className="flex items-center justify-between gap-2 bg-brand-well px-3 py-1.5 text-[11px] text-brand-text-muted">
                                                <span className="truncate font-medium text-brand-text">{att.filename}</span>
                                                <span className="flex flex-shrink-0 items-center gap-2">
                                                  <span>{formatBytes(att.sizeBytes)}</span>
                                                  <a href={`${att.url}?download=1`} download={att.filename} className="text-brand-gold-text hover:underline">
                                                    Download
                                                  </a>
                                                </span>
                                              </div>
                                            </div>
                                          );
                                        }
                                        return (
                                          <a
                                            key={att.id}
                                            href={`${att.url}?download=1`}
                                            download={att.filename}
                                            className="flex max-w-xs items-center gap-3 rounded-xl border border-brand-border bg-brand-well px-3.5 py-2.5 text-xs transition hover:border-brand-gold/60"
                                          >
                                            <span className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-gold/15 font-mono text-[10px] font-bold text-brand-gold-text">
                                              {fileExt(att.filename)}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                              <span className="block truncate font-semibold text-brand-text">{att.filename}</span>
                                              <span className="block text-[11px] text-brand-text-muted">{formatBytes(att.sizeBytes)}</span>
                                            </span>
                                            <DownloadIcon className="h-4 w-4 flex-shrink-0 text-brand-text-muted" />
                                          </a>
                                        );
                                      })}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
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

            {/* Premium 2-Row Media & Markdown Composer */}
            <footer className="flex-shrink-0 border-t border-brand-border/70 bg-brand-surface px-4 py-3">
              {/* Hidden file pickers */}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                multiple
                className="hidden"
                onChange={e => { if (e.target.files) stageFiles(e.target.files); e.target.value = ''; }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/ogg"
                multiple
                className="hidden"
                onChange={e => { if (e.target.files) stageFiles(e.target.files); e.target.value = ''; }}
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={e => { if (e.target.files) stageFiles(e.target.files); e.target.value = ''; }}
              />

              <form onSubmit={handleSend}>
                <div className="rounded-2xl border border-brand-border bg-brand-well transition focus-within:border-brand-gold-text focus-within:ring-2 focus-within:ring-brand-gold-text/20">
                  {/* Pending Attachments Preview Tray */}
                  {pendingFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 border-b border-brand-border/70 px-3 py-2.5">
                      {pendingFiles.map(p => (
                        <div
                          key={p.key}
                          className="relative flex items-center gap-2 rounded-xl border border-brand-border bg-brand-surface p-1.5 pr-7 text-xs shadow-sm"
                        >
                          {p.kind === 'image' && p.previewUrl ? (
                            <img src={p.previewUrl} alt={p.file.name} className="h-10 w-10 rounded-lg object-cover" />
                          ) : (
                            <span className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand-gold/15 font-mono text-[10px] font-bold text-brand-gold-text">
                              {p.kind === 'video' ? 'VID' : fileExt(p.file.name)}
                            </span>
                          )}
                          <div className="max-w-[140px]">
                            <p className="truncate font-medium text-brand-text">{p.file.name}</p>
                            <p className="text-[10px] text-brand-text-muted">{formatBytes(p.file.size)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removePending(p.key)}
                            aria-label={`Remove ${p.file.name}`}
                            className="absolute right-1.5 top-1.5 rounded-full px-1 text-xs text-brand-text-muted hover:bg-brand-bad/15 hover:text-brand-bad"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Multiline Text Input (supports Ctrl+V screenshot paste) */}
                  <div className="px-3.5 pt-2.5">
                    <textarea
                      ref={composerRef}
                      rows={activeCall ? 1 : 2}
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      onPaste={e => {
                        const items = e.clipboardData?.files;
                        if (items && items.length > 0) {
                          e.preventDefault();
                          stageFiles(items);
                        }
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                      placeholder={
                        activeCall
                          ? `Message #${activeChannel?.name || 'chat'}…`
                          : activeChannel
                            ? `Message #${activeChannel.name}… Drop or paste images, videos & files`
                            : `Message ${activePeer?.displayName || 'learner'} privately…`
                      }
                      className={`max-h-36 w-full resize-none bg-transparent text-sm leading-relaxed text-brand-text placeholder:text-brand-text-muted focus:outline-none ${
                        activeCall ? 'min-h-[28px]' : 'min-h-[40px]'
                      }`}
                    />
                  </div>

                  {/* Bottom Rich Action Toolbar (single crisp row — never wraps awkwardly) */}
                  <div className="relative flex items-center justify-between gap-1.5 border-t border-brand-border/60 px-2 py-1.5">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        title="Share image"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
                      >
                        <span aria-hidden="true">🖼️</span>
                        {!activeCall && <span className="hidden md:inline">Image</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => videoInputRef.current?.click()}
                        title="Share video (MP4, WebM)"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
                      >
                        <span aria-hidden="true">🎬</span>
                        {!activeCall && <span className="hidden md:inline">Video</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Attach file (PDF, ZIP, docs, code)"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
                      >
                        <span aria-hidden="true">📎</span>
                        {!activeCall && <span className="hidden md:inline">File</span>}
                      </button>
                      <span className="mx-0.5 h-3.5 w-px bg-brand-border/70" aria-hidden="true" />
                      <button
                        type="button"
                        onClick={insertCode}
                        title="Insert code block"
                        className="rounded-lg px-1.5 py-1 font-mono text-xs text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
                      >
                        {'</>'}
                      </button>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setEmojiOpen(v => !v)}
                          title="Insert emoji"
                          className="rounded-lg px-1.5 py-1 text-xs text-brand-text-muted transition hover:bg-brand-surface-light hover:text-brand-text"
                        >
                          😊
                        </button>
                        {emojiOpen && (
                          <div className="absolute bottom-9 left-0 z-20 flex items-center gap-0.5 rounded-full border border-brand-border bg-brand-surface px-2 py-1 shadow-xl">
                            {QUICK_EMOJIS.map(em => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => {
                                  setInput(prev => `${prev}${em}`);
                                  setEmojiOpen(false);
                                  composerRef.current?.focus();
                                }}
                                className="rounded-full p-1 text-base transition hover:scale-125 hover:bg-brand-surface-light"
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <VoiceInputButton
                        label="Dictate message"
                        onTranscript={spoken => setInput(prev => (prev.trim() ? `${prev.trimEnd()} ${spoken}` : spoken))}
                      />
                    </div>

                    <div className="flex flex-shrink-0 items-center gap-2">
                      {!activeCall && (
                        <span className="hidden text-[11px] text-brand-text-muted xl:inline">
                          Enter to send · Shift+Enter new line
                        </span>
                      )}
                      <button
                        type="submit"
                        disabled={isSending || (!input.trim() && pendingFiles.length === 0)}
                        className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
                        aria-label="Send message"
                      >
                        <span>{isSending ? '…' : 'Send'}</span>
                        <PaperPlaneIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            </footer>

            {/* Full-screen Image Lightbox (blurred backdrop) */}
            {lightbox && (
              <div
                role="dialog"
                aria-modal="true"
                onClick={() => setLightbox(null)}
                className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/75 p-4 backdrop-blur-md"
              >
                <div onClick={e => e.stopPropagation()} className="relative max-h-[88vh] max-w-[92vw]">
                  <img
                    src={lightbox.url}
                    alt={lightbox.filename}
                    className="max-h-[80vh] max-w-[90vw] rounded-xl object-contain shadow-2xl"
                  />
                  <div className="mt-3 flex items-center justify-between gap-4 text-xs text-white/90">
                    <span className="truncate font-medium">{lightbox.filename}</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={`${lightbox.url}?download=1`}
                        download={lightbox.filename}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 font-medium text-white backdrop-blur hover:bg-white/25"
                      >
                        <DownloadIcon className="h-3.5 w-3.5" />
                        Download
                      </a>
                      <button
                        type="button"
                        onClick={() => setLightbox(null)}
                        className="rounded-full bg-white/15 px-3 py-1.5 font-medium text-white backdrop-blur hover:bg-white/25"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
          )}
        </div>
        )}
      </div>
    </div>
  );
};
