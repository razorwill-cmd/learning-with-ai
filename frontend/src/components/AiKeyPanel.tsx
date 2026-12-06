import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import { useConfirm } from './Confirm';
import * as db from '../services/db';

type PresetId = 'anthropic' | 'gemini' | 'openai' | 'ollama' | 'custom';

interface Preset {
  id: PresetId;
  name: string;
  tag: string;
  baseUrl: string;
  modelMain: string;
  modelFast: string;
  keyHint: string;
  keyPlaceholder: string;
  needsKey: boolean;
  quickModels?: { label: string; main: string; fast: string }[];
}

const PRESETS: Preset[] = [
  {
    id: 'anthropic',
    name: 'Claude',
    tag: 'Anthropic',
    baseUrl: '',
    modelMain: '',
    modelFast: '',
    keyHint: 'Get an API key at console.anthropic.com → API keys. Stored encrypted on your server.',
    keyPlaceholder: 'sk-ant-…',
    needsKey: true,
  },
  {
    id: 'gemini',
    name: 'Gemini',
    tag: 'Google AI',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modelMain: 'gemini-3.8-flash',
    modelFast: 'gemini-3.5-flash-lite',
    keyHint: 'Get a free Gemini API key at aistudio.google.com/apikey. Uses Google’s OpenAI-compatible endpoint.',
    keyPlaceholder: 'AIza…',
    needsKey: true,
    quickModels: [
      { label: '3.8 Flash (Best value)', main: 'gemini-3.8-flash', fast: 'gemini-3.5-flash-lite' },
      { label: '3.5 Flash-Lite (Fast / Free)', main: 'gemini-3.5-flash-lite', fast: 'gemini-3.5-flash-lite' },
      { label: 'Gemma 4 31B (Open / Free)', main: 'gemma-4-31b-it', fast: 'gemma-4-26b-a4b-it' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    tag: 'GPT',
    baseUrl: 'https://api.openai.com/v1',
    modelMain: 'gpt-4o',
    modelFast: 'gpt-4o-mini',
    keyHint: 'Get an API key at platform.openai.com/api-keys.',
    keyPlaceholder: 'sk-…',
    needsKey: true,
    quickModels: [
      { label: 'GPT-4o', main: 'gpt-4o', fast: 'gpt-4o-mini' },
      { label: 'GPT-4.1', main: 'gpt-4.1', fast: 'gpt-4.1-mini' },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    tag: 'Local · Free',
    baseUrl: 'http://host.docker.internal:11434/v1',
    modelMain: 'qwen2.5:7b',
    modelFast: 'qwen2.5:3b',
    keyHint: 'Runs 100% offline on your own machine — no API key needed. Make sure Ollama is running locally.',
    keyPlaceholder: 'Not required for local Ollama',
    needsKey: false,
    quickModels: [
      { label: '6–8 GB VRAM (qwen2.5:7b)', main: 'qwen2.5:7b', fast: 'qwen2.5:3b' },
      { label: '12–16 GB VRAM (qwen2.5:14b)', main: 'qwen2.5:14b', fast: 'qwen2.5:7b' },
      { label: '12–16 GB VRAM (gemma3:12b)', main: 'gemma3:12b', fast: 'qwen2.5:7b' },
    ],
  },
  {
    id: 'custom',
    name: 'Custom',
    tag: 'OpenRouter / vLLM',
    baseUrl: '',
    modelMain: '',
    modelFast: '',
    keyHint: 'Works with any OpenAI-compatible API: OpenRouter, DeepSeek, Groq, LM Studio, or vLLM.',
    keyPlaceholder: 'API key (leave blank to keep existing)',
    needsKey: false,
  },
];

const detectPreset = (s: db.AiStatus): PresetId => {
  if (s.provider !== 'openai-compatible') return 'anthropic';
  const u = (s.baseUrl || '').toLowerCase();
  if (u.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (u.includes('api.openai.com')) return 'openai';
  if (u.includes('11434') || u.includes('ollama')) return 'ollama';
  return 'custom';
};

export const AiKeyPanel: React.FC<{ onChange?: (status: db.AiStatus) => void }> = ({ onChange }) => {
  const confirm = useConfirm();
  const [status, setStatus] = useState<db.AiStatus | null>(null);
  const [selected, setSelected] = useState<PresetId>('anthropic');
  const [claudeKey, setClaudeKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [openAiKey, setOpenAiKey] = useState('');
  const [modelMain, setModelMain] = useState('');
  const [modelFast, setModelFast] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    db.getAiStatus().then(s => {
      setStatus(s);
      const id = detectPreset(s);
      setSelected(id);
      if (s.provider === 'openai-compatible') {
        if (s.baseUrl) setBaseUrl(s.baseUrl);
        if (s.modelMain) setModelMain(s.modelMain);
        if (s.modelFast) setModelFast(s.modelFast);
      }
    }).catch(() => setMessage({ ok: false, text: 'Could not load AI settings.' }));
  }, []);

  const preset = PRESETS.find(p => p.id === selected) || PRESETS[0];

  const selectPreset = async (p: Preset) => {
    setSelected(p.id);
    setMessage(null);
    if (p.id === 'anthropic') {
      if (status?.provider === 'openai-compatible' && status.configured) {
        setBusy(true);
        try {
          const s = await db.saveAiProvider({ provider: 'anthropic' });
          setStatus(s); onChange?.(s);
          setMessage({ ok: true, text: 'Switched back to Claude (Anthropic).' });
        } catch (err: any) {
          setMessage({ ok: false, text: err?.message || 'Could not switch to Claude.' });
        } finally { setBusy(false); }
      }
      return;
    }

    // If switching to a different preset than what's saved, pre-fill clean defaults so old Claude/other model names never leak in.
    const currentId = status ? detectPreset(status) : 'anthropic';
    if (p.id === currentId && status?.provider === 'openai-compatible') {
      setBaseUrl(status.baseUrl || p.baseUrl);
      setModelMain(status.modelMain || p.modelMain);
      setModelFast(status.modelFast || p.modelFast);
    } else {
      setBaseUrl(p.baseUrl);
      setModelMain(p.modelMain);
      setModelFast(p.modelFast);
    }
    setOpenAiKey('');
  };

  const saveClaudeKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try {
      const s = await db.saveAiKey(claudeKey);
      setStatus(s); onChange?.(s);
      setClaudeKey('');
      setMessage({ ok: true, text: 'Claude key verified and saved.' });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.message || 'Could not save Claude key.' });
    } finally { setBusy(false); }
  };

  const removeClaudeKey = async () => {
    if (!(await confirm({
      title: 'Remove the saved Claude key?',
      body: status?.envKey ? 'The app will fall back to the key in .env.' : 'AI features will pause until another key or provider is saved.',
      action: 'Remove key',
      danger: true,
    }))) return;
    setBusy(true); setMessage(null);
    try {
      const s = await db.removeAiKey();
      setStatus(s); onChange?.(s);
      setMessage({ ok: true, text: 'Saved key removed.' });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.message || 'Could not remove key.' });
    } finally { setBusy(false); }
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
      setMessage({ ok: true, text: `${preset.name} saved and active.` });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.message || 'Could not save provider settings.' });
    } finally { setBusy(false); }
  };

  const activePreset = status ? PRESETS.find(p => p.id === detectPreset(status)) : null;
  const activeSummary = !status ? 'Checking connection…'
    : status.provider === 'openai-compatible'
      ? `${activePreset?.name || 'Custom'} · ${status.modelMain || 'default model'}`
    : !status.configured ? 'Not configured yet'
    : `Claude (${status.source === 'admin' ? 'saved key' : '.env'} ending in ${status.last4})`;

  return (
    <Panel title="AI provider" intro="Pick a cloud model or run 100% locally with Ollama. Pick a preset below to auto-fill everything.">
      {/* Live Status Bar */}
      <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-surface-light/40 px-3.5 py-2.5 text-xs">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 flex-shrink-0 rounded-full ${status?.configured ? 'bg-brand-good' : 'bg-brand-bad'}`} aria-hidden="true" />
          <span className="font-medium text-brand-text-muted">Active:</span>
          <span className="truncate font-semibold text-brand-text">{activeSummary}</span>
        </span>
      </div>

      {/* 1-Click Provider Preset Grid */}
      <div className="mb-4 grid grid-cols-2 gap-1.5 sm:grid-cols-5" role="tablist" aria-label="AI provider presets">
        {PRESETS.map(p => {
          const isSelected = selected === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => void selectPreset(p)}
              className={`rounded-lg border px-2.5 py-2 text-left transition ${
                isSelected
                  ? 'border-brand-gold bg-brand-gold/15 text-brand-text shadow-sm'
                  : 'border-brand-border bg-brand-surface hover:border-brand-text/30'
              }`}
            >
              <span className={`block text-xs font-semibold ${isSelected ? 'text-brand-gold-text' : ''}`}>{p.name}</span>
              <span className="block truncate text-[11px] text-brand-text-muted">{p.tag}</span>
            </button>
          );
        })}
      </div>

      {selected === 'anthropic' ? (
        <form onSubmit={saveClaudeKey} className="space-y-3">
          <div>
            <label htmlFor="ai-key" className="mb-1 block text-xs font-medium text-brand-text-muted">Anthropic API key</label>
            <div className="flex flex-wrap gap-2">
              <input
                id="ai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={preset.keyPlaceholder}
                value={claudeKey}
                onChange={e => setClaudeKey(e.target.value)}
                className="field-sm min-w-0 flex-1 font-mono"
              />
              <button type="submit" disabled={busy || !claudeKey.trim()} className="btn-primary px-4 text-xs">
                {busy ? 'Checking…' : status?.source === 'admin' ? 'Replace key' : 'Save key'}
              </button>
              {status?.source === 'admin' && status?.provider !== 'openai-compatible' && (
                <button type="button" onClick={removeClaudeKey} disabled={busy} className="btn-danger px-3 text-xs">Remove</button>
              )}
            </div>
            <p className="mt-1.5 text-xs text-brand-text-muted">{preset.keyHint}</p>
          </div>
        </form>
      ) : (
        <form onSubmit={saveOpenAi} className="space-y-3">
          {preset.quickModels && (
            <div>
              <span className="mb-1.5 block text-xs font-medium text-brand-text-muted">Recommended {preset.name} setups</span>
              <div className="flex flex-wrap gap-1.5">
                {preset.quickModels.map(q => {
                  const active = modelMain === q.main && modelFast === q.fast;
                  return (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => { setModelMain(q.main); setModelFast(q.fast); }}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-brand-gold text-brand-ink shadow-sm'
                          : 'border border-brand-border text-brand-text-muted hover:text-brand-text'
                      }`}
                    >
                      {q.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="ai-base-url" className="mb-1 block text-xs font-medium text-brand-text-muted">Endpoint URL</label>
            <input
              id="ai-base-url"
              type="url"
              required
              placeholder="https://api.example.com/v1"
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              className="field-sm w-full font-mono"
            />
          </div>

          {selected !== 'ollama' && (
            <div>
              <label htmlFor="ai-openai-key" className="mb-1 block text-xs font-medium text-brand-text-muted">
                {preset.name} API key {status?.provider === 'openai-compatible' ? '(leave blank to keep saved key)' : ''}
              </label>
              <input
                id="ai-openai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={preset.keyPlaceholder}
                value={openAiKey}
                onChange={e => setOpenAiKey(e.target.value)}
                className="field-sm w-full font-mono"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ai-model-main" className="mb-1 block text-xs font-medium text-brand-text-muted">
                Main model <span className="font-normal opacity-75">(lessons, quizzes, tutor)</span>
              </label>
              <input
                id="ai-model-main"
                type="text"
                required
                placeholder={preset.modelMain || 'e.g. gpt-4o'}
                value={modelMain}
                onChange={e => setModelMain(e.target.value)}
                className="field-sm w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="ai-model-fast" className="mb-1 block text-xs font-medium text-brand-text-muted">
                Fast model <span className="font-normal opacity-75">(checks, podcasts, tips)</span>
              </label>
              <input
                id="ai-model-fast"
                type="text"
                placeholder={preset.modelFast || 'Optional'}
                value={modelFast}
                onChange={e => setModelFast(e.target.value)}
                className="field-sm w-full font-mono"
              />
            </div>
          </div>

          <p className="text-xs text-brand-text-muted">{preset.keyHint}</p>

          <div className="flex items-center justify-end pt-1">
            <button type="submit" disabled={busy || !baseUrl.trim() || !modelMain.trim()} className="btn-primary px-5 text-xs">
              {busy ? 'Saving…' : `Save ${preset.name}`}
            </button>
          </div>
        </form>
      )}

      {message && (
        <p role="status" className={`mt-3 text-xs font-medium ${message.ok ? 'text-brand-good' : 'text-brand-bad'}`}>
          {message.text}
        </p>
      )}
    </Panel>
  );
};
