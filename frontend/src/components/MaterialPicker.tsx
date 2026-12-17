import React, { useRef, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { MAX_FILE_BYTES } from '../services/db';
import type { useMaterial } from '../hooks/useMaterial';
import { MaterialReading, MaterialReady } from './MaterialProgress';
import { UploadIcon } from './icons/UploadIcon';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Textarea } from '@/src/components/ui/textarea';

const ACCEPT = '.pdf,.docx,.txt,.md,.markdown';

// Optional: build the course from the learner's own notes, a textbook, a PDF, or a web/YouTube URL.
export const MaterialPicker: React.FC<{ source: ReturnType<typeof useMaterial> }> = ({ source }) => {
  const { material, sending, busy, error, setError } = source;
  const [mode, setMode] = useState<'file' | 'paste' | 'url'>('file');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const pick = (file?: File) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) setError('That file is too large. The limit is 100 MB.');
    else if (!file.size) setError('That file is empty.');
    else void source.addFile(file);
    if (input.current) input.current.value = '';
  };

  if (sending) return <MaterialReading name={sending.name} sent={sending.fraction} onCancel={source.remove} />;
  if (material?.status === 'reading') return <MaterialReading name={material.name} material={material} onCancel={source.remove} />;
  if (material) return <>
    <MaterialReady key={`${material.id}-${material.language ?? ''}`} material={material} onRemove={source.remove} onReadAgain={source.readAgain} />
    {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
  </>;

  return (
    <div>
      <Tabs value={mode} activationMode="manual" className="mt-3"><TabsList aria-label="How to add material" className="h-auto flex-wrap justify-start">
        {([['file', 'Upload a file'], ['paste', 'Paste text'], ['url', 'From a URL']] as const).map(([m, label]) => (
          <TabsTrigger value={m} key={m} onClick={() => { setMode(m); setError(''); }}>{label}</TabsTrigger>
        ))}
      </TabsList></Tabs>
      {mode === 'file'
        ? <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            className={`mt-3 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-brand-border p-6 text-center hover:bg-brand-text/[.03] focus-within:ring-2 focus-within:ring-brand-gold-text ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            <UploadIcon className="h-6 w-6 text-brand-text-muted" />
            <span className="font-medium">Choose a textbook, syllabus PDF, or file</span>
            <span className="text-sm text-brand-text-muted">PDF, scanned PDF, Word (.docx), text or Markdown, up to 100 MB</span>
            <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={e => pick(e.target.files?.[0])} />
          </label>
        : mode === 'paste'
        ? <div className="mt-3">
            <label htmlFor="material-text" className="sr-only">Paste your material</label>
            <Textarea id="material-text" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="Paste class notes, a chapter or an article" />
            <Button variant="outline" className="mt-2" type="button" disabled={busy || text.trim().length < 200} onClick={() => source.addText({ name: 'Pasted notes', text })}>{busy ? 'Reading it…' : 'Use this text'}</Button>
            {text.trim() && text.trim().length < 200 && <span className="ml-3 text-sm text-brand-text-muted">Add a little more text first.</span>}
          </div>
        : <div className="mt-3">
            <label htmlFor="material-url" className="sr-only">Web page or YouTube URL</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input className="flex-1" id="material-url" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/article or YouTube video link" />
              <Button variant="outline" className="flex-shrink-0" type="button" disabled={busy || !/^https?:\/\/.+/i.test(url.trim())} onClick={() => source.addText({ url: url.trim() })}>{busy ? 'Fetching…' : 'Fetch content'}</Button>
            </div>
            <p className="mt-2 text-xs text-brand-text-muted">Imports readable text from web articles, docs, Markdown files, or YouTube videos with captions.</p>
          </div>}
      {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
    </div>
  );
};
