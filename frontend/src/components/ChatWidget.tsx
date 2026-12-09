
import { Dropdown } from './Dropdown';
import React, { useState, useRef, useEffect } from 'react';
import { Maximize2, RotateCw, X } from 'lucide-react';
import { ChatMessage } from '../types';
import { useConfirm } from './Confirm';
import { TutorComposer, TutorMessages, useVoiceReplies } from './TutorChat';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/src/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface ChatWidgetProps {
    subject: string | null;
    isOpen: boolean;
    onClose: () => void;
    messages: ChatMessage[];
    isSending: boolean;
    onSendMessage: (message: string, imageBase64?: string) => void;
    onReset: () => void;
    onViewFullChat?: () => void;
}

// The tutor pop-up: the shadcn chat demo's Card, floating over the page and dragged by its header.
export const ChatWidget: React.FC<ChatWidgetProps> = React.memo(({ isOpen, onClose, subject, messages, isSending, onSendMessage, onReset, onViewFullChat }) => {
    const [tutorMode, setTutorMode] = useState<'tutor' | 'interview'>(() => db.getTutorMode());
    const [tutorLang, setTutorLang] = useState<string>(() => db.getTutorLanguage());
    const [voiceReplies, toggleVoiceReplies] = useVoiceReplies(messages, isSending, isOpen);
    const confirm = useConfirm();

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
    const startOver = async () => {
        if (messages.length && !(await confirm({
            title: 'Start a new chat?',
            body: 'This conversation will be cleared. The tutor starts fresh with the lesson you have open.',
            action: 'New chat',
        }))) return;
        onReset();
    };

    // --- Dragging by the header ---
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragOffset = useRef({ x: 0, y: 0 });

    // Back to its corner once closed (after the exit has started).
    useEffect(() => {
        if (isOpen) return;
        const id = window.setTimeout(() => setPosition(p => (p.x === 0 && p.y === 0 ? p : { x: 0, y: 0 })), 300);
        return () => window.clearTimeout(id);
    }, [isOpen]);

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest('button, select, [role="combobox"], [role="group"]')) return;
        setIsDragging(true);
        dragOffset.current = { x: e.clientX - position.x, y: e.clientY - position.y };
        document.body.style.userSelect = 'none'; // no text selection while dragging
    };

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isDragging) return;
            setPosition({ x: e.clientX - dragOffset.current.x, y: e.clientY - dragOffset.current.y });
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

    if (!isOpen) return null;

    return (
        <Card
            data-chat
            role="dialog"
            aria-label="Tutor"
            className="fixed bottom-4 right-4 z-50 h-[70vh] max-h-[600px] w-[calc(100%-2rem)] max-w-lg gap-0 py-0 ring-foreground/20 shadow-float dark:ring-white/15 sm:bottom-6 sm:right-6"
            style={{ transform: `translate(${position.x}px, ${position.y}px)`, right: 'max(1rem, calc((100vw - 1720px) / 2 + 1.25rem))' }}
        >
            <CardHeader className="cursor-move select-none border-b py-3" onMouseDown={handleMouseDown}>
                <CardTitle className="flex flex-wrap items-center gap-2">
                    {tutorMode === 'interview' ? 'Mock interview' : 'Tutor'}
                    <ToggleGroup type="single" value={tutorMode} variant="segmented" size="auto" className="inline-flex gap-0 rounded-full bg-brand-text/[.06] p-0.5 text-[11px] font-normal">
                        <ToggleGroupItem value="tutor" onClick={() => switchMode('tutor')} className="rounded-full px-2 py-0.5 font-medium">Tutor</ToggleGroupItem>
                        <ToggleGroupItem value="interview" onClick={() => switchMode('interview')} className="rounded-full px-2 py-0.5 font-medium">Grill me</ToggleGroupItem>
                    </ToggleGroup>
                    <Dropdown
                        aria-label="Tutor language"
                        value={tutorLang}
                        onChange={e => switchLang(e.target.value)}
                        className="rounded-full border border-brand-border bg-brand-surface px-1.5 py-0.5 text-[11px] font-normal text-brand-text"
                    >
                        {db.COURSE_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                    </Dropdown>
                </CardTitle>
                <CardDescription className="truncate">{subject || 'Ask about anything you are studying'}</CardDescription>
                <CardAction className="flex gap-1">
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="New chat" onClick={startOver} disabled={!messages.length || isSending}><RotateCw /></Button>
                        </TooltipTrigger>
                        <TooltipContent>New chat</TooltipContent>
                    </Tooltip>
                    {onViewFullChat && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Expand chat" onClick={onViewFullChat}><Maximize2 /></Button>
                            </TooltipTrigger>
                            <TooltipContent>Open the full tutor page</TooltipContent>
                        </Tooltip>
                    )}
                    <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Close chat" onClick={onClose}><X /></Button>
                </CardAction>
            </CardHeader>
            <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
                <TutorMessages messages={messages} isSending={isSending} subject={subject} onAsk={onSendMessage} />
            </CardContent>
            <CardFooter className="border-t py-3">
                <TutorComposer mode={tutorMode} isSending={isSending} onSend={onSendMessage} voiceReplies={voiceReplies} onToggleVoiceReplies={toggleVoiceReplies} />
            </CardFooter>
        </Card>
    );
});
