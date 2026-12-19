import React, { useEffect, useRef, useState } from 'react';
import { FileCode, Play, Square } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { CodeBlock as Block, CodeBlockActions, CodeBlockContent, CodeBlockCopyButton, CodeBlockFooter, CodeBlockHeader, CodeBlockLine, CodeBlockTitle } from '@/src/components/ui/code-block';
import { useHighlightedCode } from '@/src/hooks/use-highlighted-code';
import { RunEvent, runCode, runnableLanguage } from '../lib/runner';

// Commands and plain text wrap, so a long command is readable without scrolling sideways.
// Other code keeps its lines, because wrapping would make indentation misleading.
const WRAP = /^(|bash|sh|shell|zsh|fish|console|terminal|shellsession|powershell|pwsh|ps1|ps|cmd|bat|batch|text|plain|plaintext|txt|output)$/i;

type Line = { kind: 'out' | 'err'; text: string } | { kind: 'image'; data: string };

// In lessons, Python and JavaScript can be edited and run right here (see lib/runner.ts).
export const CodeBlock: React.FC<{ code: string; lang?: string; runnable?: boolean }> = React.memo(({ code, lang, runnable = false }) => {
  const runLang = runnable ? runnableLanguage(lang) : null;
  const [text, setText] = useState(code);
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'running'>('idle');
  const stop = useRef<(() => void) | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { stop.current?.(); setText(code); setEditing(false); setLines(null); }, [code]);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => { if (editing && area.current) { area.current.style.height = '0'; area.current.style.height = area.current.scrollHeight + 'px'; } }, [editing, text]);

  const highlighted = useHighlightedCode(text, lang || '', !editing); // skip Shiki while editing in <textarea>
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

  // shadcn/ui Code Block: the language as its title, Copy (and Edit, Run) in the header, run output in the footer.
  return (
    <Block className="my-4 bg-brand-well/60">
      <CodeBlockHeader>
        <CodeBlockTitle className="font-mono text-xs font-normal text-muted-foreground"><FileCode />{lang || 'code'}</CodeBlockTitle>
        <CodeBlockActions className="print:hidden">
          {runLang && (changed
            ? <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => { setText(code); setEditing(false); }}>Reset</Button>
            : !editing && <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setEditing(true)}>Edit</Button>)}
          <CodeBlockCopyButton value={text} />
          {runLang && (state === 'idle'
            ? <Button variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 [&_svg]:size-3.5" onClick={run}><Play fill="currentColor" />Run</Button>
            : <Button variant="secondary" size="sm" className="h-7 gap-1.5 px-2.5 [&_svg]:size-3.5" onClick={() => stop.current?.()}><Square fill="currentColor" />Stop</Button>)}
        </CodeBlockActions>
      </CodeBlockHeader>
      {editing
        ? <textarea ref={area} value={text} onChange={e => setText(e.target.value)} spellCheck={false} aria-label={`Edit the ${lang} code`}
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); setEditing(false); return; } if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget, s = t.selectionStart; setText(text.slice(0, s) + '    ' + text.slice(t.selectionEnd)); requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = s + 4; }); } if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } }}
            className="block w-full resize-none overflow-hidden bg-transparent px-3 pb-3 pt-2 font-mono text-[13px] leading-relaxed text-foreground focus:outline-none" />
        : <CodeBlockContent wrap={WRAP.test((lang || '').trim())} onDoubleClick={() => runLang && setEditing(true)} className="text-[13px]">
            {highlighted.map((line, i) => <CodeBlockLine key={i}>{line}</CodeBlockLine>)}
          </CodeBlockContent>}
      {lines && (
        <CodeBlockFooter className="flex-col items-stretch gap-0 border-t pt-3" aria-live="polite">
          <p className={`mb-2 text-xs text-brand-text-muted ${state === 'idle' ? '' : 'shimmer'}`}>{state === 'loading' ? 'Starting Python… the first run downloads it, so this can take a few seconds.' : state === 'running' ? 'Running…' : 'Output'}</p>
          {lines.length === 0 && state === 'idle' && <p className="font-mono text-[13px] text-brand-text-muted">(no output)</p>}
          {lines.map((l, i) => l.kind === 'image'
            ? <img key={i} src={`data:image/png;base64,${l.data}`} alt="Chart made by the code" className="my-2 max-w-full rounded-xl bg-white" />
            : <pre key={i} className={`m-0 whitespace-pre-wrap font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere] ${l.kind === 'err' ? 'text-brand-bad' : 'text-brand-text'}`}>{l.text}</pre>)}
        </CodeBlockFooter>
      )}
    </Block>
  );
});
