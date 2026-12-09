import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/src/lib/utils';
import { kokoroVoices, primeAudio, sharedAudio } from '../lib/speech';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const getSpeechRecognition = (): (new () => SpeechRecognitionLike) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

interface VoiceInputButtonProps {
  onTranscript: (spoken: string) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
  className?: string;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  onTranscript,
  disabled,
  label = 'Speak',
  compact = true,
  className,
}) => {
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const supported = Boolean(getSpeechRecognition());

  useEffect(() => {
    return () => {
      try { recRef.current?.stop(); } catch { /* ignore */ }
    };
  }, []);

  if (!supported) return null;

  const toggle = () => {
    if (disabled) return;
    if (listening) {
      try { recRef.current?.stop(); } catch { /* ignore */ }
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = navigator.language || 'en-US';
    rec.onresult = (event: any) => {
      let chunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          chunk += event.results[i][0].transcript;
        }
      }
      const trimmed = chunk.trim();
      if (trimmed) onTranscriptRef.current(trimmed);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <Tooltip><TooltipTrigger asChild><Toggle pressed={listening}
      variant={compact ? 'default' : 'outline'}
      size="default"
      onClick={toggle}
      disabled={disabled}
      aria-label={listening ? 'Stop voice input' : label}
     
      className={cn(
        compact
          ? 'flex-shrink-0 text-muted-foreground data-[state=on]:bg-brand-bad/15 data-[state=on]:text-brand-bad data-[state=on]:ring-1 data-[state=on]:ring-brand-bad/40'
          : 'px-3 data-[state=on]:border-brand-bad/50 data-[state=on]:bg-brand-bad/10 data-[state=on]:text-brand-bad',
        className
      )}
    >
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <rect x="9" y="3" width="6" height="11" rx="3" fill={listening ? 'currentColor' : 'none'} />
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6" />
      </svg>
      {!compact && <span>{listening ? 'Stop listening' : label}</span>}
    </Toggle></TooltipTrigger><TooltipContent>{listening ? 'Stop listening' : label}</TooltipContent></Tooltip>
  );
};

// Clean spoken text from markdown/code/mermaid blocks before reading aloud.
const toSpokenText = (raw: string) =>
  raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Split into <= 450-char chunks so each call fits /api/tts's 500-char limit cleanly.
const chunkForTts = (text: string, max = 450): string[] => {
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
  const chunks: string[] = [];
  let cur = '';
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (cur && cur.length + 1 + s.length > max) {
      chunks.push(cur);
      cur = '';
    }
    if (s.length > max) {
      for (let i = 0; i < s.length; i += max) chunks.push(s.slice(i, i + max));
    } else {
      cur = cur ? `${cur} ${s}` : s;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, 6);
};

let speakRunId = 0;
let activeUrl: string | null = null;

export const primeVoice = () => primeAudio();

export const stopSpeaking = () => {
  speakRunId++;
  try {
    const a = sharedAudio();
    a.pause();
    a.onended = null;
    a.onerror = null;
  } catch { /* ignore */ }
  if (activeUrl) {
    URL.revokeObjectURL(activeUrl);
    activeUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
};

const playBlob = (blob: Blob, runId: number): Promise<void> =>
  new Promise(resolve => {
    if (runId !== speakRunId) return resolve();
    const url = URL.createObjectURL(blob);
    if (activeUrl) URL.revokeObjectURL(activeUrl);
    activeUrl = url;
    const audio = sharedAudio();
    const done = () => {
      audio.onended = null;
      audio.onerror = null;
      if (activeUrl === url) { URL.revokeObjectURL(url); activeUrl = null; }
      resolve();
    };
    audio.onended = done;
    audio.onerror = done;
    audio.src = url;
    audio.play().catch(done);
  });

export const speakReply = async (rawText: string) => {
  stopSpeaking();
  const runId = speakRunId;
  const text = toSpokenText(rawText);
  if (!text) return;

  // Prefer server-side Kokoro natural voices when available
  const voices = await kokoroVoices();
  if (runId !== speakRunId) return;

  if (voices.length > 0) {
    let saved = '';
    try { saved = localStorage.getItem('listen-voice') || ''; } catch { /* ignore */ }
    const voice = voices.some(v => v.id === saved) ? saved : voices[0].id;
    const chunks = chunkForTts(text);
    for (const chunk of chunks) {
      if (runId !== speakRunId) return;
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ text: chunk, voice }),
        });
        if (!res.ok || !(res.headers.get('content-type') || '').includes('audio')) break;
        const blob = await res.blob();
        if (runId !== speakRunId) return;
        await playBlob(blob, runId);
      } catch {
        break;
      }
    }
    return;
  }

  // Fallback to device speechSynthesis when Kokoro is not running
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text.slice(0, 1200));
    window.speechSynthesis.speak(u);
  }
};
