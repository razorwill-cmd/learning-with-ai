import { TutorMemory } from './TutorMemory';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Lightbulb, ListChecks, Paperclip, Plus, Sparkles, TriangleAlert, Volume2, VolumeX, X } from 'lucide-react';
import { ChatMessage } from '../types';
import { prepareImage } from '../lib/image';
import { Message, ThinkingMessage } from './Message';
import { TutorIntro } from './TutorIntro';
import { VoiceInputButton, primeVoice, speakReply, stopSpeaking } from './VoiceInputButton';
import { notify } from './Toast';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from '@/src/components/ui/input-group';
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport,
} from '@/src/components/ui/message-scroller';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { cn } from '@/src/lib/utils';

// The tutor's conversation and composer, laid out as the shadcn chat demo (TanStack AI helper page): a Message
// Scroller that keeps the newest turn in view, and an Input Group with a "+" menu and a round send button.

export type TutorMode = 'tutor' | 'interview';

// Reads each finished tutor reply aloud while switched on (and while `active`, e.g. the pop-up is open).
export const useVoiceReplies = (messages: ChatMessage[], isSending: boolean, active = true) => {
  const [on, setOn] = useState(false);
  const lastSpoken = useRef(-1);
  useEffect(() => { if (messages.length === 0) lastSpoken.current = -1; }, [messages.length]);
  useEffect(() => {
    if (!on || !active || isSending) return;
    const i = messages.length - 1, last = messages[i];
    if (i > lastSpoken.current && last?.role === 'model' && last.content.trim()) {
      lastSpoken.current = i;
      speakReply(last.content);
    }
  }, [messages, isSending, on, active]);
  useEffect(() => {
    if (!active) stopSpeaking();
    return () => stopSpeaking();
  }, [active]);
  const toggle = () => {
    primeVoice();
    setOn(v => {
      if (v) { stopSpeaking(); return false; }
      // Read the latest reply straight away if one is already on screen.
      const i = messages.length - 1, last = messages[i];
      lastSpoken.current = i;
      if (!isSending && last?.role === 'model' && last.content.trim()) speakReply(last.content);
      return true;
    });
  };
  return [on, toggle] as const;
};

