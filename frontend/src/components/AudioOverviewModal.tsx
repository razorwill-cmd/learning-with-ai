import React, { useEffect, useRef, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { Modal } from './Modal';
import * as db from '../services/db';
import { primeAudio, sharedAudio } from '../lib/speech';
import { LoadingSpinner } from './LoadingSpinner';
import { XIcon } from './icons/XIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { PodcastStudioStage } from './PodcastStudioStage';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { Slider } from '@/src/components/ui/slider';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface AudioOverviewModalProps {
  planId: string;
  moduleId?: string;
  moduleTitle: string;
  initialStyle?: db.PodcastStyle;
  onClose: () => void;
}

const VOICE_PREF_KEY = 'lwa:podcast-voices';
const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
const STYLES: { id: db.PodcastStyle; label: string }[] = [
  { id: 'deep_dive', label: 'Deep Dive' },
  { id: 'debate', label: 'Debate' },
  { id: 'cram', label: 'Rapid Cram' },
  { id: 'eli5', label: 'ELI5 Story' },
];

const loadVoicePref = (): { A?: string; B?: string } => {
  try {
    return JSON.parse(localStorage.getItem(VOICE_PREF_KEY) || '{}');
  } catch {
    return {};
  }
};

// Subtle warm major-7th chime stinger synthesized locally with WebAudio (zero audio files needed).
const playStinger = (kind: 'intro' | 'outro'): Promise<void> =>
  new Promise(resolve => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return resolve();
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const notes = kind === 'intro' ? [261.63, 329.63, 392.0, 493.88] : [392.0, 329.63, 261.63];
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, now);
      master.gain.exponentialRampToValueAtTime(0.09, now + 0.08);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      master.connect(ctx.destination);

      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.12);
        g.gain.setValueAtTime(0.001, now + i * 0.12);
        g.gain.exponentialRampToValueAtTime(0.6, now + i * 0.12 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.85);
        osc.connect(g);
        g.connect(master);
        osc.start(now + i * 0.12);
        osc.stop(now + 1.2);
      });

      setTimeout(() => {
        ctx.close().catch(() => undefined);
        resolve();
      }, 950);
    } catch {
      resolve();
    }
  });

const Equalizer: React.FC = () => (
  <span className="ml-1.5 inline-flex items-end gap-0.5 align-middle" aria-hidden="true">
    <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-current" />
    <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-current [animation-delay:120ms]" />
    <span className="h-2 w-0.5 animate-pulse rounded-full bg-current [animation-delay:240ms]" />
    <span className="h-3 w-0.5 animate-pulse rounded-full bg-current [animation-delay:360ms]" />
  </span>
);

