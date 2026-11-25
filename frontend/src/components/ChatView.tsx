
import React, { useState, useEffect, useRef } from 'react';
import { PageHeader } from './Page';
import { prepareImage } from '../lib/image';
import { ChatMessage, LearningPlan, Lesson } from '../types';
import { Message } from './Message';
import { LoadingSpinner } from './LoadingSpinner';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { PaperclipIcon } from './icons/PaperclipIcon';
import { XIcon } from './icons/XIcon';

interface ChatViewProps {
    messages: ChatMessage[];
    isSending: boolean;
    onSendMessage: (message: string, imageBase64?: string) => void;
    onBack: () => void;
    activePlan: LearningPlan | null;
    activeLesson: Lesson | null;
}

export const ChatView: React.FC<ChatViewProps> = ({ messages, isSending, onSendMessage, onBack, activePlan, activeLesson }) => {
    const [input, setInput] = useState('');
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [imageData, setImageData] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to bottom of messages
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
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
        prepareImage(file).then(url => { setImageData(url); setImagePreview(url); }).catch(() => alert('That picture could not be read. Try a JPEG or PNG.'));
    };
    
    const removeImage = () => {
        setImageData(null);
        setImagePreview(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const getHeaderText = () => {
        if (activePlan && activeLesson) {
            const currentModule = activePlan.modules.find(m => m.lessons?.some(l => l.title === activeLesson.title));
            return currentModule ? currentModule.title : 'Ask about anything you are studying';
        }
        if (activePlan) {
            return activePlan.title;
        }
        return 'Ask about anything you are studying';
    };

    return (
        <div className="page-fixed">
            <div className="flex min-h-0 w-full flex-1 flex-col">
                <PageHeader title="Tutor" intro={getHeaderText()} onBack={onBack} />

                <div className="card flex min-h-0 flex-1 flex-col p-5">
                    {/* Chat Messages Container */}
                    <div className="flex-1 overflow-y-auto pr-2">
                        <div className="space-y-6">
                            {messages.length === 0 && !isSending && <div className="grid place-items-center px-6 py-16 text-center"><p className="font-display text-xl font-medium">Ask about anything you are studying</p><p className="mt-2 text-brand-text-muted">Inside a plan, the tutor becomes an expert in that subject. You can attach a picture too.</p></div>}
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
