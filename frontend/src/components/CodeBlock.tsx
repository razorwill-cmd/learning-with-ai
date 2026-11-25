import React, { useMemo, useState } from 'react';
import { ClipboardIcon } from './icons/ClipboardIcon';
import { highlight } from '../lib/markdown';

export const CodeBlock: React.FC<{ code: string; lang?: string }> = ({ code, lang }) => {
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => highlight(code, lang), [code, lang]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="my-4 overflow-hidden rounded-3xl border border-brand-border bg-brand-well">
      <div className="flex items-center justify-between border-b border-brand-border px-4 py-2">
        <span className="font-mono text-xs text-brand-text-muted">{lang || 'code'}</span>
        <button onClick={copy} className="flex items-center gap-1.5 text-xs text-brand-text-muted hover:text-brand-text"><ClipboardIcon className="h-4 w-4" />{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <pre className="m-0 overflow-x-auto p-4 font-mono text-[13px] leading-relaxed"><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
    </div>
  );
};
