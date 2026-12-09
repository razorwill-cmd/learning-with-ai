
import { Dropdown } from './Dropdown';
import React, { useState, useEffect } from 'react';
import { Check, Copy, Download, Layers, RotateCw } from 'lucide-react';
import { PageHeader } from './Page';
import { ChatMessage, LearningPlan } from '../types';
import { notify } from './Toast';
import { useConfirm } from './Confirm';
import { TutorComposer, TutorMessages, exportTranscript, useVoiceReplies } from './TutorChat';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/src/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface ChatViewProps {
    subject: string | null;
    messages: ChatMessage[];
    isSending: boolean;
    onSendMessage: (message: string, imageBase64?: string) => void;
    onReset: () => void;
    onBack: () => void;
    activePlan: LearningPlan | null;
}

// The tutor's own page, built as the shadcn chat demo: one Card with the conversation's header and actions, a
// Message Scroller, and the Input Group composer in its footer.
export const ChatView: React.FC<ChatViewProps> = ({ subject, messages, isSending, onSendMessage, onReset, onBack, activePlan }) => {
    const [tutorMode, setTutorMode] = useState<'tutor' | 'interview'>(() => db.getTutorMode());
    const [tutorLang, setTutorLang] = useState<string>(() => db.getTutorLanguage());
    const [savedMsgIdx, setSavedMsgIdx] = useState<Set<number>>(() => new Set());
    const [voiceReplies, toggleVoiceReplies] = useVoiceReplies(messages, isSending);
    const confirm = useConfirm();

    useEffect(() => {
        const sync = () => {
            setTutorMode(db.getTutorMode());
            setTutorLang(db.getTutorLanguage());
        };
        window.addEventListener('lwa:tutor-mode-changed', sync);
        return () => window.removeEventListener('lwa:tutor-mode-changed', sync);
    }, []);
    useEffect(() => { if (messages.length === 0) setSavedMsgIdx(new Set()); }, [messages.length]);

    const switchMode = (next: 'tutor' | 'interview') => {
        db.setTutorMode(next);
        setTutorMode(next);
    };
    const switchLang = (next: string) => {
        db.setTutorLanguage(next);
        setTutorLang(next);
    };

    const getHeaderText = () => subject || activePlan?.title || 'Ask about anything you are studying';
    const exportMd = () => exportTranscript(messages, getHeaderText());

    const startOver = async () => {
        if (messages.length && !(await confirm({
            title: 'Start a new chat?',
            body: 'This conversation will be cleared. The tutor starts fresh with the lesson you have open.',
            action: 'New chat',
            backup: exportMd,
        }))) return;
        onReset();
    };

    const saveReplyToFlashcard = async (idx: number) => {
        const reply = messages[idx];
        if (!reply || reply.role !== 'model' || savedMsgIdx.has(idx)) return;
        const prevUser = [...messages.slice(0, idx)].reverse().find(m => m.role === 'user');
        const front = prevUser?.content?.trim().slice(0, 260) || `Key takeaway from ${getHeaderText()}`;
        const back = reply.content.trim().slice(0, 800);
        try {
            await db.addFlashcard({ front, back, planId: activePlan?.id });
            setSavedMsgIdx(prev => new Set(prev).add(idx));
            notify('Saved tutor explanation to Flashcards.');
        } catch {
            notify('Could not save flashcard.');
        }
    };

    const replyActions = (msg: ChatMessage, index: number) => (
        <>
            <Button variant="ghost" size="xs" className="text-muted-foreground" disabled={savedMsgIdx.has(index)} onClick={() => saveReplyToFlashcard(index)}>
                {savedMsgIdx.has(index) ? <><Check className="text-brand-good" />Saved to Flashcards</> : <><Layers />Flashcard</>}
            </Button>
            <Button variant="ghost" size="xs" className="text-muted-foreground"
                onClick={() => { navigator.clipboard.writeText(msg.content).then(() => notify('Copied reply.')).catch(() => undefined); }}>
                <Copy />Copy
            </Button>
        </>
    );

    return (
        <div className="page-fixed">
            <div className="flex min-h-0 w-full flex-1 flex-col">
                <PageHeader
                    title={tutorMode === 'interview' ? 'Mock interview' : 'Tutor'}
                    intro={tutorMode === 'interview' ? 'Socratic oral exam — answer clearly, defend trade-offs, and get a readiness score.' : getHeaderText()}
                    onBack={onBack}
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <ToggleGroup type="single" value={tutorMode} variant="segmented" size="auto" className="inline-flex gap-0 rounded-full bg-brand-text/[.06] p-0.5 text-xs">
                            <ToggleGroupItem value="tutor" onClick={() => switchMode('tutor')} className="rounded-full px-3 py-1 font-medium">Tutor</ToggleGroupItem>
                            <ToggleGroupItem value="interview" onClick={() => switchMode('interview')} className="rounded-full px-3 py-1 font-medium">Mock interview</ToggleGroupItem>
                        </ToggleGroup>
                        <Dropdown
                            aria-label="Tutor language"
                            value={tutorLang}
                            onChange={e => switchLang(e.target.value)}
                            className="rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 text-xs text-brand-text"
                        >
                            {db.COURSE_LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                        </Dropdown>
                    </div>
                </PageHeader>

                <Card className="min-h-0 flex-1 gap-0 py-0">
                    <CardHeader className="border-b py-3">
                        <CardTitle>{messages.length ? 'Conversation' : 'New chat'}</CardTitle>
                        <CardDescription>{messages.length ? `${messages.filter(m => m.role === 'user').length} asked · replies in ${tutorLang}` : `Replies in ${tutorLang}. Starts over when you switch courses.`}</CardDescription>
                        <CardAction className="flex gap-1.5">
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="outline" size="icon" aria-label="Export as Markdown" onClick={exportMd} disabled={!messages.length}><Download /></Button>
                                </TooltipTrigger>
                                <TooltipContent>Export .md</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button variant="outline" size="icon" aria-label="New chat" onClick={startOver} disabled={!messages.length || isSending}><RotateCw /></Button>
                                </TooltipTrigger>
                                <TooltipContent>New chat</TooltipContent>
                            </Tooltip>
                        </CardAction>
                    </CardHeader>
                    <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
                        <TutorMessages messages={messages} isSending={isSending} subject={subject} onAsk={onSendMessage} actions={replyActions} />
                    </CardContent>
                    <CardFooter className="border-t py-3">
                        <TutorComposer mode={tutorMode} isSending={isSending} onSend={onSendMessage} voiceReplies={voiceReplies} onToggleVoiceReplies={toggleVoiceReplies} />
                    </CardFooter>
                </Card>
            </div>
        </div>
    );
};
