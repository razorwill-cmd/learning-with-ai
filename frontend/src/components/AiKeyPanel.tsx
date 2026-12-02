import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import { useConfirm } from './Confirm';
import * as db from '../services/db';

// Admin: configure Claude (Anthropic) or an OpenAI-compatible provider (OpenAI, Gemini, or local Ollama).
export const AiKeyPanel: React.FC<{ onChange?: (status: db.AiStatus) => void }> = ({ onChange }) => {
  const confirm = useConfirm();
  const [status, setStatus] = useState<db.AiStatus | null>(null);
  const [provider, setProvider] = useState<'anthropic' | 'openai-compatible'>('anthropic');
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [openAiKey, setOpenAiKey] = useState('');
  const [modelMain, setModelMain] = useState('');
  const [modelFast, setModelFast] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    db.getAiStatus().then(s => {
      setStatus(s);
      setProvider(s.provider === 'openai-compatible' ? 'openai-compatible' : 'anthropic');
      if (s.baseUrl) setBaseUrl(s.baseUrl);
      if (s.modelMain) setModelMain(s.modelMain);
      if (s.modelFast) setModelFast(s.modelFast);
    }).catch(() => setMessage({ ok: false, text: 'Could not load the AI settings.' }));
  }, []);

  const saveClaudeKey = async (e: React.FormEvent) => {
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

  const removeClaudeKey = async () => {
    if (!(await confirm({ title: 'Remove the saved key?', body: status?.envKey ? 'The app goes back to the key in the server’s .env file.' : 'Lessons, quizzes and the tutor stop working until a new key is added.', action: 'Remove key', danger: true }))) return;
    setBusy(true); setMessage(null);
    try { const s = await db.removeAiKey(); setStatus(s); onChange?.(s); setMessage({ ok: true, text: 'Saved key removed.' }); }
    catch (err: any) { setMessage({ ok: false, text: err?.message || 'The key could not be removed.' }); }
    finally { setBusy(false); }
  };

  const switchToAnthropic = async () => {
    setProvider('anthropic');
    if (status?.provider === 'openai-compatible') {
      setBusy(true); setMessage(null);
      try {
        const s = await db.saveAiProvider({ provider: 'anthropic' });
        setStatus(s); onChange?.(s);
        setMessage({ ok: true, text: 'Switched to Claude (Anthropic).' });
      } catch (err: any) {
        setMessage({ ok: false, text: err?.message || 'Could not switch provider.' });
      } finally { setBusy(false); }
    }
  };

  const saveOpenAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try {
      const s = await db.saveAiProvider({
        provider: 'openai-compatible',
        baseUrl: baseUrl.trim(),
        apiKey: openAiKey.trim() || undefined,
        modelMain: modelMain.trim() || undefined,
        modelFast: modelFast.trim() || undefined,
      });
      setStatus(s); onChange?.(s);
      setOpenAiKey('');
      setMessage({ ok: true, text: 'OpenAI-compatible provider saved.' });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.message || 'Could not save provider settings.' });
    } finally { setBusy(false); }
  };

  const state = !status ? 'Loading…'
    : status.provider === 'openai-compatible'
      ? `Using OpenAI-compatible endpoint (${status.baseUrl}) with ${status.modelMain}.`
    : !status.configured ? 'No key yet. Lessons, quizzes and the tutor need one.'
    : status.source === 'admin' ? `Using the Claude key saved here, ending in ${status.last4}.`
    : `Using the Claude key from .env, ending in ${status.last4}. A key saved here takes its place.`;

  return (
    <Panel title="AI provider" intro="Choose Claude (Anthropic) or any OpenAI-compatible endpoint (OpenAI, Gemini, or local Ollama).">
      <div className="mb-3 inline-flex gap-0.5 rounded-lg bg-brand-surface-light p-0.5">
        <button type="button" onClick={switchToAnthropic} className={`rounded-md px-3 py-1 text-xs transition ${provider === 'anthropic' ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm' : 'border border-transparent text-brand-text-muted hover:text-brand-text'}`}>Claude (Anthropic)</button>
        <button type="button" onClick={() => setProvider('openai-compatible')} className={`rounded-md px-3 py-1 text-xs transition ${provider === 'openai-compatible' ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm' : 'border border-transparent text-brand-text-muted hover:text-brand-text'}`}>OpenAI-compatible / Ollama</button>
      </div>
      <p className="flex items-center gap-2 text-sm">
        <span className={`h-2 w-2 flex-shrink-0 rounded-full ${status?.configured ? 'bg-brand-gold' : 'bg-brand-bad'}`} aria-hidden="true" />
        <span className="min-w-0 break-all">{state}</span>
      </p>

      {provider === 'anthropic' ? (
        <>
          <form onSubmit={saveClaudeKey} className="mt-4 flex flex-wrap gap-2">
            <label htmlFor="ai-key" className="sr-only">New API key</label>
            <input id="ai-key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={e => setKey(e.target.value)} className="field-sm min-w-0 flex-1 font-mono" />
            <button type="submit" disabled={busy || !key.trim()} className={status?.configured ? 'btn-quiet' : 'btn-primary'}>{busy ? 'Checking…' : status?.source === 'admin' ? 'Replace key' : 'Save key'}</button>
            {status?.source === 'admin' && status?.provider !== 'openai-compatible' && <button type="button" onClick={removeClaudeKey} disabled={busy} className="btn-danger">Remove</button>}
          </form>
          <p className="mt-3 text-xs text-brand-text-muted">Get a key at console.anthropic.com under API keys. Stored encrypted on the server.</p>
        </>
      ) : (
        <form onSubmit={saveOpenAi} className="mt-4 space-y-2.5">
          <input type="url" required placeholder="Base URL (e.g. http://host.docker.internal:11434/v1)" value={baseUrl} onChange={e => setBaseUrl(e.target.value)} className="field-sm w-full font-mono" />
          <input type="password" autoComplete="off" spellCheck={false} placeholder="API key (leave empty for local Ollama or to keep current)" value={openAiKey} onChange={e => setOpenAiKey(e.target.value)} className="field-sm w-full font-mono" />
          <div className="grid grid-cols-2 gap-2">
            <input type="text" placeholder="Main model (e.g. gpt-4o / llama3.1)" value={modelMain} onChange={e => setModelMain(e.target.value)} className="field-sm font-mono" />
            <input type="text" placeholder="Fast model (optional)" value={modelFast} onChange={e => setModelFast(e.target.value)} className="field-sm font-mono" />
          </div>
          <button type="submit" disabled={busy || !baseUrl.trim()} className="btn-primary">{busy ? 'Saving…' : 'Save provider'}</button>
        </form>
      )}
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? 'text-brand-text-muted' : 'text-brand-bad'}`}>{message.text}</p>}
    </Panel>
  );
};
