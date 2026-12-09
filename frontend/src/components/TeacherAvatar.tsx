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
import { getAudioTap, sampleVisemes, VisemeFrame } from '../lib/audioTap';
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
  currentIndex?: number;
  totalCount?: number;
  useDeviceSpeech: boolean;
  deviceVisemeRef?: React.MutableRefObject<VisemeFrame>;
  onTogglePlay?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onClose: () => void;
}

interface MaskBounds {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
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
  mouthMask: MaskBounds;
  eyeMask: MaskBounds;
}

const PERSONA_KEY = 'listen-avatar-persona-v2';
const EXPAND_KEY = 'listen-avatar-expanded';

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
    mouthMask: { cx: 0.492, cy: 0.580, rx: 0.145, ry: 0.145 },
    eyeMask: { cx: 0.492, cy: 0.366, rx: 0.145, ry: 0.055 },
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
    mouthMask: { cx: 0.495, cy: 0.555, rx: 0.150, ry: 0.135 },
    eyeMask: { cx: 0.495, cy: 0.352, rx: 0.145, ry: 0.055 },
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
    mouthMask: { cx: 0.492, cy: 0.572, rx: 0.140, ry: 0.130 },
    eyeMask: { cx: 0.493, cy: 0.355, rx: 0.140, ry: 0.050 },
  },
];

const PERSONA_MAP: Record<AvatarPersona, PersonaConfig> = {
  marcus: PERSONAS[0],
  elena: PERSONAS[1],
  professor: PERSONAS[2],
};

const FEMALE_VOICE_RE = /^(af_|bf_)|^(bella|heart|nicole|aoede|kore|sarah|emma|isabella)$/i;
const PROFESSOR_VOICE_RE = /^(bm_george|george)$/i;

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

const readCssRgbString = (varName: string, fallback: string): string => {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    const parts = raw.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.every(n => Number.isFinite(n))) {
      return `${parts[0]}, ${parts[1]}, ${parts[2]}`;
    }
  } catch { /* ignore */ }
  return fallback;
};

interface PreparedLayers {
  idle: HTMLImageElement;
  talkLayer: HTMLCanvasElement | null;
  roundLayer: HTMLCanvasElement | null;
  blinkLayer: HTMLCanvasElement | null;
  width: number;
  height: number;
}

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

// Pre-composite an expression image with a soft elliptical alpha feather so only the
// mouth/jaw or eyelids blend onto the base frame with zero visible seams.
const buildMaskedLayer = (img: HTMLImageElement, mask: MaskBounds): HTMLCanvasElement => {
  const w = img.naturalWidth || 720;
  const h = img.naturalHeight || 540;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.drawImage(img, 0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';

  const cx = mask.cx * w;
  const cy = mask.cy * h;
  const rx = mask.rx * w;
  const ry = mask.ry * h;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.42, 0, 0, rx);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.68, 'rgba(0,0,0,0.92)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return c;
};

const layerCache = new Map<AvatarPersona, Promise<PreparedLayers>>();

