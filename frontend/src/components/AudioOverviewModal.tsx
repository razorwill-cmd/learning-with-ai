import React, { useEffect, useRef, useState } from 'react';
import * as db from '../services/db';
import { primeAudio, sharedAudio } from '../lib/speech';
import { LoadingSpinner } from './LoadingSpinner';
import { XIcon } from './icons/XIcon';
import { notify } from './Toast';

interface AudioOverviewModalProps {
  planId: string;
  moduleId: string;
  moduleTitle: string;
  onClose: () => void;
}

const VOICE_PREF_KEY = 'lwa:podcast-voices';
const loadVoicePref = (): { A?: string; B?: string } => {
  try {
    return JSON.parse(localStorage.getItem(VOICE_PREF_KEY) || '{}');
  } catch {
    return {};
  }
};

export const AudioOverviewModal: React.FC<AudioOverviewModalProps> = ({
  planId,
  moduleId,
  moduleTitle,
  onClose,
}) => {
  const [data, setData] = useState<db.AudioOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [voiceA, setVoiceA] = useState('');
  const [voiceB, setVoiceB] = useState('');
  const runIdRef = useRef(0);
  const urlRef = useRef<string | null>(null);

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

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    db.getModuleAudioOverview(planId, moduleId)
      .then(res => {
        if (!alive) return;
        setData(res);
        const avail = res.availableVoices || [];
        const saved = loadVoicePref();
        const pickA = (saved.A && avail.some(v => v.id === saved.A) ? saved.A : res.voices.A) || '';
        const pickB = (saved.B && avail.some(v => v.id === saved.B) ? saved.B : res.voices.B) || '';
        setVoiceA(pickA);
        setVoiceB(pickB);
      })
      .catch((e: any) => { if (alive) setError(e?.message || 'Could not generate audio overview.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; stopPlayback(); };
  }, [planId, moduleId]);

  const updateVoice = (host: 'A' | 'B', id: string) => {
    const nextA = host === 'A' ? id : voiceA;
    const nextB = host === 'B' ? id : voiceB;
    if (host === 'A') setVoiceA(id);
    else setVoiceB(id);
    try {
      localStorage.setItem(VOICE_PREF_KEY, JSON.stringify({ A: nextA, B: nextB }));
    } catch { /* ignore */ }
  };

  const voices = data?.availableVoices || [];
  const nameA = voices.find(v => v.id === voiceA)?.name || 'Puck';
  const nameB = voices.find(v => v.id === voiceB)?.name || 'Bella';

  const playFrom = async (startAt: number) => {
    if (!data?.turns.length) return;
    primeAudio();
    stopPlayback();
    const myRun = runIdRef.current;
    setPlaying(true);

    for (let i = startAt; i < data.turns.length; i++) {
      if (runIdRef.current !== myRun) return;
      setActiveIdx(i);
      const turn = data.turns[i];
      const voice = turn.speaker === 'B' ? (voiceB || data.voices.B) : (voiceA || data.voices.A);

      if (voice) {
        try {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ text: turn.text.slice(0, 480), voice }),
          });
          if (runIdRef.current !== myRun) return;
          if (res.ok && (res.headers.get('content-type') || '').includes('audio')) {
            const blob = await res.blob();
            if (runIdRef.current !== myRun) return;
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
              a.play().catch(done);
            });
            continue;
          }
        } catch { /* fall through to browser speech */ }
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        await new Promise<void>(resolve => {
          const u = new SpeechSynthesisUtterance(turn.text);
          u.pitch = turn.speaker === 'B' ? 0.92 : 1.08;
          u.onend = () => resolve();
          u.onerror = () => resolve();
          window.speechSynthesis.speak(u);
        });
      }
    }

    if (runIdRef.current === myRun) {
      setPlaying(false);
    }
  };

  const downloadTranscript = () => {
    if (!data) return;
    const lines = [
      data.title,
      '='.repeat(data.title.length),
      '',
      ...data.turns.map(t => `${t.speaker === 'A' ? nameA : nameB}: ${t.text}`),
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
      const { blob, ext } = await db.downloadModulePodcast(planId, moduleId, {
        voiceA: voiceA || data.voices.A,
        voiceB: voiceB || data.voices.B,
        turns: data.turns,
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Podcast audio overview">
      <div className="card flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-brand-border px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-brand-accent">2-Host Audio Overview</p>
            <h2 className="truncate text-lg font-semibold">{data?.title || moduleTitle}</h2>
          </div>
          <button type="button" onClick={() => { stopPlayback(); onClose(); }} className="icon-btn" aria-label="Close">
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {data && voices.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-b border-brand-border bg-brand-surface-light/40 px-6 py-2.5 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="font-medium text-brand-accent">Host:</span>
              <select
                value={voiceA}
                onChange={e => updateVoice('A', e.target.value)}
                className="rounded-md border border-brand-border bg-brand-surface px-2 py-1 text-xs text-brand-text"
              >
                {voices.map(v => (
                  <option key={v.id} value={v.id}>{v.name} ({v.accent})</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span className="font-medium text-brand-gold-text">Teacher:</span>
              <select
                value={voiceB}
                onChange={e => updateVoice('B', e.target.value)}
                className="rounded-md border border-brand-border bg-brand-surface px-2 py-1 text-xs text-brand-text"
              >
                {voices.map(v => (
                  <option key={v.id} value={v.id}>{v.name} ({v.accent})</option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {loading && (
            <div className="py-10 text-center">
              <LoadingSpinner />
              <p className="mt-3 text-sm text-brand-text-muted">Writing a two-host podcast script for this module…</p>
            </div>
          )}
          {error && <p className="notice-bad">{error}</p>}
          {data && (
            <div className="space-y-3">
              {data.turns.map((turn, i) => {
                const isActive = i === activeIdx;
                const isA = turn.speaker === 'A';
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => playFrom(i)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      isActive
                        ? 'border-brand-accent bg-brand-accent/15'
                        : 'border-brand-border bg-brand-text/[.03] hover:border-brand-text/30'
                    }`}
                  >
                    <p className={`text-xs font-semibold uppercase tracking-wide ${isA ? 'text-brand-accent' : 'text-brand-gold-text'}`}>
                      {isA ? `${nameA} (Host)` : `${nameB} (Teacher)`} {isActive && playing ? '· Speaking…' : ''}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-brand-text">{turn.text}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {data && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border px-6 py-4">
            <div className="flex items-center gap-2">
              {playing ? (
                <button type="button" onClick={stopPlayback} className="btn-quiet px-5 py-2.5">Pause</button>
              ) : (
                <button type="button" onClick={() => playFrom(activeIdx >= 0 && activeIdx < data.turns.length ? activeIdx : 0)} className="btn-primary px-5 py-2.5">
                  {activeIdx > 0 && activeIdx < data.turns.length ? 'Resume podcast' : 'Play podcast'}
                </button>
              )}
              {activeIdx > 0 && (
                <button type="button" onClick={() => playFrom(0)} className="btn-quiet px-3 py-2 text-xs">Restart</button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {voices.length > 0 && (
                <button type="button" disabled={exporting} onClick={downloadAudio} className="btn-quiet px-3 py-2 text-xs">
                  {exporting ? 'Rendering audio…' : 'Download audio'}
                </button>
              )}
              <button type="button" onClick={downloadTranscript} className="btn-quiet px-3 py-2 text-xs">
                Transcript (.txt)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
