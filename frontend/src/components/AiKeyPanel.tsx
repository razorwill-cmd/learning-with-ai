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
      { label: '4 Neon (Paid · Max depth)', main: 'gemini-4-neon', fast: 'gemini-3.8-flash' },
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
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!helpOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setHelpOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [helpOpen]);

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
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-gold/60 hover:text-brand-text"
        >
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-brand-gold/20 text-[10px] font-bold text-brand-gold-text">?</span>
          Setup guide
        </button>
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
                      aria-pressed={active}
                      key={q.label}
                      type="button"
                      onClick={() => { setModelMain(q.main); setModelFast(q.fast); }}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'border chip-on'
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

      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-setup-guide-title"
          onClick={() => setHelpOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="sheen flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <h3 id="ai-setup-guide-title" className="text-base font-semibold text-brand-text">
                  AI Provider Setup Guide
                </h3>
                <p className="mt-0.5 text-xs text-brand-text-muted">
                  Where to get API keys, free tiers, and endpoint URLs for each provider.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close setup guide"
                className="rounded-lg border border-brand-border px-2.5 py-1 text-xs font-medium text-brand-text-muted transition hover:text-brand-text"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 overflow-y-auto px-5 py-4 text-xs">
              {[
                {
                  id: 'gemini' as PresetId,
                  name: 'Gemini (Google AI Studio)',
                  badge: 'Free tier + Paid',
                  badgeCls: 'bg-brand-good/15 text-brand-good border-brand-good/30',
                  url: 'https://aistudio.google.com/apikey',
                  linkLabel: 'aistudio.google.com/apikey',
                  steps: 'Sign in with Google → click "Create API key" (no credit card needed for free tier). Use 3.8 Flash or Gemma 4 31B for free, or 4 Neon with a paid key.',
                },
                {
                  id: 'anthropic' as PresetId,
                  name: 'Claude (Anthropic)',
                  badge: 'Paid · Best depth',
                  badgeCls: 'bg-brand-gold/15 text-brand-gold-text border-brand-gold/30',
                  url: 'https://console.anthropic.com/settings/keys',
                  linkLabel: 'console.anthropic.com/settings/keys',
                  steps: 'Open Anthropic Console → API Keys → Create Key (starts with sk-ant-). Add API billing credits under Plans & Billing.',
                },
                {
                  id: 'openai' as PresetId,
                  name: 'OpenAI (GPT)',
                  badge: 'Paid',
                  badgeCls: 'bg-brand-surface-light text-brand-text-muted border-brand-border',
                  url: 'https://platform.openai.com/api-keys',
                  linkLabel: 'platform.openai.com/api-keys',
                  steps: 'Open OpenAI Platform → API keys → Create new secret key (starts with sk-). Requires API credits (separate from ChatGPT Plus).',
                },
                {
                  id: 'ollama' as PresetId,
                  name: 'Ollama (Local · Offline)',
                  badge: '100% Free · Private',
                  badgeCls: 'bg-brand-good/15 text-brand-good border-brand-good/30',
                  url: 'https://ollama.com/download',
                  linkLabel: 'ollama.com/download',
                  steps: 'Install Ollama on your machine, then run "ollama pull qwen2.5:7b" (or qwen2.5:14b). No API key needed — endpoint is pre-filled.',
                },
              ].map(item => {
                const isCurrent = selected === item.id;
                const targetPreset = PRESETS.find(p => p.id === item.id)!;
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3.5 transition ${
                      isCurrent ? 'border-brand-gold/70 bg-brand-gold/5' : 'border-brand-border bg-brand-surface-light/30'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-brand-text">{item.name}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${item.badgeCls}`}>
                          {item.badge}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => { void selectPreset(targetPreset); setHelpOpen(false); }}
                        className="rounded-lg border border-brand-border bg-brand-surface px-2.5 py-1 text-[11px] font-medium text-brand-text transition hover:border-brand-gold/60"
                      >
                        Use {targetPreset.name}
                      </button>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-brand-text-muted">{item.steps}</p>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] font-medium text-brand-gold-text underline-offset-2 hover:underline"
                    >
                      {item.linkLabel} ↗
                    </a>
                  </div>
                );
              })}

              {/* Custom OpenAI-compatible card */}
              <div
                className={`rounded-xl border p-3.5 ${
                  selected === 'custom' ? 'border-brand-gold/70 bg-brand-gold/5' : 'border-brand-border bg-brand-surface-light/30'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-brand-text">Custom (OpenAI-compatible)</span>
                    <span className="rounded-full border border-brand-border bg-brand-surface-light px-2 py-0.5 text-[10px] font-medium text-brand-text-muted">
                      Groq · OpenRouter · LM Studio
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => { void selectPreset(PRESETS.find(p => p.id === 'custom')!); setHelpOpen(false); }}
                    className="rounded-lg border border-brand-border bg-brand-surface px-2.5 py-1 text-[11px] font-medium text-brand-text transition hover:border-brand-gold/60"
                  >
                    Use Custom
                  </button>
                </div>
                <p className="mt-1.5 text-brand-text-muted">
                  Enter the provider&apos;s base URL (don&apos;t add <code className="font-mono text-brand-text">/chat/completions</code> — it&apos;s appended automatically):
                </p>
                <ul className="mt-2 space-y-1.5 text-[11px] text-brand-text-muted">
                  <li>
                    <strong className="text-brand-text">Groq</strong> (Free tier, no card):{' '}
                    <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" className="text-brand-gold-text hover:underline">
                      console.groq.com/keys ↗
                    </a>{' '}
                    · URL: <code className="font-mono text-brand-text">https://api.groq.com/openai/v1</code> · Model: <code className="font-mono text-brand-text">openai/gpt-oss-120b</code>
                  </li>
                  <li>
                    <strong className="text-brand-text">OpenRouter</strong> (Multi-provider):{' '}
                    <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" className="text-brand-gold-text hover:underline">
                      openrouter.ai/keys ↗
                    </a>{' '}
                    · URL: <code className="font-mono text-brand-text">https://openrouter.ai/api/v1</code>
                  </li>
                  <li>
                    <strong className="text-brand-text">LM Studio</strong> (Local · Free):{' '}
                    <a href="https://lmstudio.ai" target="_blank" rel="noopener noreferrer" className="text-brand-gold-text hover:underline">
                      lmstudio.ai ↗
                    </a>{' '}
                    · URL: <code className="font-mono text-brand-text">http://host.docker.internal:1234/v1</code>
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-brand-border bg-brand-surface-light/30 px-5 py-3 text-[11px] text-brand-text-muted">
              <span>All API keys are encrypted at rest on your own server.</span>
              <button type="button" onClick={() => setHelpOpen(false)} className="btn-quiet px-3 py-1 text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
};
