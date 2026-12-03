
import React, { useState, useEffect, useRef } from 'react';
import { PageHeader } from './Page';
import { AppUser, LiveChatMessage } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { notify } from './Toast';
import { scrollBehavior } from '../lib/motion';

interface LiveChatViewProps {
    user: AppUser;
    onBack: () => void;
}

const ChatMessageItem: React.FC<{ message: LiveChatMessage; isCurrentUser: boolean }> = ({ message, isCurrentUser }) => {
    const alignment = isCurrentUser ? 'justify-end' : 'justify-start';
    const messageBg = isCurrentUser ? 'bg-brand-gold text-brand-ink' : 'bg-brand-surface-light text-brand-text';
    const bubbleRadius = isCurrentUser ? 'rounded-br-none' : 'rounded-bl-none';

    return (
        <div className={`flex items-start gap-3 w-full ${alignment}`}>
            {!isCurrentUser && (
                <div className="flex-shrink-0 mt-1">
                    <Avatar avatar={message.userAvatar} className="w-8 h-8 rounded-full" />
                </div>
            )}
            <div className={`max-w-xs md:max-w-md ${isCurrentUser ? 'order-1' : ''}`}>
                {!isCurrentUser && <p className="text-xs text-brand-text-muted mb-1 ml-2">{message.userName}</p>}
                <div className={`px-4 py-2 rounded-xl ${bubbleRadius} ${messageBg}`}>
                    <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
                </div>
            </div>
             {isCurrentUser && (
                <div className="flex-shrink-0 mt-1 order-2">
                    <Avatar avatar={message.userAvatar} className="w-8 h-8 rounded-full" />
                </div>
            )}
        </div>
    );
};

export const LiveChatView: React.FC<LiveChatViewProps> = ({ user, onBack }) => {
    const [messages, setMessages] = useState<LiveChatMessage[]>([]);
    const [disabled, setDisabled] = useState(false);
    const [input, setInput] = useState('');
    const [isSending, setIsSending] = useState(false);
    const latestMessageTimestamp = useRef(0);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: scrollBehavior() });
    };

    useEffect(() => {
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        // Each poll waits for the previous one, and overlaps by 1 ms so messages sent in the same instant are not lost.
        const poll = async () => {
            try {
                const since = latestMessageTimestamp.current;
                const fresh = await db.getLiveChatMessages(since ? since - 1 : undefined);
                if (stopped) return;
                if (fresh.length > 0) {
                    latestMessageTimestamp.current = Math.max(since, fresh[fresh.length - 1].createdAt);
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
                console.error('Live chat update failed', error);
            }
            if (!stopped) timer = setTimeout(poll, 3000);
        };
        poll();
        return () => { stopped = true; clearTimeout(timer); };
    }, []);

    if (disabled) {
        return (
            <div className="page">
                <PageHeader title="Live chat" intro="Live chat is turned off on this server." onBack={onBack} />
                <div className="card p-6 text-sm text-brand-text-muted">
                    An administrator can turn Live chat on from the Admin page if needed.
                </div>
            </div>
        );
    }

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || isSending) return;

        const optimisticMessage: LiveChatMessage = {
            id: `temp-${Date.now()}`,
            userId: user.id,
            userName: user.name,
            userAvatar: user.avatar,
            content: input.trim(),
            createdAt: Date.now(),
        };

        setIsSending(true);
        setMessages(prev => [...prev, optimisticMessage]);
        setInput('');

        try {
            const sentMessage = await db.sendLiveChatMessage(optimisticMessage.content);
            setMessages(prev => [...prev.filter(m => m.id !== optimisticMessage.id && m.id !== sentMessage.id), sentMessage]);
        } catch (error) {
            console.error("Failed to send message:", error);
            // Revert optimistic update on error
            setMessages(prev => prev.filter(m => m.id !== optimisticMessage.id));
            setInput(optimisticMessage.content);
            notify('Your message was not sent. Please try again.');
        } finally {
            setIsSending(false);
        }
    };

    return (
        <div className="page-fixed">
            <div className="flex min-h-0 w-full flex-1 flex-col">
                <PageHeader title="Live chat" intro="Everyone who is signed in can read this." onBack={onBack} />

                <div className="card flex min-h-0 flex-1 flex-col p-5">
                    <div className="flex-1 overflow-y-auto pr-2">
                        <div className="space-y-4">
                            {messages.length === 0 && <p className="py-16 text-center text-brand-text-muted">No messages yet. Say hello.</p>}
                        {messages.map((msg) => (
                                <ChatMessageItem key={msg.id} message={msg} isCurrentUser={msg.userId === user.id} />
                            ))}
                        </div>
                        <div ref={messagesEndRef} />
                    </div>

                    <footer className="flex-shrink-0 pt-4 mt-4 border-t border-brand-border">
                        <form onSubmit={handleSend} className="flex items-center gap-3">
                             <input
                                type="text"
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                placeholder="Type a message..."
                                className="composer"
                            />
                            <button
                                type="submit"
                                disabled={isSending || !input.trim()}
                                className="send"
                                aria-label="Send message"
                            >
                                <PaperPlaneIcon className="w-5 h-5" />
                            </button>
                        </form>
                    </footer>
                </div>
            </div>
        </div>
    );
};
