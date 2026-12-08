
import { Dropdown } from './Dropdown';
import React, { useState, useRef, useEffect } from 'react';
import { prepareImage } from '../lib/image';
import { ChatMessage } from '../types';
import { Message } from './Message';
import { TutorIntro } from './TutorIntro';
import { XIcon } from './icons/XIcon';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { ExpandIcon } from './icons/ExpandIcon';
import { PaperclipIcon } from './icons/PaperclipIcon';
import { notify } from './Toast';
import { scrollBehavior } from '../lib/motion';
import { VoiceInputButton, primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';
import * as db from '../services/db';

interface ChatWidgetProps {
    subject: string | null;
    isOpen: boolean;
    onClose: () => void;
    messages: ChatMessage[];
    isSending: boolean;
    onSendMessage: (message: string, imageBase64?: string) => void;
    onViewFullChat?: () => void;
}

export const ChatWidget: React.FC<ChatWidgetProps> = ({ isOpen, onClose, subject, messages, isSending, onSendMessage, onViewFullChat }) => {
    const [input, setInput] = useState('');
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [imageData, setImageData] = useState<string | null>(null);
    const [voiceReplies, setVoiceReplies] = useState(false);
    const [tutorMode, setTutorMode] = useState<'tutor' | 'interview'>(() => db.getTutorMode());
    const [tutorLang, setTutorLang] = useState<string>(() => db.getTutorLanguage());
    const lastSpokenIdx = useRef(-1);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const sync = () => {
            setTutorMode(db.getTutorMode());
            setTutorLang(db.getTutorLanguage());
        };
        window.addEventListener('lwa:tutor-mode-changed', sync);
        return () => window.removeEventListener('lwa:tutor-mode-changed', sync);
    }, []);

    const switchMode = (next: 'tutor' | 'interview') => {
        db.setTutorMode(next);
        setTutorMode(next);
    };
    const switchLang = (next: string) => {
        db.setTutorLanguage(next);
        setTutorLang(next);
    };

    useEffect(() => {
        if (!voiceReplies || !isOpen || isSending) return;
        const lastIdx = messages.length - 1;
        const last = messages[lastIdx];
        if (lastIdx > lastSpokenIdx.current && last?.role === 'model' && last.content.trim()) {
            lastSpokenIdx.current = lastIdx;
            speakReply(last.content);
        }
    }, [messages, isSending, voiceReplies, isOpen]);

    useEffect(() => {
        if (!isOpen) stopSpeaking();
        return () => stopSpeaking();
    }, [isOpen]);

    // --- Draggable State & Logic ---
    const widgetRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragOffset = useRef({ x: 0, y: 0 });
    
    // Reset position when widget is closed
    useEffect(() => {
        if (!isOpen) {
            // Give it a moment for the exit animation to start before resetting
            setTimeout(() => {
                setPosition({ x: 0, y: 0 });
            }, 300);
        }
    }, [isOpen]);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: scrollBehavior() });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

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

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
        setIsDragging(true);
        // The offset is the difference between the mouse click and the current translated position.
        dragOffset.current = {
            x: e.clientX - position.x,
            y: e.clientY - position.y
        };
        document.body.style.userSelect = 'none'; // Prevent text selection during drag
    };
    
    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isDragging) return;
            
            // Set the new position directly without boundary checks for free movement
            setPosition({
                x: e.clientX - dragOffset.current.x,
                y: e.clientY - dragOffset.current.y,
            });
        };

        const handleMouseUp = () => {
            setIsDragging(false);
            document.body.style.userSelect = '';
        };
        
        if (isDragging) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
        }

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
            document.body.style.userSelect = '';
        };
    }, [isDragging]);
    
    if (!isOpen) {
        return null;
    }

    return (
        <div 
            ref={widgetRef} data-chat
            className="sheen fixed bottom-4 right-4 sm:bottom-6 sm:right-6 w-[calc(100%-2rem)] max-w-lg h-[70vh] max-h-[600px] z-50 flex flex-col shadow-float rounded-xl border border-brand-border bg-brand-surface overflow-hidden"
            style={{ transform: `translate(${position.x}px, ${position.y}px)`, right: 'max(1rem, calc((100vw - 1720px) / 2 + 1.25rem))' }}
        >
            {/* Header */}
            <div 
                className="flex-shrink-0 h-16 flex items-center justify-between px-4 border-b border-brand-border cursor-move"
                onMouseDown={handleMouseDown}
            >
                <div className="min-w-0 select-none">
                    <div className="flex items-center gap-2">
                        <h3 className="text-lg font-semibold leading-tight">{tutorMode === 'interview' ? 'Mock interview' : 'Tutor'}</h3>
                        <div className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-[11px]" onMouseDown={e => e.stopPropagation()}>
                            <button aria-pressed={tutorMode === 'tutor'} type="button" onClick={() => switchMode('tutor')} className={`rounded-full px-2 py-0.5 font-medium transition ${tutorMode === 'tutor' ? 'seg-on' : 'text-brand-text-muted hover:text-brand-text'}`}>Tutor</button>
                            <button aria-pressed={tutorMode === 'interview'} type="button" onClick={() => switchMode('interview')} className={`rounded-full px-2 py-0.5 font-medium transition ${tutorMode === 'interview' ? 'seg-on' : 'text-brand-text-muted hover:text-brand-text'}`}>Grill me</button>
                        </div>
                        <Dropdown
                            aria-label="Tutor language"
                            value={tutorLang}
                            onMouseDown={e => e.stopPropagation()}
                            onChange={e => switchLang(e.target.value)}
                            className="rounded-full border border-brand-border bg-brand-surface px-1.5 py-0.5 text-[11px] text-brand-text"
                        >
                            {db.COURSE_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                        </Dropdown>
                    </div>
                    {subject && <p className="truncate text-sm text-brand-text-muted">{subject}</p>}
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            primeVoice();
                            setVoiceReplies(v => {
                                if (v) {
                                    stopSpeaking();
                                    return false;
                                }
                                // Read the latest tutor reply immediately if one is already on screen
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
                        className={`p-2 rounded-full transition-colors cursor-pointer ${voiceReplies ? 'bg-brand-accent/15 text-brand-accent' : 'text-brand-text-muted hover:bg-brand-surface-light'}`}
                    >
                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M11 5L6 9H3v6h3l5 4V5z" />
                            {voiceReplies ? (
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
                            ) : (
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16 9l5 6m0-6l-5 6" />
                            )}
                        </svg>
                    </button>
                    {onViewFullChat && (
                        <button onClick={onViewFullChat} className="p-2 rounded-full text-brand-text-muted hover:bg-brand-surface-light transition-colors cursor-pointer" aria-label="Expand chat">
                            <ExpandIcon className="w-5 h-5" />
                        </button>
                    )}
                    <button onClick={onClose} className="p-2 rounded-full text-brand-text-muted hover:bg-brand-surface-light transition-colors cursor-pointer" aria-label="Close chat">
                        <XIcon className="w-6 h-6" />
                    </button>
                </div>
            </div>

            {/* Messages */}
            <div className="flex-1 p-4 overflow-y-auto">
                <div className="space-y-4">
                    {messages.length === 0 && !isSending && <TutorIntro subject={subject} onAsk={onSendMessage} />}
                            {messages.map((msg, index) => (
                        <Message key={index} message={msg} />
                    ))}
                    {isSending && messages[messages.length - 1]?.role === 'user' && <Message message={{ role: 'model', content: '' }} />}
                </div>
                <div ref={messagesEndRef} />
            </div>

            {/* Input Form */}
            <div className="flex-shrink-0 p-4 border-t border-brand-border">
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
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder={tutorMode === 'interview' ? 'Type or speak your answer…' : 'Ask anything...'}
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
            </div>
        </div>
    );
};
