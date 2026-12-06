import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppUser, ChatMember, DirectMessage } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { XIcon } from './icons/XIcon';
import { renderMarkdown } from '../lib/markdown';
import { notify } from './Toast';

interface DirectMessageDrawerProps {
  user: AppUser;
  open: boolean;
  initialPeerId?: string | null;
  onClose: () => void;
  onUnreadChange?: (count: number, hasAnyThreads: boolean) => void;
}

const stripCohortTag = (raw: string) => raw.replace(/^\[\[cohort:[^\]]+\]\]\s*/, '');

const formatTime = (ts: number) =>
  new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export const DirectMessageDrawer: React.FC<DirectMessageDrawerProps> = ({
  user,
  open,
  initialPeerId,
  onClose,
  onUnreadChange,
}) => {
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [peerId, setPeerId] = useState<string | null>(initialPeerId || null);
  const [search, setSearch] = useState('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const latestTsRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Sync external peerId request (e.g. clicking a DM notification)
  useEffect(() => {
    if (initialPeerId) setPeerId(initialPeerId);
  }, [initialPeerId]);

  // Fetch member list & unread counts (on mount, SSE DM event, and gentle poll)
  const refreshMembers = async () => {
    try {
      const list = await db.getChatMembers();
      setMembers(list);
      const unread = list.reduce((sum, m) => sum + (m.unreadCount || 0), 0);
      onUnreadChange?.(unread, list.length > 0);
      // Auto-select the admin thread for a learner (or first unread thread)
      setPeerId(cur => {
        if (cur && list.some(m => m.id === cur)) return cur;
        if (!user.isAdmin && list.length > 0) return list[0].id;
        return cur;
      });
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void refreshMembers();
    const onDmEvent = () => { void refreshMembers(); };
    window.addEventListener('lwa:dm-received', onDmEvent);
    const id = window.setInterval(() => { void refreshMembers(); }, 12_000);
    return () => {
      window.removeEventListener('lwa:dm-received', onDmEvent);
      window.clearInterval(id);
    };
  }, [user.id, user.isAdmin]);

  // Escape key closes drawer
  useEffect(() => {
    if (!open) return;
    void refreshMembers();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Poll active 1-on-1 conversation while drawer is open
  useEffect(() => {
    if (!open || !peerId) {
      setMessages([]);
      latestTsRef.current = 0;
      return;
    }

    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    latestTsRef.current = 0;
    setMessages([]);

    const poll = async () => {
      try {
        const since = latestTsRef.current;
        const fresh = await db.getDirectMessages(peerId, since ? since - 1 : undefined);
        if (!alive) return;
        if (fresh.length > 0) {
          latestTsRef.current = Math.max(since, fresh[fresh.length - 1].createdAt);
          setMessages(prev => {
            const seen = new Set(prev.map(m => m.id));
            const add = fresh.filter(m => !seen.has(m.id));
            return add.length ? [...prev, ...add] : prev;
          });
        }
        // Clear unread badge for this peer
        setMembers(prev => {
          const next = prev.map(m => (m.id === peerId ? { ...m, unreadCount: 0 } : m));
          const unread = next.reduce((sum, m) => sum + (m.unreadCount || 0), 0);
          onUnreadChange?.(unread, next.length > 0);
          return next;
        });
      } catch {
        /* ignore */
      }
      if (alive) timer = setTimeout(poll, 2500);
    };

    const onDmEvent = () => { void poll(); };
    window.addEventListener('lwa:dm-received', onDmEvent);
    void poll();
    requestAnimationFrame(() => inputRef.current?.focus());

    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('lwa:dm-received', onDmEvent);
    };
  }, [open, peerId]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, open]);

  const activePeer = useMemo(() => members.find(m => m.id === peerId) || null, [members, peerId]);
  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? members.filter(m => m.displayName.toLowerCase().includes(q)) : members;
  }, [members, search]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!peerId || !text || sending) return;
    setSending(true);
    setInput('');
    try {
      const sent = await db.sendDirectMessage(peerId, text);
      latestTsRef.current = Math.max(latestTsRef.current, sent.createdAt);
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
      setMembers(prev =>
        prev.map(m =>
          m.id === peerId ? { ...m, lastMessageAt: sent.createdAt, lastMessagePreview: text.slice(0, 90) } : m,
        ),
      );
    } catch (err: any) {
      setInput(text);
      notify(err?.message || 'Could not send message.', 'error');
    } finally {
      setSending(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  if (!open) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] transition-opacity"
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Private messages"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-brand-border bg-brand-surface shadow-2xl"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-2 border-b border-brand-border px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {activePeer && user.isAdmin && (
              <button
                type="button"
                onClick={() => setPeerId(null)}
                className="btn-quiet px-2 py-1 text-xs"
                title="All learners"
              >
                ←
              </button>
            )}
            {activePeer ? (
              <>
                <Avatar avatar={activePeer.avatar} className="h-8 w-8 flex-shrink-0 rounded-full" />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-brand-text">{activePeer.displayName}</h2>
                  <p className="text-[11px] text-brand-text-muted">Private 1-on-1 · Admin &amp; Learner</p>
                </div>
              </>
            ) : (
              <div>
                <h2 className="text-sm font-semibold text-brand-text">Direct Messages</h2>
                <p className="text-[11px] text-brand-text-muted">Private 1-on-1 chat with learners</p>
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} className="icon-btn" aria-label="Close messages">
            <XIcon className="h-5 w-5" />
          </button>
        </header>

        {/* Body: Learner Picker (Admin) OR Private 1-on-1 Chat Thread */}
        {!activePeer ? (
          <div className="flex min-h-0 flex-1 flex-col p-3">
            {user.isAdmin && (
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search learners…"
                className="field-sm mb-3 w-full text-xs"
              />
            )}
            <div className="flex-1 space-y-1 overflow-y-auto">
              {filteredMembers.length === 0 ? (
                <div className="px-4 py-12 text-center text-xs text-brand-text-muted">
                  {user.isAdmin
                    ? 'No matching learners found.'
                    : 'No private messages from your instructor yet.'}
                </div>
              ) : (
                filteredMembers.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPeerId(m.id)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-brand-well"
                  >
                    <Avatar avatar={m.avatar} className="h-9 w-9 flex-shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-brand-text">{m.displayName}</span>
                        {m.lastMessageAt && (
                          <span className="text-[10px] text-brand-text-muted">{formatTime(m.lastMessageAt)}</span>
                        )}
                      </div>
                      <p className="truncate text-xs text-brand-text-muted">
                        {m.lastMessagePreview ? stripCohortTag(m.lastMessagePreview) : 'Start a private conversation'}
                      </p>
                    </div>
                    {m.unreadCount > 0 && (
                      <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brand-gold px-1.5 text-[10px] font-bold text-brand-ink">
                        {m.unreadCount}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Message Thread */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-brand-well/40 px-4 py-4">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Avatar avatar={activePeer.avatar} className="h-14 w-14 rounded-full shadow-sm" />
                  <p className="mt-3 text-sm font-semibold text-brand-text">{activePeer.displayName}</p>
                  <p className="mt-1 max-w-xs text-xs text-brand-text-muted">
                    Messages here are completely private between you and {activePeer.displayName}.
                  </p>
                </div>
              ) : (
                messages.map(msg => {
                  const mine = msg.senderId === user.id;
                  const cleanText = stripCohortTag(msg.content);
                  return (
                    <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                          mine
                            ? 'rounded-br-sm bg-brand-gold text-brand-ink'
                            : 'rounded-bl-sm border border-brand-border bg-brand-surface text-brand-text'
                        }`}
                      >
                        <div
                          className={`prose max-w-none text-sm leading-relaxed [&_p]:my-0.5 ${mine ? 'prose-invert [&_a]:underline' : ''}`}
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(cleanText) }}
                        />
                      </div>
                      <span className="mt-1 px-1 text-[10px] text-brand-text-muted">
                        {mine ? 'You' : msg.senderName} · {formatTime(msg.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="border-t border-brand-border bg-brand-surface p-3">
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={`Message ${activePeer.displayName}…`}
                  className="field-sm max-h-28 flex-1 resize-none py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="btn-primary px-4 py-2 text-xs font-semibold"
                >
                  {sending ? '…' : 'Send'}
                </button>
              </div>
            </form>
          </>
        )}
      </aside>
    </>
  );
};