const loadPersonaLayers = (cfg: PersonaConfig): Promise<PreparedLayers> => {
  const existing = layerCache.get(cfg.id);
  if (existing) return existing;

  const pending = Promise.all([
    loadImage(cfg.idle),
    loadImage(cfg.talk).catch(() => null),
    loadImage(cfg.round).catch(() => null),
    loadImage(cfg.blink).catch(() => null),
  ]).then(([idle, talk, round, blink]) => ({
    idle,
    talkLayer: talk ? buildMaskedLayer(talk, cfg.mouthMask) : null,
    roundLayer: round ? buildMaskedLayer(round, cfg.mouthMask) : null,
    blinkLayer: blink ? buildMaskedLayer(blink, cfg.eyeMask) : null,
    width: idle.naturalWidth || 720,
    height: idle.naturalHeight || 540,
  }));

  pending.catch(() => {
    if (layerCache.get(cfg.id) === pending) layerCache.delete(cfg.id);
  });

  layerCache.set(cfg.id, pending);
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
  const layersRef = useRef<PreparedLayers | null>(null);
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

  // Load and prepare photorealistic expression layers for the selected instructor.
  useEffect(() => {
    let cancelled = false;
    setCanvasReady(false);
    loadPersonaLayers(activeConfig)
      .then(layers => {
        if (cancelled) return;
        layersRef.current = layers;
        setCanvasReady(true);
      })
      .catch(() => {
        if (!cancelled) layersRef.current = null;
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

  // 60fps real-person living portrait compositor driven by live audio visemes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let alive = true;
    let raf = 0;
    const reducedMotion = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let accentRgb = readCssRgbString('--accent', '45, 212, 191');
    const mo = new MutationObserver(() => {
      accentRgb = readCssRgbString('--accent', '45, 212, 191');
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

    const smooth: VisemeFrame = { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
    let headEnergy = 0;
    let talkBlend = 0;
    let roundBlend = 0;
    let quietSince = 0;
    let nextBlink = performance.now() + 2400 + Math.random() * 2000;
    let doubleBlinkQueued = false;
    let blinkVal = 0;
    let lastPaint = 0;
    const t0 = performance.now();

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

    const frame = (now: number) => {
      if (!alive) return;

      // Skip painting when tab is hidden; throttle idle breathing gently to ~24fps to save CPU.
      const { playing: isPlaying, useDeviceSpeech: isDevice } = propsRef.current;
      const minInterval = isPlaying || smooth.energy > 0.02 || blinkVal > 0.01 ? 0 : 42;
      if (document.hidden || (minInterval > 0 && now - lastPaint < minInterval)) {
        raf = requestAnimationFrame(frame);
        return;
      }
      lastPaint = now;

      // Sample real-time speech visemes from Kokoro WebAudio tap or device speech cadence.
      let target: VisemeFrame = { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
      if (isPlaying) {
        if (isDevice) {
          const dv = deviceVisemeRef?.current;
          const syl = 0.52 + 0.48 * Math.sin(now * 0.019 + Math.sin(now * 0.005));
          if (dv && dv.energy > 0.01) {
            target = {
              energy: dv.energy * syl,
              jawOpen: dv.jawOpen * syl,
              mouthWide: dv.mouthWide,
              mouthRound: dv.mouthRound,
              sibilant: dv.sibilant,
            };
            dv.energy *= 0.94;
          } else {
            const roundWave = Math.max(0, Math.sin(now * 0.009));
            target = {
              energy: 0.42 * syl,
              jawOpen: 0.45 * syl * (1 - roundWave * 0.4),
              mouthWide: 0.25 * (1 - roundWave),
              mouthRound: 0.42 * roundWave * syl,
              sibilant: 0.12,
            };
          }
        } else {
          const tap = getAudioTap();
          const raw = sampleVisemes(tap);
          const audio = sharedAudio();
          const audioActive = !audio.paused && !audio.ended && audio.readyState >= 2;
          if (raw.energy > 0.015) {
            quietSince = 0;
            // Gentle perceptual curve so conversational voice levels clearly articulate mouth shapes.
            const lift = (v: number) => (v > 0.001 ? Math.min(1, Math.pow(v, 0.76) * 1.15) : 0);
            target = {
              energy: lift(raw.energy),
              jawOpen: lift(raw.jawOpen),
              mouthWide: lift(raw.mouthWide),
              mouthRound: lift(raw.mouthRound),
              sibilant: lift(raw.sibilant),
            };
          } else if (audioActive && (!tap || tap.ctx.state !== 'running')) {
            // Audio is playing while Web Audio is suspended/unavailable: use organic syllable cadence.
            const syl = 0.5 + 0.5 * Math.sin(now * 0.021 + Math.sin(now * 0.006) * 2.2);
            const roundWave = Math.max(0, Math.sin(now * 0.0095));
            target = {
              energy: 0.48 * syl,
              jawOpen: 0.56 * syl * (1 - roundWave * 0.45),
              mouthWide: 0.25 * (1 - roundWave),
              mouthRound: 0.5 * roundWave * syl,
              sibilant: 0.12,
            };
          } else if (audioActive) {
            // If PCM stays zero while audio advances (e.g. browser-muted AudioContext), fall back after 220ms.
            if (!quietSince) quietSince = now;
            if (now - quietSince > 220) {
              const syl = 0.48 + 0.52 * Math.sin(now * 0.02 + Math.cos(now * 0.0055) * 1.8);
              const roundWave = Math.max(0, Math.sin(now * 0.009));
              target = {
                energy: 0.44 * syl,
                jawOpen: 0.52 * syl * (1 - roundWave * 0.42),
                mouthWide: 0.22 * (1 - roundWave),
                mouthRound: 0.45 * roundWave * syl,
                sibilant: 0.1,
              };
            }
          } else {
            quietSince = 0;
          }
        }
      } else {
        quietSince = 0;
      }

      // Fast attack / natural release smoothing for authentic lip articulation.
      const mix = (cur: number, dst: number, atk = 0.46, rel = 0.22) =>
        cur + (dst - cur) * (dst > cur ? atk : rel);
      smooth.energy = mix(smooth.energy, target.energy);
      smooth.jawOpen = mix(smooth.jawOpen, target.jawOpen);
      smooth.mouthWide = mix(smooth.mouthWide, target.mouthWide, 0.35, 0.2);
      smooth.mouthRound = mix(smooth.mouthRound, target.mouthRound, 0.4, 0.22);
      smooth.sibilant = mix(smooth.sibilant, target.sibilant, 0.45, 0.28);
      headEnergy = mix(headEnergy, smooth.energy, 0.12, 0.06);

      // Update live 4-bar studio equalizer directly via refs (0 React re-renders).
      const bars = eqBarRefs.current;
      const tSec = (now - t0) * 0.001;
      for (let i = 0; i < bars.length; i++) {
        const el = bars[i];
        if (!el) continue;
        const band = isPlaying
          ? Math.min(1, 0.24 + smooth.energy * (0.58 + 0.42 * Math.abs(Math.sin(tSec * (9.5 + i * 2.9) + i * 1.5))))
          : 0.22;
        el.style.transform = `scaleY(${band.toFixed(3)})`;
      }

      // Asymmetric realistic eye blink with occasional natural double-blink.
      if (now >= nextBlink) {
        const dt = now - nextBlink;
        const closeMs = 68;
        const holdMs = 24;
        const openMs = 108;
        const totalMs = closeMs + holdMs + openMs;
        if (dt < closeMs) {
          const p = dt / closeMs;
          blinkVal = p * p * (3 - 2 * p);
        } else if (dt < closeMs + holdMs) {
          blinkVal = 1;
        } else if (dt < totalMs) {
          const p = (dt - closeMs - holdMs) / openMs;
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

      // Compute balanced photographic mouth blends (idle -> open talk / rounded oh-oo).
      const openRaw = Math.min(1, smooth.jawOpen * 1.18 + smooth.mouthWide * 0.25 + smooth.sibilant * 0.22);
      const roundRaw = Math.min(1, smooth.mouthRound * (0.62 + smooth.energy * 0.55));
      const sumRaw = openRaw + roundRaw;
      let targetTalk = openRaw;
      let targetRound = roundRaw;
      if (sumRaw > 1) {
        targetTalk = openRaw / sumRaw;
        targetRound = roundRaw / sumRaw;
      }
      talkBlend = mix(talkBlend, targetTalk, 0.48, 0.24);
      roundBlend = mix(roundBlend, targetRound, 0.44, 0.24);

      look.x += (look.tx - look.x) * 0.065;
      look.y += (look.ty - look.y) * 0.065;

      const layers = layersRef.current;
      if (layers && canvas.width > 0 && canvas.height > 0) {
        const cw = canvas.width;
        const ch = canvas.height;
        const imgAspect = layers.width / layers.height;

        // Cover-fit with subtle 5.5% overscan so breathing & parallax never expose borders.
        const overscan = reducedMotion ? 1.0 : 1.055;
        let drawW = cw * overscan;
        let drawH = drawW / imgAspect;
        if (drawH < ch * overscan) {
          drawH = ch * overscan;
          drawW = drawH * imgAspect;
        }

        // Subtle living-portrait motion: calm breathing, conversational micro-nod, soft cursor parallax.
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

        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#0c0f14';
        ctx.fillRect(0, 0, cw, ch);

        ctx.translate(cw * 0.5 + parallaxX, ch * 0.5 + breathY + speakNodY + parallaxY);
        ctx.rotate(speakTilt);
        ctx.scale(breathScale, breathScale);

        const ox = -drawW * 0.5;
        const oy = -drawH * 0.5;

        // 1. Base photorealistic studio portrait.
        ctx.globalAlpha = 1;
        ctx.drawImage(layers.idle, ox, oy, drawW, drawH);

        // 2. Photographic open-vowel speaking mouth layer (with tiny organic jaw-drop shift on peaks).
        if (layers.talkLayer && talkBlend > 0.01) {
          ctx.globalAlpha = Math.min(1, talkBlend);
          const jawMicroDrop = reducedMotion ? 0 : smooth.jawOpen * (drawH * 0.0032);
          ctx.drawImage(layers.talkLayer, ox, oy + jawMicroDrop, drawW, drawH);
        }

        // 3. Photographic rounded-vowel ("oh"/"oo") mouth layer.
        if (layers.roundLayer && roundBlend > 0.01) {
          ctx.globalAlpha = Math.min(1, roundBlend);
          ctx.drawImage(layers.roundLayer, ox, oy, drawW, drawH);
        }

        // 4. Independent natural closed-eyelid blink layer.
        if (layers.blinkLayer && blinkVal > 0.01) {
          ctx.globalAlpha = Math.min(1, blinkVal);
          ctx.drawImage(layers.blinkLayer, ox, oy, drawW, drawH);
        }

        ctx.restore();

        // 5. Subtle audio-reactive studio rim light along bottom-right edge when speaking.
        if (headEnergy > 0.02) {
          ctx.save();
          const glow = ctx.createRadialGradient(
            cw * 0.82,
            ch * 0.88,
            cw * 0.05,
            cw * 0.82,
            ch * 0.88,
            cw * 0.72,
          );
          const a = Math.min(0.14, headEnergy * 0.14);
          glow.addColorStop(0, `rgba(${accentRgb}, ${a.toFixed(3)})`);
          glow.addColorStop(1, `rgba(${accentRgb}, 0)`);
          ctx.globalCompositeOperation = 'screen';
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, cw, ch);
          ctx.restore();
        }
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