// The conversation as a Markdown file.
export const exportTranscript = (messages: ChatMessage[], title: string) => {
  if (!messages.length) return;
  const lines = [
    `# AI Tutor Session — ${title}`,
    `Date: ${new Date().toLocaleDateString()}`,
    '',
    ...messages.map(m => `### ${m.role === 'user' ? 'You' : 'Tutor'}\n\n${m.content}\n`),
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `tutor-session-${new Date().toISOString().slice(0, 10)}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('Exported tutor transcript (.md).');
};

const QUICK_PROMPTS = [
  { label: 'Explain simply', text: 'Explain the key idea here simply, using everyday language.', Icon: Lightbulb },
  { label: 'Quiz me (3 questions)', text: 'Quiz me with 3 short questions on this topic, one at a time.', Icon: ListChecks },
  { label: 'Real-world analogy', text: 'Give me a vivid real-world analogy for this concept.', Icon: Sparkles },
  { label: 'Common pitfalls', text: 'What are the 3 most common mistakes beginners make with this?', Icon: TriangleAlert },
];

interface TutorMessagesProps {
  messages: ChatMessage[];
  isSending: boolean;
  subject: string | null;
  onAsk: (text: string) => void;
  // Buttons under a finished tutor reply.
  actions?: (message: ChatMessage, index: number) => React.ReactNode;
  className?: string;
}

export const TutorMessages: React.FC<TutorMessagesProps> = ({ messages, isSending, subject, onAsk, actions, className }) => {
  if (messages.length === 0 && !isSending) return <TutorIntro subject={subject} onAsk={onAsk} />;
  const waiting = isSending && messages[messages.length - 1]?.role === 'user';
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller className={className}>
        <MessageScrollerViewport aria-label="Conversation">
          <MessageScrollerContent aria-busy={isSending} className="gap-6 p-4">
            {messages.map((m, i) => {
              const done = m.role === 'model' && m.content.trim() && !(isSending && i === messages.length - 1);
              return (
                <MessageScrollerItem key={i} messageId={`turn-${i}`} scrollAnchor={m.role === 'user'}
                  className="duration-300 animate-in fade-in-0 slide-in-from-bottom-1 motion-reduce:animate-none">
                  <Message message={m} actions={done ? actions?.(m, i) : undefined} />
                </MessageScrollerItem>
              );
            })}
            {waiting && <MessageScrollerItem messageId="waiting"><ThinkingMessage /></MessageScrollerItem>}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>
    </MessageScrollerProvider>
  );
};

interface TutorComposerProps {
  mode: TutorMode;
  isSending: boolean;
  onSend: (text: string, imageBase64?: string) => void;
  voiceReplies: boolean;
  onToggleVoiceReplies: () => void;
}

export const TutorComposer: React.FC<TutorComposerProps> = ({ mode, isSending, onSend, voiceReplies, onToggleVoiceReplies }) => {
  const [input, setInput] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const canSend = !isSending && Boolean(input.trim() || image);

  const send = () => {
    if (!canSend) return;
    onSend(input.trim(), image || undefined);
    setInput('');
    setImage(null);
  };
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) prepareImage(f).then(setImage).catch(() => notify('That picture could not be read. Try a JPEG or PNG.'));
  };
  const round = 'h-8 w-8 min-w-8 rounded-full px-0';

  return (
    <form onSubmit={e => { e.preventDefault(); send(); }} className="w-full">
      <input type="file" ref={file} onChange={pick} accept="image/*" className="hidden" />
      <InputGroup>
        {image && (
          <InputGroupAddon align="block-start">
            <span className="relative">
              <img src={image} alt="Picture to send" className="h-14 w-14 rounded-md border object-cover" />
              <InputGroupButton size="icon-xs" variant="secondary" className="absolute -right-2 -top-2 rounded-full border" aria-label="Remove picture" onClick={() => setImage(null)}>
                <X />
              </InputGroupButton>
            </span>
          </InputGroupAddon>
        )}
        <InputGroupTextarea
          aria-label={mode === 'interview' ? 'Your answer' : 'Message the tutor'}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          placeholder={mode === 'interview' ? 'Type or speak your answer…' : 'Ask anything…'}
          rows={1}
          className="max-h-40 min-h-14 px-3 py-2.5 text-[15px] [field-sizing:content]"
        />
        <InputGroupAddon align="block-end" className="pt-1">
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <InputGroupButton variant="outline" size="icon-sm" className="rounded-full" aria-label="Add to your message"><Plus /></InputGroupButton>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>Add a picture or a quick ask</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="start" side="top" className="w-52">
              <DropdownMenuItem onSelect={() => file.current?.click()}><Paperclip />Add a picture</DropdownMenuItem>
              {mode === 'tutor' && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Ask the tutor to…</DropdownMenuLabel>
                  {QUICK_PROMPTS.map(({ label, text, Icon }) => (
                    <DropdownMenuItem key={label} disabled={isSending} onSelect={() => onSend(text)}><Icon />{label}</DropdownMenuItem>
                  ))}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <TutorMemory draft={input} />
          <VoiceInputButton
            label="Speak to the tutor"
            disabled={isSending}
            className={round}
            onTranscript={spoken => setInput(prev => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))}
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <Toggle pressed={voiceReplies} onClick={onToggleVoiceReplies} aria-label={voiceReplies ? 'Mute tutor voice replies' : 'Read tutor replies aloud'}
                className={cn(round, 'text-muted-foreground data-[state=on]:bg-brand-accent/15 data-[state=on]:text-brand-accent')}>
                {voiceReplies ? <Volume2 /> : <VolumeX />}
              </Toggle>
            </TooltipTrigger>
            <TooltipContent>{voiceReplies ? 'Reading replies aloud (click to mute)' : 'Read tutor replies aloud'}</TooltipContent>
          </Tooltip>
          <InputGroupButton type="submit" variant="default" size="icon-sm" className="ml-auto rounded-full" disabled={!canSend}>
            <ArrowUp />
            <span className="sr-only">Send message</span>
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
};
