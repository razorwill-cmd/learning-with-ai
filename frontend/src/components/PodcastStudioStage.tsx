import React, { useEffect, useRef } from 'react';
import { sharedAudio } from '../lib/speech';
import type * as db from '../services/db';

interface PodcastStudioStageProps {
  nameA: string;
  nameB: string;
  playing: boolean;
  asking: boolean;
  activeTurn: db.PodcastTurn | null;
  turnIndex: number;
  totalTurns: number;
  onPlay: () => void;
  onShowTranscript: () => void;
}

interface AudioTap {
  ctx: AudioContext;
  analyser: AnalyserNode;
  buf: Uint8Array<ArrayBuffer>;
}

// Each HTMLAudioElement may only be bound to one MediaElementAudioSourceNode per lifetime.
const audioTaps = new WeakMap<HTMLAudioElement, AudioTap>();

const getAudioTap = (): AudioTap | null => {
  try {
    const audio = sharedAudio();
    let tap = audioTaps.get(audio);
    if (!tap) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.45;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      tap = { ctx, analyser, buf: new Uint8Array(new ArrayBuffer(analyser.fftSize)) };
      audioTaps.set(audio, tap);
    }
    if (tap.ctx.state === 'suspended') {
      tap.ctx.resume().catch(() => undefined);
    }
    return tap;
  } catch {
    return null;
  }
};

const COLOR_A = 'rgb(var(--accent))';
const COLOR_B = 'rgb(var(--amber))';

