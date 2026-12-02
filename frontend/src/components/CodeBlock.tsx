import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardIcon } from './icons/ClipboardIcon';
import { PlayIcon } from './icons/PlayIcon';
import { StopIcon } from './icons/StopIcon';
import { highlight } from '../lib/markdown';
import { RunEvent, runCode, runnableLanguage } from '../lib/runner';

// Commands and plain text wrap, so a long command is readable without scrolling sideways.
// Other code keeps its lines, because wrapping would make indentation misleading.
const WRAP = /^(|bash|sh|shell|zsh|fish|console|terminal|shellsession|powershell|pwsh|ps1|ps|cmd|bat|batch|text|plain|plaintext|txt|output)$/i;

type Line = { kind: 'out' | 'err'; text: string } | { kind: 'image'; data: string };

// In lessons, Python and JavaScript can be edited and run right here (see lib/runner.ts).
export const CodeBlock: React.FC<{ code: string; lang?: string; runnable?: boolean }> = ({ code, lang, runnable = false }) => {
  const runLang = runnable ? runnableLanguage(lang) : null;
  const [text, setText] = useState(code);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'running'>('idle');
  const stop = useRef<(() => void) | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { stop.current?.(); setText(code); setEditing(false); setLines(null); }, [code]);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => { if (editing && area.current) { area.current.style.height = '0'; area.current.style.height = area.current.scrollHeight + 'px'; } }, [editing, text]);

  const html = useMemo(() => highlight(text, lang), [text, lang]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  };
  const run = () => {
    if (!runLang) return;
    stop.current?.();
    setLines([]);
    setState('running');
    const add = (l: Line) => setLines(prev => {
      const all = [...(prev ?? [])], last = all[all.length - 1];
      if (l.kind !== 'image' && last && last.kind === l.kind) all[all.length - 1] = { ...last, text: last.text + l.text }; else all.push(l);
      return all;
    });
    stop.current = runCode(runLang, text, (e: RunEvent) => {
      if (e.status) setState(e.status);
      if (e.out) add({ kind: 'out', text: e.out });
      if (e.err) add({ kind: 'err', text: e.err });
      if (e.image) add({ kind: 'image', data: e.image });
      if (e.done) { setState('idle'); stop.current = null; }
    });
  };
  const changed = text !== code;
  const button = 'flex items-center gap-1.5 text-xs text-brand-text-muted hover:text-brand-text disabled:opacity-40';

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-brand-border bg-brand-well">
      <div className="flex items-center justify-between gap-3 border-b border-brand-border px-4 py-2">
        <span className="font-mono text-xs text-brand-text-muted">{lang || 'code'}</span>
        <div className="flex items-center gap-4 print:hidden">
          {runLang && (changed
            ? <button onClick={() => { setText(code); setEditing(false); }} className={button}>Reset</button>
            : !editing && <button onClick={() => setEditing(true)} className={button}>Edit</button>)}
          <button onClick={copy} className={button}><ClipboardIcon className="h-4 w-4" />{copied ? 'Copied' : 'Copy'}</button>
          {runLang && (state === 'idle'
            ? <button onClick={run} className="flex items-center gap-1.5 rounded-lg border border-brand-border px-3 py-1 text-xs font-medium text-brand-text hover:bg-brand-surface-light"><PlayIcon className="h-3.5 w-3.5" />Run</button>
            : <button onClick={() => stop.current?.()} className="flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-surface-light px-3 py-1 text-xs font-medium text-brand-text hover:brightness-110"><StopIcon className="h-3.5 w-3.5" />Stop</button>)}
        </div>
      </div>
      {editing
        ? <textarea ref={area} value={text} onChange={e => setText(e.target.value)} spellCheck={false} aria-label={`Edit the ${lang} code`}
            onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget, s = t.selectionStart; setText(text.slice(0, s) + '    ' + text.slice(t.selectionEnd)); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 4; }); } if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } }}
            className="block w-full resize-none overflow-hidden bg-transparent p-4 font-mono text-[13px] leading-relaxed text-brand-text focus:outline-none" />
        : <pre onDoubleClick={() => runLang && setEditing(true)} className={`m-0 p-4 font-mono text-[13px] leading-relaxed ${WRAP.test((lang || '').trim()) ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'overflow-x-auto'}`}><code dangerouslySetInnerHTML={{ __html: html }} /></pre>}
      {lines && (
        <div className="border-t border-brand-border bg-brand-surface/40 px-4 py-3" aria-live="polite">
          <p className="mb-2 text-xs text-brand-text-muted">{state === 'loading' ? 'Starting Python… the first run downloads it, so this can take a few seconds.' : state === 'running' ? 'Running…' : 'Output'}</p>
          {lines.length === 0 && state === 'idle' && <p className="font-mono text-[13px] text-brand-text-muted">(no output)</p>}
          {lines.map((l, i) => l.kind === 'image'
            ? <img key={i} src={`data:image/png;base64,${l.data}`} alt="Chart made by the code" className="my-2 max-w-full rounded-xl bg-white" />
            : <pre key={i} className={`m-0 whitespace-pre-wrap font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere] ${l.kind === 'err' ? 'text-brand-bad' : 'text-brand-text'}`}>{l.text}</pre>)}
        </div>
      )}
    </div>
  );
};
