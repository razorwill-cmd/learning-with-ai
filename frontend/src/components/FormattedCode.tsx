import React from 'react';
import { FormattedCodePart, Source } from '../types';
import { renderMarkdown } from '../lib/markdown';
import { Cites } from './SourceList';
import { CodeBlock } from './CodeBlock';
import { Diagram, LessonImage, LessonVideo } from './LessonMedia';
import { ExplainAgain } from './ExplainAgain';

// With `about`, each explanation section offers "Explain it differently".
export const FormattedCode: React.FC<{ parts: FormattedCodePart[]; sources?: Source[]; about?: { planTitle: string; lessonTitle: string } }> = ({ parts, sources = [], about }) => (
  <div className="space-y-8">
    {parts.map((part, i) => part.type === 'code'
      ? <div key={i}><CodeBlock code={part.content || ''} lang={part.language} runnable /><Cites numbers={part.sources} sources={sources} /></div>
      : part.type === 'explanation' ? (
        <section key={i} id={`part-${i}`} className="scroll-mt-6">
          {part.header && <h2 tabIndex={-1} className="mb-3 text-2xl font-semibold tracking-tight outline-none">{part.header}</h2>}
          <div className="prose max-w-[75ch] text-[17px] leading-[1.75]" dangerouslySetInnerHTML={{ __html: renderMarkdown(part.content || '') }} />
          <Cites numbers={part.sources} sources={sources} />
          {about && (part.content || '').length > 300 && <ExplainAgain {...about} header={part.header} content={part.content || ''} />}
        </section>
      ) : part.type === 'diagram' ? <Diagram key={i} code={part.content || ''} caption={part.caption} />
      : part.type === 'image' && part.image ? <LessonImage key={i} image={part.image} />
      : part.type === 'video' && part.video ? <LessonVideo key={i} video={part.video} note={part.content} />
      : null)}
  </div>
);
