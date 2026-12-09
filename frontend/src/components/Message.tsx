import React from 'react';
import { ChatMessage } from '../types';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { LoadingSpinner } from './LoadingSpinner';
import { CodeBlock } from './CodeBlock';
import { Diagram } from './LessonMedia';
import { renderMarkdown } from '../lib/markdown';

// Also matches a code block that is still being streamed.
const split = (text: string) => text.split(/(```[^\n`]*\n[\s\S]*?(?:\n```|$))/g);

export const Message: React.FC<{ message: ChatMessage }> = ({ message }) => {
  if (message.role !== 'model') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-xl rounded-br-md bg-brand-gold px-4 py-3 text-brand-ink">
          {message.image && <img src={message.image} alt="Attached" className="mb-2 max-h-56 rounded-lg object-contain" />}
          {message.content && <p className="whitespace-pre-wrap break-words text-[15px]">{message.content}</p>}
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3">
      <SiteLogoIcon className="mt-0.5 h-7 w-7 flex-shrink-0 text-brand-gold" />
      <div className="min-w-0 flex-1 pt-0.5">
        {!message.content ? <LoadingSpinner label="Thinking…" /> : split(message.content).map((part, i) => {
          const m = part.match(/^```([^\n`]*)\n([\s\S]*?)(?:\n```)?$/);
          if (m) {
            const lang = m[1].trim().toLowerCase();
            if (lang === 'mermaid' && part.endsWith('```')) return <div key={i} className="my-3"><Diagram code={m[2].trim()} /></div>;
            return <CodeBlock key={i} code={m[2]} lang={m[1].trim()} />;
          }
          return part.trim() ? <div key={i} className="prose prose-sm max-w-none text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(part) }} /> : null;
        })}
      </div>
    </div>
  );
};
