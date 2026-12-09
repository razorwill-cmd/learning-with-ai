import React, { useMemo } from 'react';
import { ChatMessage } from '../types';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { CodeBlock } from './CodeBlock';
import { Diagram } from './LessonMedia';
import { renderMarkdown } from '../lib/markdown';
import { Message as MessageRow, MessageAvatar, MessageContent, MessageFooter } from '@/src/components/ui/message';

// Also matches a code block that is still being streamed.
const split = (text: string) => text.split(/(```[^\n`]*\n[\s\S]*?(?:\n```|$))/g);

const TutorAvatar = () => (
  <MessageAvatar className="size-8 bg-transparent"><SiteLogoIcon className="h-7 w-7 text-brand-gold" /></MessageAvatar>
);

// The tutor is still writing: shadcn's shimmer on a quiet line, as the shadcn chat demo shows its pending turn.
export const ThinkingMessage: React.FC<{ label?: string }> = ({ label = 'Thinking…' }) => (
  <MessageRow>
    <TutorAvatar />
    <MessageContent><span className="shimmer w-fit text-sm" role="status">{label}</span></MessageContent>
  </MessageRow>
);

type Part =
  | { kind: 'mermaid'; code: string }
  | { kind: 'code'; code: string; lang: string }
  | { kind: 'md'; html: string };

// One turn of a tutor conversation (shadcn/ui Message): the learner's on the right in a muted bubble, the tutor's on
// the left with its mark, in plain text with code blocks and diagrams. `actions` sit under a finished reply.
export const Message: React.FC<{ message: ChatMessage; actions?: React.ReactNode }> = React.memo(({ message, actions }) => {
  const parts = useMemo<Part[]>(() => {
    if (message.role !== 'model' || !message.content) return [];
    const out: Part[] = [];
    for (const part of split(message.content)) {
      const m = part.match(/^```([^\n`]*)\n([\s\S]*?)(?:\n```)?$/);
      if (m) {
        const lang = m[1].trim().toLowerCase();
        if (lang === 'mermaid' && part.endsWith('```')) out.push({ kind: 'mermaid', code: m[2].trim() });
        else out.push({ kind: 'code', code: m[2], lang: m[1].trim() });
      } else if (part.trim()) {
        out.push({ kind: 'md', html: renderMarkdown(part) });
      }
    }
    return out;
  }, [message.role, message.content]);

  if (message.role !== 'model') {
    return (
      <MessageRow align="end">
        <MessageContent>
          <div className="w-fit max-w-[85%] self-end rounded-2xl bg-muted px-3.5 py-2 text-foreground">
            {message.image && <img src={message.image} alt="Attached" className="mb-2 max-h-56 rounded-lg object-contain" />}
            {message.content && <p className="whitespace-pre-wrap break-words text-[15px]">{message.content}</p>}
          </div>
        </MessageContent>
      </MessageRow>
    );
  }
  if (!message.content) return <ThinkingMessage />;
  return (
    <MessageRow>
      <TutorAvatar />
      <MessageContent className="gap-1">
        <div className="min-w-0">
          {parts.map((part, i) => {
            if (part.kind === 'mermaid') return <div key={i} className="my-3"><Diagram code={part.code} /></div>;
            if (part.kind === 'code') return <CodeBlock key={i} code={part.code} lang={part.lang} />;
            return <div key={i} className="prose prose-sm max-w-none text-[15px]" dangerouslySetInnerHTML={{ __html: part.html }} />;
          })}
        </div>
        {actions && <MessageFooter className="gap-1 px-0">{actions}</MessageFooter>}
      </MessageContent>
    </MessageRow>
  );
});
