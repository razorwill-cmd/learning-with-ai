import React, { useState } from 'react';
import type { ImportState } from '../services/db';
import { SCAN_LANGUAGES } from '../services/db';
import { Dropdown } from './Dropdown';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { XMarkIcon } from './icons/XMarkIcon';

const count = (n: number) => n.toLocaleString();

// A file on its way: being sent, waiting, or being read.
export const MaterialReading: React.FC<{ name: string; sent?: number; material?: ImportState | null; onCancel: () => void }> = ({ name, sent, material, onCancel }) => {
  const total = material?.pagesTotal ?? 0, done = material?.pagesDone ?? 0;
  const what = sent !== undefined ? 'Sending your file' : material?.waiting ? 'Waiting for another file to finish' : total ? 'Reading scanned pages' : 'Reading your file';
  const value = sent !== undefined ? Math.round(sent * 100) : total && !material?.waiting ? Math.round((done / total) * 100) : null;
  const detail = sent !== undefined ? ` · ${value}%` : total && !material?.waiting ? ` · ${count(done)} of ${count(total)}` : '…';
  return (
    <div className="mt-3 rounded-xl border border-brand-border p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{name}</p>
          <p className="text-sm tabular-nums text-brand-text-muted" aria-hidden="true">{what}{detail}</p>
          {/* Spoken once per stage, not for every page. */}
          <p role="status" className="sr-only">{what}</p>
        </div>
        <Button variant="outline" size="sm" type="button" className="flex-shrink-0" onClick={onCancel}>Cancel this file</Button>
      </div>
      <Progress className={`mt-3 ${value === null ? 'animate-pulse' : ''}`} value={value} aria-label={what} />
      {total > 0 && <p className="mt-2 text-sm text-brand-text-muted">Pages that are pictures take a few seconds each. You can fill in the rest meanwhile, or come back later.</p>}
    </div>
  );
};

// A file that is ready, with anything the learner should know about it.
export const MaterialReady: React.FC<{ material: ImportState; onRemove: () => void; onReadAgain: (language: string) => void }> = ({ material: m, onRemove, onReadAgain }) => {
  const [language, setLanguage] = useState(m.language || 'eng');
  const failed = m.status === 'failed';
  return (
    <div className={`mt-3 rounded-xl border p-4 ${failed ? 'border-brand-border' : 'border-brand-gold bg-brand-gold/10'}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{m.name}</p>
          {failed
            ? <p role="alert" className="text-sm text-brand-bad">{m.message}</p>
            : <p role="status" className="text-sm text-brand-text-muted">
                {m.pages ? `${count(m.pages)} ${m.pages === 1 ? 'page' : 'pages'}, so lessons can point to them${m.scanned ? `; ${count(m.scanned)} of them read from scans` : ''} · ` : ''}
                About {(Math.max(1, Math.round(m.chars / 6 / 100)) * 100).toLocaleString()} words. The course will be built from this.
              </p>}
        </div>
        <Button variant="ghost" size="icon" className="flex-shrink-0 text-muted-foreground" type="button" onClick={onRemove} aria-label="Remove the material"><XMarkIcon className="h-5 w-5" /></Button>
      </div>
      {!failed && m.message && <p className="mt-2 text-sm">{m.message}</p>}
      {!failed && Boolean(m.unread) && <p className="mt-2 text-sm">{count(m.unread!)} {m.unread === 1 ? 'page' : 'pages'} could not be read and {m.unread === 1 ? 'was' : 'were'} left out.</p>}
      {m.canReadAgain && <div className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="scan-language" className="text-sm text-brand-text-muted">Language of the pages</label>
          <Dropdown id="scan-language" className="field mt-1" value={language} onChange={e => setLanguage(e.target.value)}>
            {SCAN_LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </Dropdown>
        </div>
        <Button variant="outline" type="button" onClick={() => onReadAgain(language)}>Read again</Button>
      </div>}
    </div>
  );
};
