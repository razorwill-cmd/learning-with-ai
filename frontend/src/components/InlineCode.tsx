import React from 'react';

// Text of a question, an answer or an explanation, with what stands in `backticks` shown as code.
export const InlineCode: React.FC<{ text: string | undefined }> = ({ text = '' }) => (
  <>{text.split(/(`[^`\n]+`)/).map((part, i) => (i % 2
    ? <code key={i} className="rounded bg-brand-text/10 px-1 py-0.5 font-mono text-[.9em]">{part.slice(1, -1)}</code>
    : part))}</>
);
