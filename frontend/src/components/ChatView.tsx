
import React, { useState, useEffect, useRef } from 'react';
import { PageHeader } from './Page';
import { prepareImage } from '../lib/image';
import { ChatMessage, LearningPlan } from '../types';
import { Message } from './Message';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { PaperclipIcon } from './icons/PaperclipIcon';
import { TutorIntro } from './TutorIntro';
import { XIcon } from './icons/XIcon';
import { notify } from './Toast';
import { scrollBehavior } from '../lib/motion';
import { VoiceInputButton, primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';

interface ChatViewProps {
    subject: string | null;
    messages: ChatMessage[];
    isSending: boolean;
    onSendMessage: (message: string, imageBase64?: string) => void;
    onBack: () => void;
    activePlan: LearningPlan | null;
}

export const ChatView: React.FC<ChatViewProps> = ({ subject, messages, isSending, onSendMessage, onBack, activePlan }) => {
    const [input, setInput] = useState('');
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [imageData, setImageData] = useState<string | null>(null);
    const [voiceReplies, setVoiceReplies] = useState(false);
    const lastSpokenIdx = useRef(-1);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!voiceReplies || isSending) return;
        const lastIdx = messages.length - 1;
        const last = messages[lastIdx];
        if (lastIdx > lastSpokenIdx.current && last?.role === 'model' && last.content.trim()) {
            lastSpokenIdx.current = lastIdx;
            speakReply(last.content);
        }
    }, [messages, isSending, voiceReplies]);

    useEffect(() => () => stopSpeaking(), []);

    // Auto-scroll to bottom of messages
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: scrollBehavior() });
    }, [messages, isSending]);

    const handleSend = (e: React.FormEvent) => {
        e.preventDefault();
        if ((input.trim() || imageData) && !isSending) {
            onSendMessage(input.trim(), imageData || undefined);
            setInput('');
            setImageData(null);
            setImagePreview(null);
        }
    };
    
    const handleAttachClick = () => {
        fileInputRef.current?.click();
    };

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        prepareImage(file).then(url => { setImageData(url); setImagePreview(url); }).catch(() => notify('That picture could not be read. Try a JPEG or PNG.'));
    };
    
    const removeImage = () => {
        setImageData(null);
        setImagePreview(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const getHeaderText = () => subject || activePlan?.title || 'Ask about anything you are studying';

    return (
        <div className="page-fixed">
            <div className="flex min-h-0 w-full flex-1 flex-col">
                <PageHeader title="Tutor" intro={getHeaderText()} onBack={onBack} />

                <div className="card flex min-h-0 flex-1 flex-col p-5">
                    {/* Chat Messages Container */}
                    <div className="flex-1 overflow-y-auto pr-2">
                        <div className="space-y-6">
                            {messages.length === 0 && !isSending && <TutorIntro subject={subject} onAsk={onSendMessage} />}
                            {messages.map((msg, index) => (
                                <Message key={index} message={msg} />
                            ))}
                            {isSending && messages[messages.length - 1]?.role === 'user' && <Message message={{ role: 'model', content: '' }} />}
                        </div>
                        <div ref={messagesEndRef} />
                    </div>

                    {/* Input Form at bottom */}
                    <footer className="flex-shrink-0 pt-4 mt-4 border-t border-brand-border">
                        {imagePreview && (
                            <div className="relative inline-block mb-2">
                                <img src={imagePreview} alt="Preview" className="h-14 w-14 object-cover rounded-md border-2 border-brand-border" />
                                <button
                                    onClick={removeImage}
                                    className="absolute -top-1.5 -right-1.5 bg-brand-surface text-brand-text-muted rounded-full p-1 hover:bg-brand-bad/20 hover:text-brand-bad transition-colors border border-brand-border"
                                    aria-label="Remove image"
                                >
                                    <XIcon className="w-4 h-4" />
                                </button>
                            </div>
                        )}
                        <form onSubmit={handleSend} className="flex items-center gap-3">
                            <input
                                type="file"
                                ref={fileInputRef}
                                onChange={handleFileChange}
                                accept="image/*"
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={handleAttachClick}
                                className="icon-btn flex-shrink-0"
                                aria-label="Attach file"
                            >
                                <PaperclipIcon className="w-5 h-5" />
                            </button>
                            <VoiceInputButton
                                label="Speak to tutor"
                                disabled={isSending}
                                onTranscript={spoken => setInput(prev => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))}
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    primeVoice();
                                    setVoiceReplies(v => {
                                        if (v) {
                                            stopSpeaking();
                                            return false;
                                        }
                                        const lastIdx = messages.length - 1;
                                        const last = messages[lastIdx];
                                        if (!isSending && last?.role === 'model' && last.content.trim()) {
                                            lastSpokenIdx.current = lastIdx;
                                            speakReply(last.content);
                                        } else {
                                            lastSpokenIdx.current = lastIdx;
                                        }
                                        return true;
                                    });
                                }}
                                aria-pressed={voiceReplies}
                                aria-label={voiceReplies ? 'Mute tutor voice replies' : 'Read tutor replies aloud'}
                                title={voiceReplies ? 'Reading replies aloud (click to mute)' : 'Read tutor replies aloud'}
                                className={`icon-btn flex-shrink-0 ${voiceReplies ? 'bg-brand-accent/15 text-brand-accent' : ''}`}
                            >
                                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H3v6h3l5 4V5z" />
                                    {voiceReplies ? (
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
                                    ) : (
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M16 9l5 6m0-6l-5 6" />
                                    )}
                                </svg>
                            </button>
                            <input
                                type="text"
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                placeholder="Ask anything..."
                                className="composer"
                            />
                            <button
                                type="submit"
                                disabled={isSending || (!input.trim() && !imageData)}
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
