import { sharedAudio } from './speech';

export interface AudioTap {
  ctx: AudioContext;
  analyser: AnalyserNode;
  buf: Uint8Array<ArrayBuffer>;
  freq: Uint8Array<ArrayBuffer>;
}

export interface VisemeFrame {
  energy: number;     // 0..1 overall speech loudness
  jawOpen: number;    // 0..1 vertical mouth opening ("ah", "uh")
  mouthWide: number;  // 0..1 horizontal stretch ("ee", "eh")
  mouthRound: number; // 0..1 lip rounding ("oo", "oh")
  sibilant: number;   // 0..1 high-frequency fricatives ("s", "sh", "f")
}

export interface SpeechAcoustics {
  rms: number;        // 0..1 zero-lag instantaneous time-domain amplitude
  zcr: number;        // 0..1 zero-crossing rate (high on s/sh/f/th fricatives)
  lowEnergy: number;  // 0..1 150-800 Hz voiced fundamental & F1
  midEnergy: number;  // 0..1 800-2400 Hz F1/F2 vowel body
  highEnergy: number; // 0..1 2400-7500 Hz F3 & fricative energy
  brightness: number; // 0..1 spectral brightness (high on ee/eh, low on oh/oo)
}

export type VisemeKind = 'closed' | 'mbp' | 'fv' | 'sibilant' | 'ee' | 'mid' | 'wideAh' | 'round' | 'oo';

export interface VisemePose {
  kind: VisemeKind;
  open: number;   // 0..1.38 jaw aperture (0 = closed, 1 = conversational talk, >1 = wide "ah")
  round: number;  // 0..1.25 lip rounding (1 = "oh", >1 = tight "oo/w")
  wide: number;   // -0.15..1.0 horizontal mouth-corner stretch ("ee/s")
  energy: number; // 0..1 nominal vocal energy for fallback / cadence
}

export interface VisemeCue {
  start: number;
  end: number;
  pose: VisemePose;
}

export interface VisemeTimeline {
  cues: VisemeCue[];
}

// Each HTMLAudioElement may only be bound to one MediaElementAudioSourceNode per lifetime.
// Sharing this WeakMap ensures PodcastStudioStage and TeacherAvatar can both inspect sharedAudio().
const audioTaps = new WeakMap<HTMLAudioElement, AudioTap>();

export const peekAudioTap = (): AudioTap | undefined => audioTaps.get(sharedAudio());

