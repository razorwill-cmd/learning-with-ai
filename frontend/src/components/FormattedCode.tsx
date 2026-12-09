import React from 'react';
import { FormattedCodePart, Source } from '../types';
import { TextbookProse } from './TextbookProse';
import { Cites } from './SourceList';
import { CodeBlock } from './CodeBlock';
import { Diagram, LessonImage, LessonVideo } from './LessonMedia';
import { ExplainAgain } from './ExplainAgain';

const ExplanationSection: React.FC<{
  index: number;
  part: FormattedCodePart;
  sources: Source[];
  textbookPlanId?: string;
  about?: { planTitle: string; lessonTitle: string };
}> = React.memo(({ index, part, sources, about, textbookPlanId }) => {
  return (
    <section id={`part-${index}`} data-kind="text" className="scroll-mt-6 [contain-intrinsic-size:auto_200px] [content-visibility:auto]">
      {part.header && <h2 tabIndex={-1} className="mb-3 text-2xl font-semibold tracking-tight outline-none">{part.header}</h2>}
      <TextbookProse text={part.content || ''} planId={textbookPlanId} partIndex={index} className="prose max-w-[75ch] text-[17px] leading-[1.75]" />
      <Cites numbers={part.sources} sources={sources} />
      {about && (part.content || '').length > 300 && <ExplainAgain {...about} header={part.header} content={part.content || ''} />}
    </section>
  );
});

const EMPTY_SOURCES: Source[] = [];

// With `about`, each explanation section offers "Explain it differently".
export const FormattedCode: React.FC<{ parts: FormattedCodePart[]; sources?: Source[]; textbookPlanId?: string; about?: { planTitle: string; lessonTitle: string } }> = React.memo(({ parts, sources = EMPTY_SOURCES, about, textbookPlanId }) => (
  <div className="space-y-8">
    {parts.map((part, i) => part.type === 'code'
      ? <div key={i} data-kind="code"><CodeBlock code={part.content || ''} lang={part.language} runnable /><Cites numbers={part.sources} sources={sources} /></div>
      : part.type === 'explanation'
      ? <ExplanationSection key={i} index={i} part={part} sources={sources} about={about} textbookPlanId={textbookPlanId} />
      : part.type === 'diagram' ? <div key={i} data-kind="diagram"><Diagram code={part.content || ''} caption={part.caption} /></div>
      : part.type === 'image' && part.image ? <div key={i} data-kind="image"><LessonImage image={part.image} /></div>
      : part.type === 'video' && part.video ? <div key={i} data-kind="video"><LessonVideo video={part.video} note={part.content} /></div>
      : null)}
  </div>
));