export const PodcastStudioStage: React.FC<PodcastStudioStageProps> = ({
  nameA,
  nameB,
  playing,
  asking,
  activeTurn,
  turnIndex,
  totalTurns,
  onPlay,
  onShowTranscript,
}) => {
  const speaker: 'A' | 'B' | null =
    activeTurn?.speaker === 'A' ? 'A' : activeTurn?.speaker === 'B' ? 'B' : null;
  const aActive = playing && speaker === 'A';
  const bActive = playing && speaker === 'B';

  const mouthARef = useRef<SVGEllipseElement | null>(null);
  const mouthBRef = useRef<SVGEllipseElement | null>(null);
  const headARef = useRef<SVGGElement | null>(null);
  const headBRef = useRef<SVGGElement | null>(null);
  const eyeA1Ref = useRef<SVGCircleElement | null>(null);
  const eyeA2Ref = useRef<SVGCircleElement | null>(null);
  const eyeB1Ref = useRef<SVGCircleElement | null>(null);
  const eyeB2Ref = useRef<SVGCircleElement | null>(null);
  const lvlARef = useRef<HTMLDivElement | null>(null);
  const lvlBRef = useRef<HTMLDivElement | null>(null);
  const haloARef = useRef<SVGCircleElement | null>(null);
  const haloBRef = useRef<SVGCircleElement | null>(null);

  useEffect(() => {
    let raf = 0;
    let smoothA = 0;
    let smoothB = 0;
    let t = 0;

    if (playing) {
      getAudioTap();
    }

    const tick = () => {
      t += 0.06;
      let rawAmp = 0;

      if (playing && (speaker === 'A' || speaker === 'B')) {
        const audio = sharedAudio();
        const tap = audioTaps.get(audio);
        if (tap && !audio.paused && !audio.ended) {
          tap.analyser.getByteTimeDomainData(tap.buf);
          let sumSq = 0;
          for (let i = 0; i < tap.buf.length; i++) {
            const v = (tap.buf[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / tap.buf.length);
          // Boost typical speech RMS (~0.02–0.22) into a crisp 0..1 visual range.
          rawAmp = Math.min(1, Math.max(0, (rms - 0.012) * 5.6));
        } else if (typeof window !== 'undefined' && window.speechSynthesis?.speaking) {
          // Fallback natural cadence when browser speechSynthesis is used instead of Kokoro TTS.
          rawAmp = 0.25 + Math.abs(Math.sin(t * 3.4) * Math.cos(t * 1.5)) * 0.65;
        }
      }

      const targetA = speaker === 'A' && playing ? rawAmp : 0;
      const targetB = speaker === 'B' && playing ? rawAmp : 0;
      smoothA += (targetA - smoothA) * (targetA > smoothA ? 0.48 : 0.22);
      smoothB += (targetB - smoothB) * (targetB > smoothB ? 0.48 : 0.22);

      // Mouth lip-sync
      if (mouthARef.current) {
        mouthARef.current.setAttribute('ry', (0.9 + smoothA * 4.4).toFixed(2));
        mouthARef.current.setAttribute('rx', (3.6 + smoothA * 1.3).toFixed(2));
      }
      if (mouthBRef.current) {
        mouthBRef.current.setAttribute('ry', (0.9 + smoothB * 4.4).toFixed(2));
        mouthBRef.current.setAttribute('rx', (3.6 + smoothB * 1.3).toFixed(2));
      }

      // Subtle expressive head bob tied to speech energy
      if (headARef.current) {
        const dy = smoothA > 0.05 ? Math.sin(t * 1.8) * (1.2 + smoothA * 1.6) : 0;
        headARef.current.setAttribute('transform', `translate(0, ${dy.toFixed(2)})`);
      }
      if (headBRef.current) {
        const dy = smoothB > 0.05 ? Math.sin(t * 1.7 + 1.2) * (1.2 + smoothB * 1.6) : 0;
        headBRef.current.setAttribute('transform', `translate(0, ${dy.toFixed(2)})`);
      }

      // Natural blinking
      const blinkA = (Math.floor(t * 10) % 57) === 0;
      const blinkB = (Math.floor(t * 10) % 71) === 13;
      const rA = blinkA ? '0.4' : '2.5';
      const rB = blinkB ? '0.4' : '2.5';
      eyeA1Ref.current?.setAttribute('r', rA);
      eyeA2Ref.current?.setAttribute('r', rA);
      eyeB1Ref.current?.setAttribute('r', rB);
      eyeB2Ref.current?.setAttribute('r', rB);

      // Live audio level bars
      if (lvlARef.current) lvlARef.current.style.width = `${Math.round(4 + smoothA * 96)}%`;
      if (lvlBRef.current) lvlBRef.current.style.width = `${Math.round(4 + smoothB * 96)}%`;

      // Breathing studio rim backlight
      if (haloARef.current) haloARef.current.setAttribute('opacity', (aActive ? 0.1 + smoothA * 0.18 : 0.04).toFixed(3));
      if (haloBRef.current) haloBRef.current.setAttribute('opacity', (bActive ? 0.1 + smoothB * 0.18 : 0.04).toFixed(3));

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speaker, aActive, bActive]);

  const renderCam = (
    id: 'A' | 'B',
    camNum: string,
    name: string,
    role: string,
    active: boolean,
    color: string,
    flip: boolean,
  ) => (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-xl border transition-all duration-300 ${
        active ? 'shadow-md' : 'border-brand-border'
      }`}
      style={{
        borderColor: active ? color : undefined,
        background: active
          ? `radial-gradient(circle at 50% 38%, color-mix(in srgb, ${color} 16%, transparent), rgb(var(--well)) 78%)`
          : 'rgb(var(--well))',
      }}
    >
      {/* Top camera HUD */}
      <div className="flex items-center justify-between px-3 py-2 font-mono text-[10px]">
        <span className="flex items-center gap-1.5" style={{ color: active ? color : 'rgb(var(--muted))' }}>
          <span
            className={`h-1.5 w-1.5 rounded-full ${active ? 'animate-pulse bg-brand-bad' : 'bg-brand-text-muted/40'}`}
          />
          CAM {camNum}
        </span>
        <span className="uppercase tracking-wider text-brand-text-muted">
          {active ? 'LIVE' : playing ? 'LISTENING' : 'STBY'}
        </span>
      </div>

      {/* Host SVG */}
      <div className="flex items-center justify-center px-2 py-1">
        <svg
          viewBox="0 0 120 110"
          className={`h-32 w-32 sm:h-36 sm:w-36 transition-transform duration-300 ${
            active ? 'scale-105 opacity-100' : 'scale-95 opacity-60'
          }`}
          aria-hidden="true"
        >
          {/* Backlight halo */}
          <circle ref={id === 'A' ? haloARef : haloBRef} cx="60" cy="48" r="38" fill={color} opacity={active ? 0.14 : 0.04} />
          {/* Shoulders */}
          <path d="M22 108 C22 76, 98 76, 98 108 Z" fill={color} opacity="0.22" stroke={color} strokeWidth="1.8" />
          {/* Neck */}
          <rect
            x="52"
            y="64"
            width="16"
            height="14"
            rx="5"
            fill="rgb(var(--surface))"
            stroke={active ? color : 'rgb(var(--border))'}
            strokeWidth="1.5"
          />
          {/* Head */}
          <g ref={id === 'A' ? headARef : headBRef}>
            {/* Headphones */}
            <path d="M35 48 C35 16, 85 16, 85 48" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" />
            <rect x="29" y="39" width="9" height="20" rx="4.5" fill={color} />
            <rect x="82" y="39" width="9" height="20" rx="4.5" fill={color} />
            {/* Face */}
            <circle
              cx="60"
              cy="47"
              r="23"
              fill="rgb(var(--surface))"
              stroke={active ? color : 'rgb(var(--border))'}
              strokeWidth="2"
            />
            {/* Eyes */}
            <circle ref={id === 'A' ? eyeA1Ref : eyeB1Ref} cx={flip ? 51 : 54} cy="44" r="2.5" fill="rgb(var(--text))" />
            <circle ref={id === 'A' ? eyeA2Ref : eyeB2Ref} cx={flip ? 66 : 69} cy="44" r="2.5" fill="rgb(var(--text))" />
            {/* Audio-reactive mouth */}
            <ellipse
              ref={id === 'A' ? mouthARef : mouthBRef}
              cx={flip ? 58 : 62}
              cy="55"
              rx="3.8"
              ry="0.9"
              fill={active ? color : 'rgb(var(--muted))'}
            />
          </g>
          {/* Boom mic */}
          <path
            d={flip ? 'M112 108 L92 80' : 'M8 108 L28 80'}
            stroke="rgb(var(--muted))"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <rect
            x={flip ? 80 : 24}
            y="70"
            width="16"
            height="9"
            rx="4.5"
            transform={`rotate(${flip ? 25 : -25} ${flip ? 88 : 32} 74)`}
            fill={active ? color : 'rgb(var(--muted))'}
          />
        </svg>
      </div>

      {/* Nameplate + real-time mic level bar */}
      <div className="space-y-1.5 px-3 pb-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="truncate font-semibold text-brand-text">{name}</span>
          <span className="text-[11px] text-brand-text-muted">{role}</span>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-brand-text/10">
          <div
            ref={id === 'A' ? lvlARef : lvlBRef}
            className="h-full rounded-full transition-[width] duration-75"
            style={{ width: '4%', background: color }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full flex-col justify-between gap-4">
      {/* Split-screen Studio Cams */}
      <div className="grid grid-cols-2 gap-3">
        {renderCam('A', '01', nameA, 'Host', aActive, COLOR_A, false)}
        {renderCam('B', '02', nameB, 'Teacher', bActive, COLOR_B, true)}
      </div>

      {/* Live caption / call-in status card */}
      <div className="rounded-xl border border-brand-border bg-brand-text/[.03] p-4">
        {asking ? (
          <div className="flex items-center gap-2 text-sm text-brand-accent">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand-accent" />
            <span>You’re calling in — {nameA} &amp; {nameB} are jumping on your question…</span>
          </div>
        ) : activeTurn ? (
          <div>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-semibold uppercase tracking-wider ${
                  activeTurn.speaker === 'A'
                    ? 'text-brand-accent'
                    : activeTurn.speaker === 'B'
                      ? 'text-brand-gold-text'
                      : 'text-brand-accent'
                }`}
              >
                {activeTurn.speaker === 'USER'
                  ? 'You called in'
                  : activeTurn.speaker === 'A'
                    ? `${nameA} · Host`
                    : `${nameB} · Teacher`}
              </span>
              <span className="text-[11px] tabular-nums text-brand-text-muted">
                Line {turnIndex + 1} of {totalTurns}
              </span>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-brand-text">{activeTurn.text}</p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-brand-text">Ready in the studio</p>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                Hit Play to watch {nameA} &amp; {nameB} break down this module live.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onPlay} className="btn-primary px-3.5 py-1.5 text-xs">
                Go live
              </button>
              <button type="button" onClick={onShowTranscript} className="btn-quiet px-3 py-1.5 text-xs">
                Read script
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
