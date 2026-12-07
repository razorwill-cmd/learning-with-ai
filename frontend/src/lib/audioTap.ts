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
      analyser.smoothingTimeConstant = 0.45;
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

// Extract real-time formant-driven viseme weights from the shared Web Audio AnalyserNode.
export const sampleVisemes = (tap: AudioTap | null): VisemeFrame => {
  if (!tap) return { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
  tap.analyser.getByteFrequencyData(tap.freq);
  const sr = tap.ctx.sampleRate || 48000;
  const hzPerBin = sr / tap.analyser.fftSize; // ~187.5 Hz at 48 kHz
  const bin = (hz: number) => Math.round(hz / hzPerBin);

  const low = bandAvg(tap.freq, bin(150), bin(750));      // fundamental + F1 (jaw / round vowels)
  const mid = bandAvg(tap.freq, bin(750), bin(2200));     // F1/F2 open & front vowels
  const highMid = bandAvg(tap.freq, bin(2200), bin(4000));// F2/F3 wide vowels ("ee", "eh")
  const high = bandAvg(tap.freq, bin(4000), bin(8000));   // fricatives ("s", "sh", "f")

  const energy = Math.min(1, (low * 0.45 + mid * 0.4 + highMid * 0.15) * 2.1);
  const jawOpen = Math.min(1, Math.max(0, (low * 0.55 + mid * 0.65) * 1.9 - 0.04));
  const mouthWide = Math.min(1, Math.max(0, (highMid * 1.6 + mid * 0.4 - low * 0.35) * 1.5));
  const mouthRound = Math.min(1, Math.max(0, (low * 1.5 - highMid * 0.9 - high * 0.6) * 1.6));
  const sibilant = Math.min(1, Math.max(0, (high * 2.2 - low * 0.4)));

  return { energy, jawOpen, mouthWide, mouthRound, sibilant };
};

// Lightweight text-based viseme hint for browser SpeechSynthesisUtterance (which has no PCM tap).
export const visemeForWord = (word: string): VisemeFrame => {
  const w = word.toLowerCase();
  if (!w) return { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
  if (/[ouwy]/.test(w)) return { energy: 0.72, jawOpen: 0.52, mouthWide: 0.12, mouthRound: 0.85, sibilant: 0.05 };
  if (/[ei]/.test(w)) return { energy: 0.68, jawOpen: 0.42, mouthWide: 0.85, mouthRound: 0.1, sibilant: 0.15 };
  if (/[szfvcx]/.test(w)) return { energy: 0.55, jawOpen: 0.22, mouthWide: 0.5, mouthRound: 0.1, sibilant: 0.8 };
  if (/[a]/.test(w)) return { energy: 0.82, jawOpen: 0.88, mouthWide: 0.35, mouthRound: 0.25, sibilant: 0.05 };
  return { energy: 0.6, jawOpen: 0.5, mouthWide: 0.3, mouthRound: 0.25, sibilant: 0.1 };
};
