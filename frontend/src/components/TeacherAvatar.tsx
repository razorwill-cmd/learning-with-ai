import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GripHorizontal,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import {
  buildVisemeTimeline,
  getAudioTap,
  sampleSpeechAcoustics,
  sampleVisemeTimeline,
  VisemeFrame,
  VisemeTimeline,
} from '../lib/audioTap';
import {
  createPortraitRenderer,
  PortraitLandmarks,
  PortraitRenderer,
  PortraitSourceImages,
} from '../lib/portraitRenderer';
import { sharedAudio } from '../lib/speech';
import { Button } from '@/src/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

import marcusIdle from '../assets/avatars/marcus-idle.webp';
import marcusTalk from '../assets/avatars/marcus-talk.webp';
import marcusRound from '../assets/avatars/marcus-round.webp';
import marcusBlink from '../assets/avatars/marcus-blink.webp';
import marcusThumb from '../assets/avatars/marcus-thumb.webp';

import elenaIdle from '../assets/avatars/elena-idle.webp';
import elenaTalk from '../assets/avatars/elena-talk.webp';
import elenaRound from '../assets/avatars/elena-round.webp';
import elenaBlink from '../assets/avatars/elena-blink.webp';
import elenaThumb from '../assets/avatars/elena-thumb.webp';

import professorIdle from '../assets/avatars/professor-idle.webp';
import professorTalk from '../assets/avatars/professor-talk.webp';
import professorRound from '../assets/avatars/professor-round.webp';
import professorBlink from '../assets/avatars/professor-blink.webp';
import professorThumb from '../assets/avatars/professor-thumb.webp';

export type AvatarPersona = 'marcus' | 'elena' | 'professor';

interface TeacherAvatarProps {
  playing: boolean;
  active?: boolean;
  preparing?: boolean;
  finished?: boolean;
  voiceId?: string;
  voiceLabel: string;
  rate?: number;
  caption?: string;
  spokenText?: string;
  currentIndex?: number;
  totalCount?: number;
  useDeviceSpeech: boolean;
  deviceVisemeRef?: React.MutableRefObject<VisemeFrame>;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}

interface PersonaConfig {
  id: AvatarPersona;
  name: string;
  role: string;
  idle: string;
  talk: string;
  round: string;
  blink: string;
  thumb: string;
  landmarks: PortraitLandmarks;
}

const PERSONA_KEY = 'listen-avatar-persona-v2';
const EXPAND_KEY = 'listen-avatar-expanded';

// Pixel-calibrated anatomical landmarks on the 720x540 studio portraits so the WebGL
// jaw-warp shader aligns lower lips, mouth corners, and chins to ±1px with zero ghosting.
const PERSONAS: PersonaConfig[] = [
  {
    id: 'marcus',
    name: 'Marcus',
    role: 'Mentor',
    idle: marcusIdle,
    talk: marcusTalk,
    round: marcusRound,
    blink: marcusBlink,
    thumb: marcusThumb,
    landmarks: {
      mx: 358 / 720,
      my: 285 / 540,
      mw: 44 / 720,
      jawDrop: 11.0 / 540,
      roundDrop: 6.0 / 540,
      chinY: 358 / 540,
      neckY: 388 / 540,
      eyeCx: 0.492,
      eyeCy: 0.366,
      eyeRx: 0.145,
      eyeRy: 0.055,
    },
  },
  {
    id: 'elena',
    name: 'Elena',
    role: 'Guide',
    idle: elenaIdle,
    talk: elenaTalk,
    round: elenaRound,
    blink: elenaBlink,
    thumb: elenaThumb,
    landmarks: {
      mx: 359 / 720,
      my: 278 / 540,
      mw: 44 / 720,
      jawDrop: 12.5 / 540,
      roundDrop: 6.5 / 540,
      chinY: 340 / 540,
      neckY: 368 / 540,
      eyeCx: 0.495,
      eyeCy: 0.352,
      eyeRx: 0.145,
      eyeRy: 0.055,
    },
  },
  {
    id: 'professor',
    name: 'Dr. Lin',
    role: 'Professor',
    idle: professorIdle,
    talk: professorTalk,
    round: professorRound,
    blink: professorBlink,
    thumb: professorThumb,
    landmarks: {
      mx: 358 / 720,
      my: 282 / 540,
      mw: 44 / 720,
      jawDrop: 11.5 / 540,
      roundDrop: 6.0 / 540,
      chinY: 347 / 540,
      neckY: 376 / 540,
      eyeCx: 0.493,
      eyeCy: 0.355,
      eyeRx: 0.140,
      eyeRy: 0.050,
    },
  },
];

