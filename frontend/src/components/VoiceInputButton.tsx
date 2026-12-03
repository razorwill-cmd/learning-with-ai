import React, { useEffect, useRef, useState } from 'react';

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
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  onTranscript,
  disabled,
  label = 'Speak',
  compact = true,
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
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? 'Stop voice input' : label}
      title={listening ? 'Stop listening' : label}
      className={
        compact
          ? `icon-btn flex-shrink-0 ${listening ? 'bg-brand-bad/15 text-brand-bad ring-1 ring-brand-bad/40' : ''}`
          : `btn-quiet inline-flex items-center gap-2 ${listening ? 'border-brand-bad/50 bg-brand-bad/10 text-brand-bad' : ''}`
      }
    >
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
        <rect x="9" y="3" width="6" height="11" rx="3" fill={listening ? 'currentColor' : 'none'} />
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6" />
      </svg>
      {!compact && <span>{listening ? 'Stop listening' : label}</span>}
    </button>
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
    .trim()
    .slice(0, 1200);

let activeAudio: HTMLAudioElement | null = null;

export const stopSpeaking = () => {
  if (activeAudio) {
    try { activeAudio.pause(); activeAudio.src = ''; } catch { /* ignore */ }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
};

export const speakReply = async (rawText: string) => {
  stopSpeaking();
  const text = toSpokenText(rawText);
  if (!text) return;

  // Prefer server-side Kokoro natural voices when available
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ text }),
    });
    if (res.ok && (res.headers.get('content-type') || '').includes('audio')) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      activeAudio = audio;
      audio.onended = () => { URL.revokeObjectURL(url); if (activeAudio === audio) activeAudio = null; };
      audio.onerror = () => { URL.revokeObjectURL(url); if (activeAudio === audio) activeAudio = null; };
      await audio.play();
      return;
    }
  } catch { /* fall through to browser speech */ }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(u);
  }
};