export const getAudioTap = (): AudioTap | null => {
  try {
    const audio = sharedAudio();
    let tap = audioTaps.get(audio);
    if (!tap) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      // Low FFT smoothing so vowel formants track real syllables without smearing across words.
      analyser.smoothingTimeConstant = 0.18;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      tap = {
        ctx,
        analyser,
        buf: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
        freq: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      };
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

const bandAvg = (freq: Uint8Array, startBin: number, endBin: number): number => {
  const hi = Math.min(freq.length - 1, endBin);
  const lo = Math.max(0, startBin);
  if (hi < lo) return 0;
  let sum = 0;
  for (let i = lo; i <= hi; i++) sum += freq[i];
  return sum / ((hi - lo + 1) * 255);
};

// Zero-lag PCM waveform (RMS + zero-crossing rate) paired with fast spectral bands.
// Time-domain RMS has zero FFT smoothing delay so syllable closures and word pauses stay locked to audio.
export const sampleSpeechAcoustics = (tap: AudioTap | null): SpeechAcoustics => {
  if (!tap) {
    return { rms: 0, zcr: 0, lowEnergy: 0, midEnergy: 0, highEnergy: 0, brightness: 0 };
  }
  const { buf, freq, analyser, ctx } = tap;
  analyser.getByteTimeDomainData(buf);
  analyser.getByteFrequencyData(freq);

  let sumSq = 0;
  let crossings = 0;
  let prev = buf[0] - 128;
  for (let i = 0; i < buf.length; i++) {
    const centered = buf[i] - 128;
    const norm = centered / 128;
    sumSq += norm * norm;
    if (i > 0 && ((centered >= 0 && prev < 0) || (centered < 0 && prev >= 0))) {
      crossings++;
    }
    prev = centered;
  }
  const rms = Math.sqrt(sumSq / buf.length);
  const zcr = crossings / Math.max(1, buf.length - 1);

  const sr = ctx.sampleRate || 48000;
  const hzPerBin = sr / analyser.fftSize;
  const bin = (hz: number) => Math.round(hz / hzPerBin);

  const lowEnergy = bandAvg(freq, bin(150), bin(800));
  const midEnergy = bandAvg(freq, bin(800), bin(2400));
  const highEnergy = bandAvg(freq, bin(2400), bin(7500));
  const total = lowEnergy + midEnergy + highEnergy + 1e-4;
  const brightness = Math.min(1, Math.max(0, (midEnergy * 0.55 + highEnergy * 1.35) / total));

  return { rms, zcr, lowEnergy, midEnergy, highEnergy, brightness };
};

// Extract real-time formant-driven viseme weights from the shared Web Audio AnalyserNode.
export const sampleVisemes = (tap: AudioTap | null): VisemeFrame => {
  if (!tap) return { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
  const ac = sampleSpeechAcoustics(tap);
  const energy = Math.min(1, Math.max(0, (ac.rms - 0.01) * 5.2));
  const jawOpen = Math.min(1, Math.max(0, (ac.lowEnergy * 0.5 + ac.midEnergy * 0.7) * 1.9 - 0.04));
  const mouthWide = Math.min(1, Math.max(0, ac.brightness * 1.25 - 0.15));
  const mouthRound = Math.min(1, Math.max(0, (ac.lowEnergy * 1.3 - ac.highEnergy * 1.1) * 1.4));
  const sibilant = Math.min(1, Math.max(0, (ac.zcr - 0.18) * 3.5 + ac.highEnergy * 0.9));
  return { energy, jawOpen, mouthWide, mouthRound, sibilant };
};

const POSE_CLOSED: VisemePose   = { kind: 'closed',   open: 0.00, round: 0.00, wide:  0.00, energy: 0.00 };
const POSE_MBP: VisemePose      = { kind: 'mbp',      open: 0.03, round: 0.00, wide:  0.00, energy: 0.10 };
const POSE_FV: VisemePose       = { kind: 'fv',       open: 0.24, round: 0.08, wide:  0.30, energy: 0.35 };
const POSE_SIBILANT: VisemePose = { kind: 'sibilant', open: 0.44, round: 0.00, wide:  0.76, energy: 0.52 };
const POSE_EE: VisemePose       = { kind: 'ee',       open: 0.66, round: 0.00, wide:  0.86, energy: 0.72 };
const POSE_MID: VisemePose      = { kind: 'mid',      open: 0.56, round: 0.00, wide:  0.16, energy: 0.58 };
const POSE_WIDE_AH: VisemePose  = { kind: 'wideAh',   open: 1.26, round: 0.00, wide: -0.06, energy: 0.96 };
const POSE_ROUND: VisemePose    = { kind: 'round',    open: 0.00, round: 1.00, wide:  0.00, energy: 0.80 };
const POSE_OO: VisemePose       = { kind: 'oo',       open: 0.00, round: 1.22, wide:  0.00, energy: 0.78 };

// Lightweight English grapheme-to-viseme compiler for aligning lip shapes with spoken sentences.
export const buildVisemeTimeline = (text: string): VisemeTimeline => {
  const clean = (text || '').trim().toLowerCase();
  if (!clean) return { cues: [] };

  const raw: { pose: VisemePose; weight: number }[] = [];
  const push = (pose: VisemePose, weight: number) => {
    const prev = raw[raw.length - 1];
    // Coalesce repeated silent pauses cleanly, but keep distinct syllables/consonants.
    if (prev && prev.pose.kind === 'closed' && pose.kind === 'closed') {
      prev.weight = Math.min(7.5, prev.weight + weight);
      return;
    }
    raw.push({ pose, weight });
  };

  // Subtle lead-in & trailing breath frames match Kokoro WAV padding.
  push(POSE_CLOSED, 0.55);

  const isLetter = (c: string) => c >= 'a' && c <= 'z';
  const isVowel = (c: string) => c === 'a' || c === 'e' || c === 'i' || c === 'o' || c === 'u' || c === 'y';

  let i = 0;
  const n = clean.length;
  while (i < n) {
    const ch = clean[i];
    const next = i + 1 < n ? clean[i + 1] : '';
    const pair = ch + next;

    // Punctuation & word boundaries
    if (ch === '.' || ch === '!' || ch === '?') {
      push(POSE_CLOSED, 4.4);
      i++;
      continue;
    }
    if (ch === ',' || ch === ';' || ch === ':' || ch === '—' || ch === '–' || ch === '\n') {
      push(POSE_CLOSED, 2.5);
      i++;
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      push(POSE_CLOSED, 0.42);
      i++;
      continue;
    }
    if (!isLetter(ch)) {
      i++;
      continue;
    }

    // Handle silent word-final 'e' after a consonant in multi-letter words (e.g. "imagine", "have", "make").
    if (
      ch === 'e'
      && (!next || !isLetter(next))
      && i >= 2
      && isLetter(clean[i - 1])
      && !isVowel(clean[i - 1])
      && isLetter(clean[i - 2])
    ) {
      i++;
      continue;
    }

    // Common English vowel & consonant digraphs
    if (pair === 'oo' || pair === 'ew' || pair === 'ou' || pair === 'qu') {
      push(POSE_OO, 1.55);
      i += 2;
      continue;
    }
    if (pair === 'ow' || pair === 'oa' || pair === 'oe' || pair === 'or') {
      push(POSE_ROUND, 1.45);
      i += 2;
      continue;
    }
    if (pair === 'ee' || pair === 'ea' || pair === 'ie' || pair === 'ei') {
      push(POSE_EE, 1.40);
      i += 2;
      continue;
    }
    if (pair === 'aa' || pair === 'ah' || pair === 'ar' || pair === 'aw' || pair === 'au' || pair === 'ai' || pair === 'ay') {
      push(POSE_WIDE_AH, 1.50);
      i += 2;
      continue;
    }
    if (pair === 'sh' || pair === 'ch' || pair === 'th' || pair === 'ss' || pair === 'ts') {
      push(POSE_SIBILANT, 0.95);
      i += 2;
      continue;
    }
    if (pair === 'ph') {
      push(POSE_FV, 0.85);
      i += 2;
      continue;
    }
    if (pair === 'wh') {
      push(POSE_OO, 1.05);
      i += 2;
      continue;
    }
    if (pair === 'ng' || pair === 'ck' || pair === 'll' || pair === 'tt' || pair === 'dd' || pair === 'nn') {
      push(POSE_MID, 0.80);
      i += 2;
      continue;
    }

    // Single letters
    if (ch === 'm' || ch === 'b' || ch === 'p') {
      push(POSE_MBP, 0.88);
    } else if (ch === 'f' || ch === 'v') {
      push(POSE_FV, 0.82);
    } else if (ch === 'w') {
      push(POSE_OO, 1.05);
    } else if (ch === 'o' || ch === 'u') {
      push(POSE_ROUND, 1.30);
    } else if (ch === 'a') {
      push(POSE_WIDE_AH, 1.35);
    } else if (ch === 'e' || ch === 'i' || ch === 'y') {
      push(POSE_EE, 1.22);
    } else if (ch === 's' || ch === 'z' || ch === 'x' || (ch === 'c' && (next === 'e' || next === 'i' || next === 'y'))) {
      push(POSE_SIBILANT, 0.88);
    } else {
      push(POSE_MID, 0.72);
    }
    i++;
  }

  push(POSE_CLOSED, 0.70);

  let total = 0;
  for (let k = 0; k < raw.length; k++) total += raw[k].weight;
  if (total <= 0) return { cues: [] };

  const cues: VisemeCue[] = [];
  let acc = 0;
  for (let k = 0; k < raw.length; k++) {
    const start = acc / total;
    acc += raw[k].weight;
    const end = acc / total;
    cues.push({ start, end, pose: raw[k].pose });
  }
  return { cues };
};

export const sampleVisemeTimeline = (timeline: VisemeTimeline, progress01: number): VisemePose => {
  const cues = timeline.cues;
  if (!cues.length) return POSE_CLOSED;
  const p = Math.min(1, Math.max(0, progress01));

  // Binary search active cue
  let lo = 0;
  let hi = cues.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].end < p) lo = mid + 1;
    else hi = mid;
  }
  return cues[lo].pose;
};

// Lightweight text-based viseme hint for browser SpeechSynthesisUtterance (which has no PCM tap).
export const visemeForWord = (word: string): VisemeFrame => {
  const w = word.toLowerCase();
  if (!w) return { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
  if (/^[mbp]/.test(w)) return { energy: 0.45, jawOpen: 0.12, mouthWide: 0.05, mouthRound: 0.05, sibilant: 0.0 };
  if (/[ouwy]/.test(w)) return { energy: 0.78, jawOpen: 0.48, mouthWide: 0.08, mouthRound: 0.92, sibilant: 0.05 };
  if (/[a]/.test(w)) return { energy: 0.88, jawOpen: 0.95, mouthWide: 0.15, mouthRound: 0.10, sibilant: 0.05 };
  if (/[ei]/.test(w)) return { energy: 0.72, jawOpen: 0.56, mouthWide: 0.88, mouthRound: 0.05, sibilant: 0.15 };
  if (/[szfvcx]/.test(w)) return { energy: 0.58, jawOpen: 0.36, mouthWide: 0.72, mouthRound: 0.05, sibilant: 0.85 };
  return { energy: 0.65, jawOpen: 0.55, mouthWide: 0.25, mouthRound: 0.15, sibilant: 0.1 };
};