const PERSONA_MAP: Record<AvatarPersona, PersonaConfig> = {
  marcus: PERSONAS[0],
  elena: PERSONAS[1],
  professor: PERSONAS[2],
};

const FEMALE_VOICE_RE = /^(af_|bf_)|^(bella|heart|warm|studio|nicole|aoede|kore|sarah|nova|alloy|sky|jessica|river|emma|isabella|alice|lily)$/i;
const PROFESSOR_VOICE_RE = /^(bm_george|bm_daniel|bm_lewis|bm_oxford|george|daniel|lewis|oxford)$/i;

const inferPersonaForVoice = (voiceId?: string, voiceLabel?: string): AvatarPersona => {
  const id = (voiceId || '').trim();
  const label = (voiceLabel || '').trim();
  if (FEMALE_VOICE_RE.test(id) || FEMALE_VOICE_RE.test(label)) return 'elena';
  if (PROFESSOR_VOICE_RE.test(id) || PROFESSOR_VOICE_RE.test(label)) return 'professor';
  return 'marcus';
};

const readSavedPersona = (): AvatarPersona | null => {
  try {
    const v = localStorage.getItem(PERSONA_KEY);
    if (v === 'marcus' || v === 'elena' || v === 'professor') return v;
  } catch { /* ignore */ }
  return null;
};

const readSavedExpanded = (): boolean => {
  try {
    return localStorage.getItem(EXPAND_KEY) === '1';
  } catch {
    return false;
  }
};

const readCssRgbTuple = (varName: string, fallback: [number, number, number]): [number, number, number] => {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    const parts = raw.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.every(n => Number.isFinite(n))) {
      return [parts[0] / 255, parts[1] / 255, parts[2] / 255];
    }
  } catch { /* ignore */ }
  return fallback;
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

const imageCache = new Map<AvatarPersona, Promise<PortraitSourceImages>>();

const loadPersonaImages = (cfg: PersonaConfig): Promise<PortraitSourceImages> => {
  const existing = imageCache.get(cfg.id);
  if (existing) return existing;

  const pending = Promise.all([
    loadImage(cfg.idle),
    loadImage(cfg.talk).catch(() => null),
    loadImage(cfg.round).catch(() => null),
    loadImage(cfg.blink).catch(() => null),
  ]).then(([idle, talk, round, blink]) => ({
    idle,
    talk,
    round,
    blink,
    width: idle.naturalWidth || 720,
    height: idle.naturalHeight || 540,
  }));

  pending.catch(() => {
    if (imageCache.get(cfg.id) === pending) imageCache.delete(cfg.id);
  });

  imageCache.set(cfg.id, pending);
  return pending;
};

