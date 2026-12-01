import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import { useConfirm } from './Confirm';
import * as db from '../services/db';

// Admin: the Claude API key the whole app uses. The saved key is never sent back, only its last 4 characters.
export const AiKeyPanel: React.FC<{ onChange?: (status: db.AiStatus) => void }> = ({ onChange }) => {
  const confirm = useConfirm();
  const [status, setStatus] = useState<db.AiStatus | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { db.getAiStatus().then(setStatus).catch(() => setMessage({ ok: false, text: 'Could not load the AI settings.' })); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try {
      const s = await db.saveAiKey(key);
      setStatus(s); onChange?.(s);
      setKey('');
      setMessage({ ok: true, text: 'Key checked with Anthropic and saved.' });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.message || 'The key could not be saved.' });
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Remove the saved key?', body: status?.envKey ? 'The app goes back to the key in the server’s .env file.' : 'Lessons, quizzes and the tutor stop working until a new key is added.', action: 'Remove key', danger: true }))) return;
    setBusy(true); setMessage(null);
    try { const s = await db.removeAiKey(); setStatus(s); onChange?.(s); setMessage({ ok: true, text: 'Saved key removed.' }); }
    catch (err: any) { setMessage({ ok: false, text: err?.message || 'The key could not be removed.' }); }
    finally { setBusy(false); }
  };

  const state = !status ? 'Loading…'
    : !status.configured ? 'No key yet. Lessons, quizzes and the tutor need one.'
    : status.source === 'admin' ? `Using the key saved here, ending in ${status.last4}.`
    : `Using the key from the server's .env file, ending in ${status.last4}. A key saved here takes its place.`;

  return (
    <Panel title="Claude API key" intro="Every AI feature in the app uses this key, and its usage is billed to that Anthropic account.">
      <p className="flex items-center gap-2 text-sm">
        <span className={`h-2 w-2 flex-shrink-0 rounded-full ${status?.configured ? 'bg-brand-gold' : 'bg-brand-bad'}`} aria-hidden="true" />
        {state}
      </p>
      <form onSubmit={save} className="mt-4 flex flex-wrap gap-2">
        <label htmlFor="ai-key" className="sr-only">New API key</label>
        <input id="ai-key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={e => setKey(e.target.value)} className="field-sm min-w-0 flex-1 font-mono" />
        <button type="submit" disabled={busy || !key.trim()} className={status?.configured ? 'btn-quiet' : 'btn-primary'}>{busy ? 'Checking…' : status?.source === 'admin' ? 'Replace key' : 'Save key'}</button>
        {status?.source === 'admin' && <button type="button" onClick={remove} disabled={busy} className="btn-danger">Remove</button>}
      </form>
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? 'text-brand-text-muted' : 'text-brand-bad'}`}>{message.text}</p>}
      <p className="mt-3 text-xs text-brand-text-muted">Get a key at console.anthropic.com under API keys. It is stored encrypted on the server.</p>
    </Panel>
  );
};
