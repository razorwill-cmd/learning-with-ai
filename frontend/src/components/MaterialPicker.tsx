import React, { useRef, useState } from 'react';
import * as db from '../services/db';
import { UploadIcon } from './icons/UploadIcon';
import { XMarkIcon } from './icons/XMarkIcon';

const MAX_BYTES = 7_000_000;
const ACCEPT = '.pdf,.docx,.txt,.md,.markdown';

const base64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
  r.onerror = () => reject(new Error('That file could not be read.'));
  r.readAsDataURL(file);
});

// Optional: build the course from the learner's own notes, a textbook chapter or a PDF.
export const MaterialPicker: React.FC<{ value: db.MaterialInfo | null; onChange: (m: db.MaterialInfo | null) => void }> = ({ value, onChange }) => {
  const [mode, setMode] = useState<'file' | 'paste'>('file');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const send = async (m: { name: string; data?: string; text?: string }) => {
    setBusy(true); setError('');
    try { onChange(await db.uploadMaterial(m)); setText(''); } catch (e: any) { setError(e?.message || 'That could not be added.'); } finally { setBusy(false); }
  };
  const pick = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_BYTES) { setError('That file is too large. The limit is 7 MB.'); return; }
    try { await send({ name: file.name, data: await base64(file) }); } catch (e: any) { setError(e?.message || 'That file could not be read.'); }
    if (input.current) input.current.value = '';
  };

  if (value) return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-gold bg-brand-gold/10 p-4">
      <div className="min-w-0"><p className="truncate font-medium">{value.name}</p><p className="text-sm text-brand-text-muted">About {Math.max(1, Math.round(value.chars / 6 / 100) * 100).toLocaleString()} words. The course will be built from this.</p></div>
      <button type="button" onClick={() => onChange(null)} className="icon-btn flex-shrink-0" aria-label="Remove the material"><XMarkIcon className="h-5 w-5" /></button>
    </div>
  );

  return (
    <div>
      <div className="mt-3 flex gap-2" role="tablist" aria-label="How to add material">
        {(['file', 'paste'] as const).map(m => <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`chip py-1.5 ${mode === m ? 'bg-brand-gold/15 text-brand-text' : ''}`}>{m === 'file' ? 'Upload a file' : 'Paste text'}</button>)}
      </div>
      {mode === 'file'
        ? <label onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            className={`mt-3 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-brand-border p-6 text-center hover:bg-brand-text/[.03] focus-within:ring-2 focus-within:ring-brand-gold-text ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            <UploadIcon className="h-6 w-6 text-brand-text-muted" />
            <span className="font-medium">{busy ? 'Reading it…' : 'Choose a file or drop it here'}</span>
            <span className="text-sm text-brand-text-muted">PDF, Word (.docx), text or Markdown, up to 7 MB</span>
            <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={e => pick(e.target.files?.[0])} />
          </label>
        : <div className="mt-3">
            <label htmlFor="material-text" className="sr-only">Paste your material</label>
            <textarea id="material-text" className="field" rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="Paste class notes, a chapter or an article" />
            <button type="button" disabled={busy || text.trim().length < 200} onClick={() => send({ name: 'Pasted notes', text })} className="btn-quiet mt-2">{busy ? 'Reading it…' : 'Use this text'}</button>
            {text.trim() && text.trim().length < 200 && <span className="ml-3 text-sm text-brand-text-muted">Add a little more text first.</span>}
          </div>}
      {error && <p role="alert" className="mt-2 text-sm text-brand-bad">{error}</p>}
    </div>
  );
};