export const TeacherAvatar: React.FC<TeacherAvatarProps> = React.memo(({
  playing,
  active,
  preparing = false,
  finished = false,
  voiceId,
  voiceLabel,
  rate = 1,
  caption,
  spokenText,
  currentIndex = 0,
  totalCount = 0,
  useDeviceSpeech,
  deviceVisemeRef,
  onTogglePlay,
  onPrev,
  onNext,
  onClose,
}) => {
  const [manualPersona, setManualPersona] = useState<AvatarPersona | null>(readSavedPersona);
  const [expanded, setExpanded] = useState<boolean>(readSavedExpanded);
  const [captionExpanded, setCaptionExpanded] = useState<boolean>(false);
  const [canvasReady, setCanvasReady] = useState<boolean>(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<boolean>(false);

  const inferredPersona = useMemo(
    () => inferPersonaForVoice(voiceId, voiceLabel),
    [voiceId, voiceLabel],
  );
  const persona: AvatarPersona = manualPersona ?? inferredPersona;
  const activeConfig = PERSONA_MAP[persona];

  const cardRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PortraitRenderer | null>(null);
  const sourceRef = useRef<{ images: PortraitSourceImages; landmarks: PortraitLandmarks } | null>(null);
  const eqBarRefs = useRef<(HTMLSpanElement | null)[]>([null, null, null, null]);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  const visemeTimeline = useMemo<VisemeTimeline>(
    () => buildVisemeTimeline(spokenText || caption || ''),
    [spokenText, caption],
  );
  const timelineRef = useRef<VisemeTimeline>(visemeTimeline);
  timelineRef.current = visemeTimeline;

  const propsRef = useRef({ playing, useDeviceSpeech, persona });
  propsRef.current = { playing, useDeviceSpeech, persona };

  const selectPersona = useCallback((p: AvatarPersona) => {
    setManualPersona(p);
    try { localStorage.setItem(PERSONA_KEY, p); } catch { /* ignore */ }
  }, []);

  const toggleExpand = useCallback(() => {
    setExpanded(prev => {
      const next = !prev;
      try { localStorage.setItem(EXPAND_KEY, next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // Load studio portrait frames for the selected instructor and upload to the GPU renderer.
  useEffect(() => {
    let cancelled = false;
    setCanvasReady(false);
    loadPersonaImages(activeConfig)
      .then(images => {
        if (cancelled) return;
        sourceRef.current = { images, landmarks: activeConfig.landmarks };
        rendererRef.current?.setSource(images, activeConfig.landmarks);
        setCanvasReady(true);
      })
      .catch(() => {
        if (!cancelled) sourceRef.current = null;
      });
    return () => { cancelled = true; };
  }, [activeConfig]);

  // Reset caption expansion when advancing to a new paragraph.
  useEffect(() => {
    setCaptionExpanded(false);
  }, [caption]);

  // Smooth drag-to-reposition on the header bar with viewport clamping.
  const onHeaderPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const pad = 12;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: dragOffset.x,
      origY: dragOffset.y,
      minX: dragOffset.x - (rect.left - pad),
      maxX: dragOffset.x + (window.innerWidth - rect.right - pad),
      minY: dragOffset.y - (rect.top - pad),
      maxY: dragOffset.y + (window.innerHeight - rect.bottom - pad),
    };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }, [dragOffset]);

  const onHeaderPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st) return;
    const nx = Math.min(st.maxX, Math.max(st.minX, st.origX + (e.clientX - st.startX)));
    const ny = Math.min(st.maxY, Math.max(st.minY, st.origY + (e.clientY - st.startY)));
    setDragOffset({ x: Math.round(nx), y: Math.round(ny) });
  }, []);

  const onHeaderPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    setDragging(false);
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  }, []);

  // 60fps real-person living portrait compositor driven by zero-lag PCM acoustics + phoneme alignment.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createPortraitRenderer(canvas);
    if (!renderer) return;
    rendererRef.current = renderer;
    if (sourceRef.current) {
      renderer.setSource(sourceRef.current.images, sourceRef.current.landmarks);
    }

    let alive = true;
    let raf = 0;
    const reducedMotion = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let accentRgb = readCssRgbTuple('--accent', [45 / 255, 212 / 255, 191 / 255]);
    const mo = new MutationObserver(() => {
      accentRgb = readCssRgbTuple('--accent', [45 / 255, 212 / 255, 191 / 255]);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });

    const look = { tx: 0, ty: 0, x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      if (reducedMotion) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      look.tx = Math.max(-1, Math.min(1, (e.clientX - cx) / 480));
      look.ty = Math.max(-1, Math.min(1, (e.clientY - cy) / 480));
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    // Single-stage kinematic state (fast attack, crisp syllable release, zero triple-smearing).
    let lipOpen = 0;
    let lipRound = 0;
    let lipWide = 0;
    let lipEnergy = 0;
    let headEnergy = 0;
    let peakRms = 0.08;
    let envSlow = 0;
    let hasSeenLivePcm = false;
    let nextBlink = performance.now() + 2400 + Math.random() * 2000;
    let doubleBlinkQueued = false;
    let blinkVal = 0;
    let lastPaint = 0;
    let prevNow = performance.now();
    const t0 = prevNow;

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    syncSize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(canvas);

    const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

    const frame = (now: number) => {
      if (!alive) return;

      // Skip painting when tab is hidden; throttle idle breathing gently to ~24fps to save CPU/GPU.
      const { playing: isPlaying, useDeviceSpeech: isDevice } = propsRef.current;
      const isAnimatingMouth = isPlaying || lipEnergy > 0.015 || lipOpen > 0.01 || lipRound > 0.01 || blinkVal > 0.01;
      const minInterval = isAnimatingMouth ? 0 : 42;
      if (document.hidden || (minInterval > 0 && now - lastPaint < minInterval)) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const dt = clamp((now - prevNow) * 0.001, 0.004, 0.05);
      prevNow = now;
      lastPaint = now;

      const damp = (cur: number, dst: number, tauSec: number) =>
        cur + (dst - cur) * (1 - Math.exp(-dt / Math.max(0.005, tauSec)));

      // Compute instantaneous target (open, round, wide, energy) locked to speech audio + text phonemes.
      let targetOpen = 0;
      let targetRound = 0;
      let targetWide = 0;
      let targetEnergy = 0;

      if (isPlaying) {
        if (isDevice) {
          const dv = deviceVisemeRef?.current;
          const syl = 0.42 + 0.58 * Math.max(0, Math.sin(now * 0.022 + Math.sin(now * 0.006)));
          if (dv && dv.energy > 0.02) {
            const amp = clamp(dv.energy * syl, 0, 1);
            targetEnergy = amp;
            if (dv.mouthRound > 0.55) {
              targetRound = 0.42 + amp * 0.72;
            } else if (dv.mouthWide > 0.55 || dv.sibilant > 0.55) {
              targetOpen = 0.28 + amp * 0.46;
              targetWide = 0.55 + amp * 0.40;
            } else {
              targetOpen = 0.25 + amp * (0.65 + dv.jawOpen * 0.42);
              targetWide = dv.mouthWide * 0.3;
            }
            dv.energy *= Math.exp(-dt / 0.24);
          } else {
            // Fall back cleanly to text cadence if browser doesn't emit onboundary events.
            const tl = timelineRef.current;
            if (tl.cues.length > 0) {
              const approxDur = Math.max(1.8, tl.cues.length * 0.075);
              const pose = sampleVisemeTimeline(tl, ((now - t0) * 0.001 % approxDur) / approxDur);
              targetOpen = pose.open * syl;
              targetRound = pose.round * syl;
              targetWide = pose.wide;
              targetEnergy = pose.energy * syl;
            }
          }
        } else {
          const tap = getAudioTap();
          const audio = sharedAudio();
          const audioActive = !audio.paused && !audio.ended && audio.readyState >= 2;
          const ac = sampleSpeechAcoustics(tap);

          if (ac.rms > 0.005) {
            hasSeenLivePcm = true;
          }

          // Synchronized phoneme cue from the exact Kokoro sentence chunk (+40ms human co-articulation lead).
          const tl = timelineRef.current;
          const hasDuration = audioActive && Number.isFinite(audio.duration) && audio.duration > 0.15 && tl.cues.length > 0;
          const cuePose = hasDuration
            ? sampleVisemeTimeline(tl, clamp((audio.currentTime + 0.04) / audio.duration, 0, 1))
            : null;

          if (hasSeenLivePcm && tap && tap.ctx.state === 'running') {
            // Adaptive rolling peak RMS normalization so both soft & loud voices articulate crisply.
            peakRms = Math.max(ac.rms, peakRms * Math.exp(-dt / 2.2), 0.055);
            const rawNorm = clamp((ac.rms - 0.008) / Math.max(0.05, peakRms - 0.008), 0, 1);
            envSlow = damp(envSlow, rawNorm, 0.19);

            // Contrast-enhance dips between syllables so the jaw closes clearly between words & syllables.
            const contrasted = rawNorm < envSlow
              ? rawNorm * (0.64 + 0.36 * (rawNorm / Math.max(0.05, envSlow)))
              : Math.min(1, rawNorm * 1.12);
            const voiceAmp = rawNorm < 0.085 ? 0 : Math.pow(contrasted, 0.78);
            targetEnergy = voiceAmp;

            if (voiceAmp > 0.001) {
              const isAcousticSibilant = ac.zcr > 0.24 && ac.highEnergy > ac.lowEnergy * 0.65;
              if (isAcousticSibilant) {
                // Live sibilants ("s", "sh", "f", "th") crisp horizontal teeth
                targetOpen = 0.34 + voiceAmp * 0.26;
                targetWide = 0.78;
              } else if (cuePose && cuePose.kind !== 'closed') {
                // Fuse word-aligned phoneme shape with real-time RMS speech amplitude!
                if (cuePose.kind === 'mbp') {
                  // Bilabial closure ("m", "b", "p"): lips press crisply together
                  targetOpen = 0.05 * voiceAmp;
                } else if (cuePose.kind === 'oo') {
                  targetRound = 0.52 + voiceAmp * 0.72;
                } else if (cuePose.kind === 'round') {
                  targetRound = 0.42 + voiceAmp * 0.64;
                } else if (cuePose.kind === 'wideAh') {
                  targetOpen = 0.36 + voiceAmp * 1.00;
                  targetWide = -0.06;
                } else if (cuePose.kind === 'ee') {
                  targetOpen = 0.32 + voiceAmp * 0.44;
                  targetWide = 0.55 + voiceAmp * 0.45;
                } else if (cuePose.kind === 'sibilant') {
                  targetOpen = 0.26 + voiceAmp * 0.36;
                  targetWide = 0.65 + voiceAmp * 0.30;
                } else if (cuePose.kind === 'fv') {
                  targetOpen = 0.20 + voiceAmp * 0.28;
                  targetWide = 0.30;
                } else {
                  targetOpen = 0.26 + voiceAmp * 0.80;
                  targetWide = 0.14;
                }
              } else {
                // Live sound is present while timeline expects a pause or has no duration:
                // drive shape cleanly from live spectral brightness without ever freezing shut.
                if (ac.brightness > 0.56) {
                  targetOpen = 0.32 + voiceAmp * 0.45;
                  targetWide = 0.65;
                } else if (ac.brightness < 0.25 && ac.lowEnergy > ac.midEnergy * 1.15) {
                  targetRound = 0.40 + voiceAmp * 0.62;
                } else {
                  targetOpen = 0.28 + voiceAmp * 0.96;
                  targetWide = 0.10;
                }
              }
            }
          } else if (audioActive && (!tap || tap.ctx.state !== 'running' || audio.currentTime > 0.35)) {
            // AudioContext is genuinely suspended/unavailable (never received live PCM):
            // drive directly from the word-accurate phoneme timeline instead of a fake sine wave.
            if (cuePose) {
              targetOpen = cuePose.open;
              targetRound = cuePose.round;
              targetWide = cuePose.wide;
              targetEnergy = cuePose.energy;
            }
          }
        }
      } else {
        envSlow = damp(envSlow, 0, 0.08);
      }

      // Snappy attack (24ms) for crisp vowel onsets, clean release (46ms) for clear syllable closures.
      lipOpen = damp(lipOpen, targetOpen, targetOpen > lipOpen ? 0.024 : 0.046);
      lipRound = damp(lipRound, targetRound, targetRound > lipRound ? 0.028 : 0.046);
      lipWide = damp(lipWide, targetWide, 0.036);
      lipEnergy = damp(lipEnergy, targetEnergy, targetEnergy > lipEnergy ? 0.030 : 0.065);
      headEnergy = damp(headEnergy, lipEnergy, lipEnergy > headEnergy ? 0.14 : 0.26);

      // Update live 4-bar studio equalizer directly via refs (0 React re-renders).
      const bars = eqBarRefs.current;
      const tSec = (now - t0) * 0.001;
      for (let i = 0; i < bars.length; i++) {
        const el = bars[i];
        if (!el) continue;
        const band = isPlaying
          ? Math.min(1, 0.22 + lipEnergy * (0.62 + 0.38 * Math.abs(Math.sin(tSec * (10.5 + i * 3.1) + i * 1.5))))
          : 0.22;
        el.style.transform = `scaleY(${band.toFixed(3)})`;
      }

      // Asymmetric realistic eye blink with occasional natural double-blink.
      if (now >= nextBlink) {
        const blinkDt = now - nextBlink;
        const closeMs = 68;
        const holdMs = 24;
        const openMs = 108;
        const totalMs = closeMs + holdMs + openMs;
        if (blinkDt < closeMs) {
          const p = blinkDt / closeMs;
          blinkVal = p * p * (3 - 2 * p);
        } else if (blinkDt < closeMs + holdMs) {
          blinkVal = 1;
        } else if (blinkDt < totalMs) {
          const p = (blinkDt - closeMs - holdMs) / openMs;
          blinkVal = 1 - p * p * (3 - 2 * p);
        } else {
          blinkVal = 0;
          if (doubleBlinkQueued) {
            doubleBlinkQueued = false;
            nextBlink = now + 180;
          } else {
            doubleBlinkQueued = Math.random() < 0.16;
            nextBlink = now + 2800 + Math.random() * 3400;
          }
        }
      }

      look.x = damp(look.x, look.tx, 0.24);
      look.y = damp(look.y, look.ty, 0.24);

      const cw = canvas.width;
      const ch = canvas.height;
      if (cw > 0 && ch > 0) {
        const overscan = reducedMotion ? 1.0 : 1.055;
        const breathY = reducedMotion ? 0 : Math.sin(tSec * 1.45) * (ch * 0.0045);
        const breathScale = reducedMotion ? 1 : 1 + Math.sin(tSec * 1.45 - 0.5) * 0.0032;
        const speakNodY = reducedMotion
          ? 0
          : -headEnergy * (ch * 0.0085) * (0.4 + 0.6 * Math.sin(tSec * 4.4));
        const speakTilt = reducedMotion
          ? 0
          : headEnergy * 0.015 * Math.sin(tSec * 2.3 + Math.cos(tSec * 1.1))
            + Math.sin(tSec * 0.65) * 0.0045
            + look.x * 0.011;
        const parallaxX = reducedMotion ? 0 : look.x * (cw * 0.012);
        const parallaxY = reducedMotion ? 0 : look.y * (ch * 0.008);

        renderer.render({
          open: lipOpen,
          round: lipRound,
          wide: lipWide,
          blink: blinkVal,
          offsetX: parallaxX,
          offsetY: breathY + speakNodY + parallaxY,
          tilt: speakTilt,
          scale: breathScale,
          overscan,
          rimRgb: accentRgb,
          rimAlpha: headEnergy > 0.02 ? Math.min(0.14, headEnergy * 0.14) : 0,
        });
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      mo.disconnect();
      window.removeEventListener('pointermove', onPointer);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [deviceVisemeRef]);

  const isActive = active ?? playing;
  const statusLabel = preparing
    ? 'Preparing…'
    : finished
      ? 'Finished'
      : playing
        ? 'Speaking'
        : 'Paused';
  const progressPct = totalCount > 0
    ? Math.min(100, Math.max(0, ((Math.min(currentIndex + 1, totalCount)) / totalCount) * 100))
    : 0;
  const voiceTag = voiceLabel && voiceLabel !== 'Teacher' ? voiceLabel : 'Voice';
  const showControls = Boolean(onTogglePlay || onPrev || onNext);

  return (
    <aside
      ref={cardRef}
      aria-label="Teacher studio"
      style={{
        transform: dragOffset.x !== 0 || dragOffset.y !== 0
          ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`
          : undefined,
      }}
      className={`fixed bottom-[7.25rem] right-4 z-40 overflow-hidden rounded-2xl border border-brand-border/90 bg-brand-surface/95 backdrop-blur-md shadow-2xl ring-1 ring-black/10 dark:ring-white/10 transition-[width] duration-200 ease-out ${
        expanded ? 'w-[min(92vw,430px)]' : 'w-[min(92vw,344px)]'
      }`}
    >
      {/* Draggable studio header */}
      <div
        onPointerDown={onHeaderPointerDown}
        onPointerMove={onHeaderPointerMove}
        onPointerUp={onHeaderPointerUp}
        onPointerCancel={onHeaderPointerUp}
        onDoubleClick={() => setDragOffset({ x: 0, y: 0 })}
        className={`flex items-center justify-between gap-2 border-b border-brand-border/70 px-3 py-2 select-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <GripHorizontal className="h-3.5 w-3.5 flex-shrink-0 text-brand-text-muted/50" aria-hidden="true" />
          <span className="relative flex h-2 w-2 flex-shrink-0">
            {playing && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                playing
                  ? 'bg-emerald-400'
                  : preparing
                    ? 'animate-pulse bg-amber-400'
                    : 'bg-brand-text-muted/40'
              }`}
            />
          </span>
          <div className="flex min-w-0 items-baseline gap-1.5">
            <span className="truncate text-xs font-semibold tracking-tight text-brand-text">
              {activeConfig.name}
            </span>
            <span className="text-[10px] text-brand-text-muted/50" aria-hidden="true">·</span>
            <span className="truncate text-[11px] text-brand-text-muted">
              {voiceTag}{rate !== 1 ? ` · ${rate}×` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-shrink-0 items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={toggleExpand}
                aria-label={expanded ? 'Compact teacher view' : 'Expand teacher view'}
                className="h-7 w-7 text-brand-text-muted hover:text-brand-text"
              >
                {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{expanded ? 'Compact view' : 'Expand view'}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label="Hide teacher avatar"
                className="h-7 w-7 text-brand-text-muted hover:text-brand-text"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Hide teacher</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* 4:3 Photorealistic Living Portrait Stage */}
      <div className="group relative aspect-[4/3] w-full overflow-hidden bg-neutral-950">
        {/* Instant base portrait paint before Canvas finishes decoding expression layers */}
        <img
          src={activeConfig.idle}
          alt={`${activeConfig.name}, ${activeConfig.role}`}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            canvasReady ? 'opacity-0' : 'opacity-100'
          }`}
        />
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          aria-hidden="true"
        />

        {/* Subtle top & bottom studio vignette for crisp HUD legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/45 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
        />

        {/* Active speaking studio ring */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ring-1 ring-inset transition-colors duration-300 ${
            playing ? 'ring-brand-accent/45' : 'ring-white/10'
          }`}
        />

        {/* Top-left live status & equalizer pill */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 backdrop-blur-md">
          <span className="flex h-3 items-end gap-[2.5px]" aria-hidden="true">
            {[0, 1, 2, 3].map(i => (
              <span
                key={i}
                ref={el => { eqBarRefs.current[i] = el; }}
                style={{ transform: 'scaleY(0.22)' }}
                className={`h-3 w-[2.5px] origin-bottom rounded-full transition-colors ${
                  playing ? 'bg-brand-accent' : 'bg-white/45'
                }`}
              />
            ))}
          </span>
          <span className="text-[10px] font-medium tracking-wide text-white/95">
            {statusLabel}
          </span>
        </div>

        {/* Top-right paragraph progress pill */}
        {totalCount > 0 && (
          <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[10px] font-medium tabular-nums text-white/90 backdrop-blur-md">
            {Math.min(currentIndex + 1, totalCount)} / {totalCount}
          </div>
        )}

        {/* Floating direct studio playback controls */}
        {showControls && (
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-center gap-2">
            {onPrev && (
              <button
                type="button"
                onClick={onPrev}
                disabled={currentIndex <= 0}
                aria-label="Previous paragraph"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/90 backdrop-blur-md transition hover:bg-black/75 hover:text-white disabled:opacity-35"
              >
                <SkipBack className="h-3.5 w-3.5" />
              </button>
            )}
            {onTogglePlay && (
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isActive ? 'Pause' : 'Play'}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-primary text-primary-foreground shadow-lg shadow-black/40 transition hover:brightness-110 active:scale-95"
              >
                {isActive ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </button>
            )}
            {onNext && (
              <button
                type="button"
                onClick={onNext}
                disabled={totalCount > 0 && currentIndex >= totalCount - 1}
                aria-label="Next paragraph"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/90 backdrop-blur-md transition hover:bg-black/75 hover:text-white disabled:opacity-35"
              >
                <SkipForward className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Sleek lesson progress rail along bottom of video stage */}
        {totalCount > 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/15">
            <div
              className="h-full bg-brand-accent transition-[width] duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Real-Person Instructor Switcher (zero wrapping, photo thumbnails) */}
      <div className="grid grid-cols-3 gap-1.5 border-t border-brand-border/70 bg-brand-surface px-2.5 py-2">
        {PERSONAS.map(p => {
          const selected = persona === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPersona(p.id)}
              aria-pressed={selected}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition ${
                selected
                  ? 'border-brand-accent/55 bg-brand-accent/15 text-brand-text shadow-sm'
                  : 'border-transparent bg-brand-well/55 text-brand-text-muted hover:border-brand-border/70 hover:bg-brand-well hover:text-brand-text'
              }`}
            >
              <img
                src={p.thumb}
                alt=""
                aria-hidden="true"
                className={`h-5 w-5 flex-shrink-0 rounded-full object-cover ring-1 ${
                  selected ? 'ring-brand-accent' : 'ring-brand-border'
                }`}
              />
              <span className="min-w-0 truncate text-[11px] font-medium whitespace-nowrap">
                {p.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Clean, Unclipped Live Caption Panel */}
      {caption && (
        <div
          onClick={() => setCaptionExpanded(v => !v)}
          role="button"
          tabIndex={0}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setCaptionExpanded(v => !v);
            }
          }}
          title={captionExpanded ? 'Collapse caption' : 'Click to read full caption'}
          className="cursor-pointer border-t border-brand-border/70 bg-brand-well/45 px-3.5 py-2.5 transition-colors hover:bg-brand-well/70"
        >
          <p
            className={`text-xs leading-[1.55] text-brand-text/90 ${
              captionExpanded
                ? 'max-h-36 overflow-y-auto pr-1'
                : 'line-clamp-3'
            }`}
          >
            {caption}
          </p>
        </div>
      )}
    </aside>
  );
});

TeacherAvatar.displayName = 'TeacherAvatar';
