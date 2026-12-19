import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReturnFocus } from '@/src/hooks/use-return-focus';
import { Sheet, SheetContent, SheetTitle } from '@/src/components/ui/sheet';
import { Link } from 'react-router-dom';
import { AppUser } from '../types';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { Avatar } from './Avatar';
import { XIcon } from './icons/XIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';

interface DirectMessageDrawerProps {
  user: AppUser;
  open: boolean;
  /** Open the conversation with this person, if there is one. */
  initialPeerId?: string | null;
  onClose: () => void;
}

const formatTime = (ts: number) => {
  const d = new Date(ts);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

// A quick look at your Inbox conversations (notices live on the Inbox page).
export const DirectMessageDrawer: React.FC<DirectMessageDrawerProps> = ({ open, initialPeerId, onClose }) => {
  const [threads, setThreads] = useState<db.InboxThread[]>([]);
  const returnFocus = useReturnFocus(open);
  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<{ thread: db.InboxThread; messages: db.InboxMessage[] } | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadSeqRef = useRef(0);
  const openIdRef = useRef(openId);
  openIdRef.current = openId;

  const loadList = useCallback(async () => {
    try {
      const list = (await db.getInboxThreads({ view: 'inbox' })).filter(t => t.kind === 'conversation');
      setThreads(list);
      return list;
    } catch { return []; }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    const seq = ++threadSeqRef.current;
    try {
      const data = await db.getInboxThread(id);
      if (seq !== threadSeqRef.current) return;
      setThread(data);
      db.inboxChanged();
    } catch {
      if (seq !== threadSeqRef.current) return;
      setOpenId(null);
    }
  }, []);

  // Opening the drawer refreshes it; a person's id opens their conversation.
  useEffect(() => {
    if (!open) return;
    void loadList().then(list => {
      const match = initialPeerId && list.find(t => t.with?.id === initialPeerId);
      if (match) setOpenId(match.id);
    });
  }, [open, initialPeerId, loadList]);

  useEffect(() => {
    setInput('');
    if (!open || !openId) { threadSeqRef.current++; setThread(null); return; }
    void loadThread(openId);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open, openId, loadThread]);

  // New messages arrive as an `inbox` push.
  useEffect(() => {
    if (!open) return;
    const onPush = () => { void loadList(); if (openId) void loadThread(openId); };
    window.addEventListener('lwa:inbox-pushed', onPush);
    return () => window.removeEventListener('lwa:inbox-pushed', onPush);
  }, [open, openId, loadList, loadThread]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread?.messages.length, open]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    const targetId = openId;
    if (!targetId || !text || sending) return;
    setSending(true);
    try {
      await db.replyInbox(targetId, text);
      if (openIdRef.current === targetId) {
        setInput('');
        await Promise.all([loadThread(targetId), loadList()]);
      } else {
        await loadList();
      }
    } catch (err: any) {
      notify(err?.message || 'Could not send your message.', 'error');
    } finally {
      setSending(false);
      if (openIdRef.current === targetId) requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  if (!open) return null;
  const t = thread?.thread;

  return (
    <Sheet open onOpenChange={o => { if (!o) onClose(); }}>
      <SheetContent side="right" aria-describedby={undefined} onCloseAutoFocus={returnFocus} className="flex w-full flex-col gap-0 p-0 sm:max-w-md [&>button:first-child]:hidden">
        <SheetTitle className="sr-only">Messages</SheetTitle>
        <header className="flex items-center justify-between gap-2 border-b border-brand-border px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {openId && (
              <Button variant="outline" className="px-2 py-1 text-xs" type="button" onClick={() => setOpenId(null)} aria-label="All conversations">←</Button>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-brand-text">{openId ? t?.subject || 'Conversation' : 'Messages'}</h2>
              <p className="truncate text-[11px] text-brand-text-muted">{openId ? (t?.with ? `With ${t.with.name}` : '') : 'Your Inbox conversations'}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={onClose} aria-label="Close messages"><XIcon className="h-5 w-5" /></Button>
        </header>

        {!openId ? (
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
            {threads.length === 0 ? (
              <p className="px-4 py-12 text-center text-xs text-brand-text-muted">No conversations yet. Start one from your Inbox.</p>
            ) : threads.map(c => (
              <button key={c.id} type="button" onClick={() => setOpenId(c.id)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-brand-well">
                {(c.with ?? c.from).avatar
                  ? <Avatar avatar={(c.with ?? c.from).avatar!} className="h-9 w-9 flex-shrink-0 rounded-full" />
                  : <span className="h-9 w-9 flex-shrink-0 rounded-full bg-brand-well" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${c.unread ? 'font-semibold' : 'font-medium'} text-brand-text`}>{(c.with ?? c.from).name}</span>
                    <span className="flex-shrink-0 text-[10px] text-brand-text-muted">{formatTime(c.lastMessageAt)}</span>
                  </div>
                  <p className="truncate text-xs text-brand-text">{c.subject}</p>
                  <p className="truncate text-xs text-brand-text-muted">{c.snippet}</p>
                </div>
                {c.unread && <span className="h-2 w-2 flex-shrink-0 rounded-full bg-brand-gold" aria-label="Unread" />}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-brand-well/40 px-4 py-4">
              {thread?.messages.map(m => (
                <div key={m.id} className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}>
                  <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${m.mine ? 'rounded-br-sm bg-brand-gold text-brand-ink' : 'rounded-bl-sm border border-brand-border bg-brand-surface text-brand-text'}`}>
                    {m.body}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-brand-text-muted">{m.mine ? 'You' : m.senderName} · {formatTime(m.createdAt)}</span>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
            <form onSubmit={send} className="border-t border-brand-border bg-brand-surface p-3">
              <div className="flex items-end gap-2">
                <Textarea className="max-h-28 flex-1 resize-none py-2 text-sm" ref={inputRef} rows={1} value={input} maxLength={4000} aria-label="Reply"
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
                  placeholder="Write a reply…" />
                <Button className="px-4 py-2 text-xs font-semibold" type="submit" disabled={sending || !input.trim()}>{sending ? '…' : 'Send'}</Button>
              </div>
            </form>
          </>
        )}

        <footer className="border-t border-brand-border px-4 py-2.5 text-right text-xs">
          <Link to={openId ? paths.inboxThread(openId) : paths.inbox} onClick={onClose} className="font-medium text-brand-gold-text hover:underline">
            Open inbox →
          </Link>
        </footer>
      </SheetContent>
    </Sheet>
  );
};