export const AudioOverviewModal: React.FC<AudioOverviewModalProps> = ({
  planId,
  moduleId,
  moduleTitle,
  initialStyle = 'deep_dive',
  onClose,
}) => {
  const [style, setStyle] = useState<db.PodcastStyle>(initialStyle);
  const [data, setData] = useState<db.AudioOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [musicOn, setMusicOn] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [voiceA, setVoiceA] = useState('');
  const [voiceB, setVoiceB] = useState('');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [viewMode, setViewMode] = useState<'studio' | 'transcript'>('studio');

  const runIdRef = useRef(0);
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const urlRef = useRef<string | null>(null);
  const speedRef = useRef(1);
  const prefetchRef = useRef<Map<string, Promise<Blob | null>>>(new Map());
  const turnRefs = useRef<Map<number, HTMLButtonElement | HTMLDivElement>>(new Map());
  const dataRef = useRef<db.AudioOverview | null>(null);
  dataRef.current = data;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const stopPlayback = () => {
    runIdRef.current++;
    setPlaying(false);
    try {
      const a = sharedAudio();
      a.pause();
      a.onended = null;
      a.onerror = null;
    } catch { /* ignore */ }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  };

  const loadEpisode = (nextStyle: db.PodcastStyle, regenerate = false) => {
    const seq = ++loadSeqRef.current;
    stopPlayback();
    prefetchRef.current.clear();
    setActiveIdx(-1);
    setLoading(true);
    setError('');
    db.getModuleAudioOverview(planId, moduleId, { style: nextStyle, regenerate })
      .then(res => {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setData(res);
        const avail = res.availableVoices || [];
        const saved = loadVoicePref();
        const pickA = (saved.A && avail.some(v => v.id === saved.A) ? saved.A : res.voices.A) || '';
        const pickB = (saved.B && avail.some(v => v.id === saved.B) ? saved.B : res.voices.B) || '';
        setVoiceA(pickA);
        setVoiceB(pickB);
      })
      .catch((e: any) => {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setError(e?.message || 'Could not generate audio overview.');
      })
      .finally(() => {
        if (!mountedRef.current || seq !== loadSeqRef.current) return;
        setLoading(false);
      });
  };

  useEffect(() => {
    loadEpisode(style, false);
    return () => stopPlayback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, moduleId, style]);

  // Auto-scroll active turn smoothly into view.
  useEffect(() => {
    if (activeIdx < 0) return;
    const el = turnRefs.current.get(activeIdx);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeIdx]);

  // Apply playback speed live without interrupting the current sentence.
  useEffect(() => {
    speedRef.current = speed;
    try {
      sharedAudio().playbackRate = speed;
    } catch { /* ignore */ }
  }, [speed]);

  // Studio keyboard shortcuts (Space play/pause, ←/→ skip turn, T transcript, Esc close).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        stopPlayback();
        onClose();
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      // The episode slider moves with ←/→ itself; don't skip twice.
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && target?.getAttribute('role') === 'slider') return;
      const total = dataRef.current?.turns.length || 0;
      if (!total) return;
      if (e.key === ' ') {
        if (tag === 'BUTTON' || tag === 'A' || target?.getAttribute('role') === 'button' || target?.getAttribute('role') === 'tab') return;
        e.preventDefault();
        if (playing) stopPlayback();
        else playFrom(activeIdx >= 0 && activeIdx < total ? activeIdx : 0);
      } else if (e.key === 'ArrowLeft' && activeIdx > 0) {
        e.preventDefault();
        playFrom(Math.max(0, activeIdx - 1));
      } else if (e.key === 'ArrowRight' && activeIdx >= 0 && activeIdx < total - 1) {
        e.preventDefault();
        playFrom(Math.min(total - 1, activeIdx + 1));
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setViewMode(m => (m === 'studio' ? 'transcript' : 'studio'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, activeIdx]);

  const updateVoice = (host: 'A' | 'B', id: string) => {
    const nextA = host === 'A' ? id : voiceA;
    const nextB = host === 'B' ? id : voiceB;
    if (host === 'A') setVoiceA(id);
    else setVoiceB(id);
    prefetchRef.current.clear();
    try {
      localStorage.setItem(VOICE_PREF_KEY, JSON.stringify({ A: nextA, B: nextB }));
    } catch { /* ignore */ }
  };

  const voices = data?.availableVoices || [];
  const nameA = voices.find(v => v.id === voiceA)?.name || 'Puck';
  const nameB = voices.find(v => v.id === voiceB)?.name || 'Bella';

  const fetchTurnAudio = (text: string, voice: string): Promise<Blob | null> => {
    const key = `${voice}:${text}`;
    const existing = prefetchRef.current.get(key);
    if (existing) return existing;
    const p = fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ text: text.slice(0, 480), voice }),
    })
      .then(async res => (res.ok && (res.headers.get('content-type') || '').includes('audio') ? res.blob() : null))
      .catch(() => null);
    prefetchRef.current.set(key, p);
    return p;
  };

  const playFrom = async (startAt: number, overrideTurns?: db.PodcastTurn[]) => {
    const turns = overrideTurns || dataRef.current?.turns;
    const currentData = dataRef.current;
    if (!turns?.length || !currentData) return;

    primeAudio();
    stopPlayback();
    const myRun = runIdRef.current;
    setPlaying(true);

    if (startAt === 0 && musicOn) {
      await playStinger('intro');
      if (runIdRef.current !== myRun) return;
    }

    for (let i = startAt; i < turns.length; i++) {
      if (runIdRef.current !== myRun) return;
      const turn = turns[i];
      if (turn.speaker === 'USER') continue;
      setActiveIdx(i);

      const voice = turn.speaker === 'B' ? (voiceB || currentData.voices.B) : (voiceA || currentData.voices.A);

      // Pre-fetch the next spoken turn in parallel for zero-gap transitions.
      const nextSpoken = turns.slice(i + 1).find(t => t.speaker !== 'USER');
      if (nextSpoken) {
        const nextVoice = nextSpoken.speaker === 'B' ? (voiceB || currentData.voices.B) : (voiceA || currentData.voices.A);
        if (nextVoice) void fetchTurnAudio(nextSpoken.text, nextVoice);
      }

      if (voice) {
        const blob = await fetchTurnAudio(turn.text, voice);
        if (runIdRef.current !== myRun) return;
        if (blob) {
          await new Promise<void>(resolve => {
            const u = URL.createObjectURL(blob);
            if (urlRef.current) URL.revokeObjectURL(urlRef.current);
            urlRef.current = u;
            const a = sharedAudio();
            const done = () => {
              a.onended = null;
              a.onerror = null;
              if (urlRef.current === u) { URL.revokeObjectURL(u); urlRef.current = null; }
              resolve();
            };
            a.onended = done;
            a.onerror = done;
            a.src = u;
            a.playbackRate = speedRef.current;
            a.play().catch(done);
          });
          continue;
        }
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        await new Promise<void>(resolve => {
          const u = new SpeechSynthesisUtterance(turn.text);
          u.pitch = turn.speaker === 'B' ? 0.92 : 1.08;
          u.rate = speedRef.current;
          u.onend = () => resolve();
          u.onerror = () => resolve();
          window.speechSynthesis.speak(u);
        });
      }
    }

    if (runIdRef.current === myRun) {
      if (musicOn) await playStinger('outro');
      setPlaying(false);
    }
  };

  // Lock-screen & media-key controls (MediaSession API).
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !data) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: data.title || moduleTitle,
        artist: `${nameA} & ${nameB}`,
        album: 'Learning with AI Podcast',
        artwork: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
      });
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => playFrom(activeIdx >= 0 ? activeIdx : 0));
      navigator.mediaSession.setActionHandler('pause', () => stopPlayback());
      navigator.mediaSession.setActionHandler('previoustrack', () => playFrom(Math.max(0, activeIdx - 1)));
      navigator.mediaSession.setActionHandler('nexttrack', () => playFrom(Math.min((data.turns.length || 1) - 1, activeIdx + 1)));
    } catch { /* unsupported browser */ }
    return () => {
      try {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
        navigator.mediaSession.setActionHandler('nexttrack', null);
      } catch { /* ignore */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, playing, activeIdx, nameA, nameB, moduleTitle]);

  const handleCallIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !data || asking) return;
    stopPlayback();
    setAsking(true);
    try {
      const insertAt = activeIdx >= 0 && activeIdx < data.turns.length ? activeIdx + 1 : data.turns.length;
      const contextTurns = data.turns.slice(Math.max(0, insertAt - 6), insertAt);
      const reply = await db.askPodcastHosts(planId, {
        title: data.title,
        turns: contextTurns,
        question: q,
      });
      if (!mountedRef.current) return;
      const injected: db.PodcastTurn[] = [
        { speaker: 'USER', text: q },
        ...reply.turns,
      ];
      const nextTurns = [
        ...data.turns.slice(0, insertAt),
        ...injected,
        ...data.turns.slice(insertAt),
      ];
      const nextData = { ...data, turns: nextTurns };
      dataRef.current = nextData;
      setData(nextData);
      setQuestion('');
      // Immediately speak the hosts' answer to your question!
      void playFrom(insertAt + 1, nextTurns);
    } catch (err: any) {
      if (mountedRef.current) notify(err?.message || 'Could not interrupt the hosts right now.');
    } finally {
      if (mountedRef.current) setAsking(false);
    }
  };

  const downloadTranscript = () => {
    if (!data) return;
    const lines = [
      data.title,
      '='.repeat(data.title.length),
      '',
      ...data.turns.map(t => `${t.speaker === 'USER' ? 'You (Call-in)' : t.speaker === 'A' ? nameA : nameB}: ${t.text}`),
    ];
    const blob = new Blob([lines.join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = `${moduleTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-podcast.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(u);
  };

  const downloadAudio = async () => {
    if (!data || exporting) return;
    setExporting(true);
    try {
      const spokenTurns = data.turns.filter(t => t.speaker !== 'USER');
      const { blob, ext } = await db.downloadModulePodcast(planId, moduleId, {
        voiceA: voiceA || data.voices.A,
        voiceB: voiceB || data.voices.B,
        style,
        includeMusic: musicOn,
        turns: spokenTurns,
        title: data.title,
      });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = `${moduleTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-podcast.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(u);
    } catch (e: any) {
      notify(e?.message || 'Could not export podcast audio.');
    } finally {
      setExporting(false);
    }
  };

  const totalTurns = data?.turns.length || 0;

  return (
    <Modal label="Podcast studio" onClose={onClose} className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden" outside={false} escape={false}>
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-brand-border px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">
              {moduleId ? 'Module Podcast Studio' : 'Full-Course Master Podcast'}
            </p>
            <h2 className="truncate text-lg font-semibold">{data?.title || moduleTitle}</h2>
          </div>
          <Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={() => { stopPlayback(); onClose(); }} aria-label="Close">
            <XIcon className="h-5 w-5" />
          </Button>
        </div>

        {/* Episode Style & Voice Studio Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border bg-brand-surface-light/40 px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1"><Tabs value={style} activationMode="manual"><TabsList aria-label="Episode style" className="h-auto flex-wrap justify-start">
            {STYLES.map(s => (
              <TabsTrigger value={s.id}
                key={s.id}
                disabled={loading}
                onClick={() => setStyle(s.id)}
              >
                {s.label}
              </TabsTrigger>
            ))}
          </TabsList></Tabs>
            <Tooltip><TooltipTrigger asChild><button
              type="button"
              disabled={loading}
              onClick={() => loadEpisode(style, true)}
             
              className="ml-1 rounded-full border border-brand-border px-2 py-1 text-[11px] text-brand-text-muted hover:text-brand-text"
            >
              Regenerate
            </button></TooltipTrigger><TooltipContent>Write a fresh script for this style</TooltipContent></Tooltip>
          </div>

          {voices.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1">
                <span className="font-medium text-brand-accent">A:</span>
                <Dropdown
                  value={voiceA}
                  onChange={e => updateVoice('A', e.target.value)}
                  className="rounded-md border border-brand-border bg-brand-surface px-1.5 py-0.5 text-xs text-brand-text"
                >
                  {voices.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </Dropdown>
              </label>
              <label className="flex items-center gap-1">
                <span className="font-medium text-brand-gold-text">B:</span>
                <Dropdown
                  value={voiceB}
                  onChange={e => updateVoice('B', e.target.value)}
                  className="rounded-md border border-brand-border bg-brand-surface px-1.5 py-0.5 text-xs text-brand-text"
                >
                  {voices.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                </Dropdown>
              </label>
            </div>
          )}
        </div>

        {/* Script Stream */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && (
            <div className="py-12 text-center">
              <LoadingSpinner />
              <p className="mt-3 text-sm text-brand-text-muted">
                Producing your {STYLES.find(s => s.id === style)?.label.toLowerCase()} episode with {nameA} &amp; {nameB}…
              </p>
            </div>
          )}
          {error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
          {data && !loading && viewMode === 'studio' && (
            <PodcastStudioStage
              nameA={nameA}
              nameB={nameB}
              playing={playing}
              asking={asking}
              activeTurn={activeIdx >= 0 ? data.turns[activeIdx] ?? null : null}
              turnIndex={activeIdx}
              totalTurns={totalTurns}
              onPlay={() => playFrom(activeIdx >= 0 && activeIdx < totalTurns ? activeIdx : 0)}
              onShowTranscript={() => setViewMode('transcript')}
            />
          )}
          {data && !loading && viewMode === 'transcript' && (
            <div className="space-y-3">
              {data.turns.map((turn, i) => {
                if (turn.speaker === 'USER') {
                  return (
                    <div
                      key={i}
                      ref={el => { if (el) turnRefs.current.set(i, el); }}
                      className="ml-6 rounded-xl border border-brand-accent/40 bg-brand-accent/10 px-4 py-3 text-sm"
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-accent">You called in</p>
                      <p className="mt-0.5 text-brand-text">{turn.text}</p>
                    </div>
                  );
                }
                const isActive = i === activeIdx;
                const isA = turn.speaker === 'A';
                return (
                  <button
                    key={i}
                    ref={el => { if (el) turnRefs.current.set(i, el); }}
                    type="button"
                    onClick={() => playFrom(i)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      isActive
                        ? 'border-brand-accent bg-brand-accent/15 shadow-sm'
                        : 'border-brand-border bg-brand-text/[.03] hover:border-brand-text/30'
                    }`}
                  >
                    <p className={`text-xs font-semibold uppercase tracking-wide ${isA ? 'text-brand-accent' : 'text-brand-gold-text'}`}>
                      {isA ? `${nameA} (Host)` : `${nameB} (Teacher)`}
                      {isActive && playing && <Equalizer />}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-brand-text">{turn.text}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Interactive "Join the Podcast" Call-In Bar */}
        {data && !loading && (
          <form onSubmit={handleCallIn} className="flex items-center gap-2 border-t border-brand-border bg-brand-surface-light/30 px-5 py-2.5">
            <VoiceInputButton
              label="Call in with your voice"
              disabled={asking}
              onTranscript={spoken => setQuestion(prev => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))}
            />
            <Input className="flex-1 py-1.5 text-sm"
              type="text"
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder={`Interrupt & ask ${nameA} and ${nameB} anything…`}
              disabled={asking}
            />
            <Button className="px-3.5 py-1.5 text-xs" type="submit" disabled={asking || !question.trim()}>
              {asking ? 'Joining…' : 'Ask hosts'}
            </Button>
          </form>
        )}

        {/* Studio Transport & Export Footer */}
        {data && !loading && (
          <div className="border-t border-brand-border px-5 py-3">
            {/* Clickable progress scrubber */}
            <div className="mb-2.5 flex items-center gap-2.5 text-[11px] text-brand-text-muted">
              <Slider
                min={0}
                max={Math.max(1, totalTurns)}
                step={1}
                value={[activeIdx >= 0 ? activeIdx + 1 : 0]}
                disabled={!totalTurns}
                onValueCommit={([v]) => { if (totalTurns) playFrom(Math.min(totalTurns - 1, Math.max(0, v - 1))); }}
                aria-label="Episode progress"
                className="flex-1 cursor-pointer"
              />
              <span className="tabular-nums">
                {activeIdx >= 0 ? activeIdx + 1 : 0} / {totalTurns} · ~{Math.max(1, Math.round((totalTurns * 13) / 60))} min
              </span>
              <span className="hidden text-[10px] text-brand-text-muted/70 sm:inline">
                Space play · ←/→ skip · T transcript
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Button variant="outline" className="px-2.5 py-1.5 text-xs disabled:opacity-40"
                  type="button"
                  onClick={() => playFrom(Math.max(0, activeIdx - 1))}
                  disabled={activeIdx <= 0}
                  aria-label="Previous turn"
                >
                  Prev
                </Button>
                {playing ? (
                  <Button variant="outline" className="px-4 py-1.5 text-xs font-semibold" type="button" onClick={stopPlayback}>Pause</Button>
                ) : (
                  <Button className="px-4 py-1.5 text-xs"
                    type="button"
                    onClick={() => playFrom(activeIdx >= 0 && activeIdx < totalTurns ? activeIdx : 0)}
                  >
                    {activeIdx > 0 && activeIdx < totalTurns ? 'Resume' : 'Play'}
                  </Button>
                )}
                <Button variant="outline" className="px-2.5 py-1.5 text-xs disabled:opacity-40"
                  type="button"
                  onClick={() => playFrom(Math.min(totalTurns - 1, activeIdx + 1))}
                  disabled={activeIdx < 0 || activeIdx >= totalTurns - 1}
                  aria-label="Next turn"
                >
                  Next
                </Button>

                <Tooltip><TooltipTrigger asChild><button
                  type="button"
                  onClick={() => setSpeed(s => SPEEDS[(SPEEDS.indexOf(s as any) + 1) % SPEEDS.length])}
                  className="ml-1 rounded-md border border-brand-border px-2 py-1 text-xs font-medium tabular-nums text-brand-text-muted hover:text-brand-text"
                 
                >
                  {speed}×
                </button></TooltipTrigger><TooltipContent>Playback speed</TooltipContent></Tooltip>
                <Tooltip><TooltipTrigger asChild><Toggle pressed={musicOn} size="auto"
                 
                  onClick={() => setMusicOn(m => !m)}
                 
                  className="rounded-md border px-2 py-1 text-xs border-brand-border text-brand-text-muted data-[state=on]:border-brand-accent/50 data-[state=on]:bg-brand-accent/10 data-[state=on]:text-brand-accent"
                 
                >
                  Music
                </Toggle></TooltipTrigger><TooltipContent>Intro and outro chime stinger</TooltipContent></Tooltip>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {voices.length > 0 && (
                  <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" disabled={exporting} onClick={downloadAudio}>
                    {exporting ? 'Rendering…' : 'Download audio'}
                  </Button>
                )}
                <Button variant="outline" className="px-3 py-1.5 text-xs"
                  type="button"
                  onClick={() => setViewMode(m => (m === 'studio' ? 'transcript' : 'studio'))}
                >
                  {viewMode === 'studio' ? 'Transcript' : 'Studio cams'}
                </Button>
                {viewMode === 'transcript' && (
                  <Tooltip><TooltipTrigger asChild><Button variant="outline" className="px-2.5 py-1.5 text-xs" type="button" onClick={downloadTranscript}>
                    Save .txt
                  </Button></TooltipTrigger><TooltipContent>Download transcript as .txt</TooltipContent></Tooltip>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
  );
};
