import React, { useRef, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import * as db from '../services/db';
import { UploadIcon } from './icons/UploadIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Textarea } from '@/src/components/ui/textarea';

const MAX_BYTES = 7_000_000;
const ACCEPT = '.pdf,.docx,.txt,.md,.markdown';

const base64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
  r.onerror = () => reject(new Error('That file could not be read.'));
  r.readAsDataURL(file);
});

// Optional: build the course from the learner's own notes, a textbook chapter, a PDF, or a web/YouTube URL.
export const MaterialPicker: React.FC<{ value: db.MaterialInfo | null; onChange: (m: db.MaterialInfo | null) => void }> = ({ value, onChange }) => {
  const [mode, setMode] = useState<'file' | 'paste' | 'url'>('file');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const send = async (m: { name?: string; data?: string; text?: string; url?: string }) => {
    setBusy(true); setError('');
    try { onChange(await db.uploadMaterial(m)); setText(''); setUrl(''); } catch (e: any) { setError(e?.message || 'That could not be added.'); } finally { setBusy(false); }
  };
  const pick = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('That file is too large. The limit is 7 MB.'); return; }
    try { await send({ name: file.name, data: await base64(file) }); } catch (e: any) { setError(e?.message || 'That file could not be read.'); }
    if (input.current) input.current.value = '';
  };

  if (value) return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-gold bg-brand-gold/10 p-4">
      <div className="min-w-0">
        <p className="truncate font-medium">{value.name}</p>
        <p className="text-sm text-brand-text-muted">
          {value.pages ? `${value.pages.toLocaleString()} pages indexed with inline page citations · ` : ''}
          About {Math.max(1, Math.round(value.chars / 6 / 100) * 100).toLocaleString()} words. The course will be built from this.
        </p>
      </div>
      <Button variant="ghost" size="icon" className="text-muted-foreground flex-shrink-0" type="button" onClick={() => onChange(null)} aria-label="Remove the material"><XMarkIcon className="h-5 w-5" /></Button>
    </div>
  );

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
            <span className="font-medium">{busy ? 'Reading it…' : 'Choose a textbook, syllabus PDF, or file'}</span>
            <span className="text-sm text-brand-text-muted">PDF (with page citations), Word (.docx), text or Markdown, up to 7 MB</span>
            <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={e => pick(e.target.files?.[0])} />
          </label>
        : mode === 'paste'
        ? <div className="mt-3">
            <label htmlFor="material-text" className="sr-only">Paste your material</label>
            <Textarea id="material-text" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="Paste class notes, a chapter or an article" />
            <Button variant="outline" className="mt-2" type="button" disabled={busy || text.trim().length < 200} onClick={() => send({ name: 'Pasted notes', text })}>{busy ? 'Reading it…' : 'Use this text'}</Button>
            {text.trim() && text.trim().length < 200 && <span className="ml-3 text-sm text-brand-text-muted">Add a little more text first.</span>}
          </div>
        : <div className="mt-3">
            <label htmlFor="material-url" className="sr-only">Web page or YouTube URL</label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input className="flex-1" id="material-url" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/article or YouTube video link" />
              <Button variant="outline" className="flex-shrink-0" type="button" disabled={busy || !/^https?:\/\/.+/i.test(url.trim())} onClick={() => send({ url: url.trim() })}>{busy ? 'Fetching…' : 'Fetch content'}</Button>
            </div>
            <p className="mt-2 text-xs text-brand-text-muted">Imports readable text from web articles, docs, Markdown files, or YouTube videos with captions.</p>
          </div>}
      {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
    </div>
  );
};
