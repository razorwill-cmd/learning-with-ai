import React from 'react';
import { FormattedCodePart } from '../types';
import { renderMarkdown } from '../lib/markdown';
import { CodeBlock } from './CodeBlock';

export const FormattedCode: React.FC<{ parts: FormattedCodePart[] }> = ({ parts }) => (
  <div className="space-y-8">
    {parts.map((part, i) => part.type === 'code'
      ? <CodeBlock key={i} code={part.content || ''} lang={part.language} />
      : part.type === 'explanation' ? (
        <section key={i} id={`part-${i}`} className="scroll-mt-6">
          {part.header && <h2 className="mb-3 text-2xl font-medium tracking-tight">{part.header}</h2>}
          <div className="prose max-w-[75ch] text-[17px] leading-[1.75]" dangerouslySetInnerHTML={{ __html: renderMarkdown(part.content || '') }} />
        </section>
      ) : null)}
  </div>
);
