import React, { useEffect, useRef, useState } from 'react';
import { getAudioTap, sampleVisemes, VisemeFrame } from '../lib/audioTap';
import { XIcon } from './icons/XIcon';
import { Button } from '@/src/components/ui/button';

export type AvatarPersona = 'mentor' | 'bot' | 'classic';

interface TeacherAvatarProps {
  playing: boolean;
  voiceLabel: string;
  caption?: string;
  useDeviceSpeech: boolean;
  deviceVisemeRef?: React.MutableRefObject<VisemeFrame>;
  onClose: () => void;
}

const PERSONA_KEY = 'listen-avatar-persona';
const PERSONAS: { id: AvatarPersona; label: string }[] = [
  { id: 'mentor', label: 'Mentor' },
  { id: 'bot', label: 'Studio Bot' },
  { id: 'classic', label: 'Classic' },
];

const savedPersona = (): AvatarPersona => {
  try {
    const v = localStorage.getItem(PERSONA_KEY);
    if (v === 'mentor' || v === 'bot' || v === 'classic') return v;
  } catch { /* ignore */ }
  return 'mentor';
};

const readCssRgb = (varName: string, fallback: [number, number, number]): [number, number, number] => {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    const parts = raw.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.every(n => Number.isFinite(n))) {
      return [parts[0] / 255, parts[1] / 255, parts[2] / 255];
    }
  } catch { /* ignore */ }
  return fallback;
};

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Real-time 3D raymarched SDF Teacher Avatar driven by live speech visemes.
const FRAG_SRC = `
precision highp float;
varying vec2 vUv;

uniform vec2 uRes;
uniform float uTime;
uniform vec4 uViseme;   // x: jawOpen, y: mouthWide, z: mouthRound, w: sibilant
uniform float uEnergy;
uniform float uBlink;   // 0 = open, 1 = closed
uniform vec2 uLook;     // -1..1 eye & head look target
uniform vec3 uAccent;
uniform vec3 uBg;
uniform int uPersona;   // 0: mentor, 1: bot, 2: classic

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-4);
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xy) - t.x, p.z);
  return length(q) - t.y;
}

// Returns vec2(distance, materialId)
// matId: 1 = head/skin, 2 = eye sclera/visor, 3 = pupil/glow, 4 = brow/hair, 5 = mouth cavity, 6 = glasses/accent, 7 = shoulders
vec2 mapScene(vec3 p) {
  // Subtle head nod & turn driven by speech energy and cursor gaze
  vec3 q = p;
  float yaw = uLook.x * 0.24 + sin(uTime * 0.9) * 0.04;
  float pitch = uLook.y * 0.14 - uEnergy * 0.08 * sin(uTime * 6.0);
  float roll = sin(uTime * 0.7) * 0.03 + uLook.x * 0.04;
  q.xz *= rot2(yaw);
  q.yz *= rot2(pitch);
  q.xy *= rot2(roll);

  // Shoulders (less head rotation)
  vec3 ps = p - vec3(0.0, -0.96, -0.05);
  float shoulders = sdEllipsoid(ps, vec3(0.72, 0.34, 0.32));
  float neck = sdCapsule(q, vec3(0.0, -0.45, -0.03), vec3(0.0, -0.78, -0.04), 0.145);

  // Sculpted 3D head
  float cranium = sdEllipsoid(q - vec3(0.0, 0.08, 0.0), vec3(0.42, 0.50, 0.44));
  float jawDrop = uViseme.x * 0.065;
  float jaw = sdEllipsoid(q - vec3(0.0, -0.22 - jawDrop, 0.05), vec3(0.31, 0.26, 0.33));
  float head = smin(cranium, jaw, 0.14);

  // Nose bridge
  float nose = sdCapsule(q, vec3(0.0, 0.06, 0.41), vec3(0.0, -0.06, 0.47), 0.042);
  if (uPersona != 1) {
    head = smin(head, nose, 0.055);
  }

  // Ears
  vec3 pe = vec3(abs(q.x), q.y, q.z) - vec3(0.41, 0.02, -0.03);
  float ears = sdEllipsoid(pe, vec3(0.055, 0.11, 0.065));
  head = smin(head, ears, 0.035);
  head = smin(head, neck, 0.07);

  // Articulated 3D mouth cavity (carved into lower face based on visemes)
  float mOpen = 0.012 + uViseme.x * 0.105 + uViseme.w * 0.022;
  float mWide = 0.115 + uViseme.y * 0.055 - uViseme.z * 0.048;
  vec3 pm = q - vec3(0.0, -0.225 - uViseme.x * 0.028, 0.385);
  // Slight friendly smile curve at rest
  pm.y -= (pm.x * pm.x) * (1.2 - uViseme.z * 1.1);
  float mouthCut = sdEllipsoid(pm, vec3(mWide, mOpen, 0.11));
  float headWithMouth = max(head, -mouthCut);

  vec2 res = vec2(headWithMouth, 1.0);

  // Inner mouth cavity
  float mouthInner = sdEllipsoid(pm + vec3(0.0, 0.0, 0.03), vec3(mWide * 0.96, mOpen * 0.94, 0.08));
  if (mouthInner < res.x && mouthCut < 0.01) {
    res = vec2(mouthInner, 5.0);
  }

  // Shoulders
  if (shoulders < res.x) {
    res = vec2(shoulders, 7.0);
  }

  // Eyes (symmetrical)
  vec3 pEye = vec3(abs(q.x), q.y, q.z) - vec3(0.155, 0.10, 0.365);
  float eyeScaleY = max(0.012, 0.068 * (1.0 - uBlink * 0.92));
  float eyeBall = sdEllipsoid(pEye, vec3(0.072, eyeScaleY, 0.055));
  if (eyeBall < res.x) {
    // Check if near pupil center
    vec2 gaze = uLook * 0.024;
    vec3 pPupil = pEye - vec3(gaze.x * sign(q.x), gaze.y, 0.042);
    float dPupil = length(pPupil.xy);
    res = vec2(eyeBall, (dPupil < 0.032 && uBlink < 0.75) ? 3.0 : 2.0);
  }

  // Expressive eyebrows (lift slightly with speech energy)
  float browLift = uEnergy * 0.028;
  vec3 pb = vec3(abs(q.x), q.y - browLift, q.z);
  float brow = sdCapsule(pb, vec3(0.085, 0.215, 0.375), vec3(0.225, 0.202, 0.335), 0.017);
  if (brow < res.x) {
    res = vec2(brow, 4.0);
  }

  // Hair cap (Mentor & Classic) or antenna/halo ring (Studio Bot)
  if (uPersona == 0 || uPersona == 2) {
    float hair = sdEllipsoid(q - vec3(0.0, 0.20, -0.04), vec3(0.435, 0.38, 0.44));
    hair = max(hair, -(q.y - 0.19 - 0.08 * cos(q.x * 5.0)));
    hair = max(hair, -(q.z - 0.22));
    if (hair < res.x) res = vec2(hair, 4.0);
  }
  if (uPersona == 0) {
    // Stylized Mentor glasses
    vec3 pg = vec3(abs(q.x), q.y, q.z) - vec3(0.16, 0.10, 0.425);
    float rim = sdTorus(pg, vec2(0.105, 0.010));
    float bridge = sdCapsule(q, vec3(-0.055, 0.11, 0.425), vec3(0.055, 0.11, 0.425), 0.009);
    float glasses = min(rim, bridge);
    if (glasses < res.x) res = vec2(glasses, 6.0);
  } else if (uPersona == 1) {
    // Studio Bot headset ring
    vec3 ph = vec3(abs(q.x), q.y, q.z) - vec3(0.43, 0.04, -0.01);
    float earCup = sdEllipsoid(ph, vec3(0.045, 0.11, 0.09));
    if (earCup < res.x) res = vec2(earCup, 6.0);
  }

  return res;
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.0025, -0.0025);
  return normalize(
    e.xyy * mapScene(p + e.xyy).x +
    e.yyx * mapScene(p + e.yyx).x +
    e.yxy * mapScene(p + e.yxy).x +
    e.xxx * mapScene(p + e.xxx).x
  );
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);

  // Soft studio backdrop gradient with subtle reactive accent glow
  float rad = length(uv);
  vec3 bg = mix(uBg * 1.15 + uAccent * (0.08 + uEnergy * 0.10), uBg * 0.82, smoothstep(0.1, 0.95, rad));

  vec3 ro = vec3(0.0, -0.04, 1.85);
  vec3 rd = normalize(vec3(uv, -1.65));

  float t = 0.0;
  float mat = -1.0;
  for (int i = 0; i < 64; i++) {
    vec3 p = ro + rd * t;
    vec2 h = mapScene(p);
    if (h.x < 0.002) {
      mat = h.y;
      break;
    }
    t += h.x;
    if (t > 4.0) break;
  }

  vec3 col = bg;
  if (mat > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 v = -rd;

    vec3 keyDir = normalize(vec3(0.55, 0.75, 0.9));
    vec3 fillDir = normalize(vec3(-0.7, 0.25, 0.55));
    float diff = max(dot(n, keyDir), 0.0);
    float fill = max(dot(n, fillDir), 0.0);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 halfVec = normalize(keyDir + v);
    float spec = pow(max(dot(n, halfVec), 0.0), 36.0);

    vec3 baseCol = vec3(0.92, 0.78, 0.68);
    float specAmt = 0.18;

    if (uPersona == 1) {
      // Studio Bot ceramic palette
      baseCol = vec3(0.88, 0.91, 0.96);
      specAmt = 0.45;
    } else if (uPersona == 2) {
      // Classic sculpted marble bust
      baseCol = vec3(0.87, 0.85, 0.81);
      specAmt = 0.22;
    }

    if (mat > 1.5 && mat < 2.5) {
      // Eye sclera / bot lens
      baseCol = uPersona == 1 ? vec3(0.08, 0.11, 0.16) : vec3(0.98, 0.98, 0.99);
      specAmt = 0.65;
    } else if (mat > 2.5 && mat < 3.5) {
      // Pupil / glowing eye
      baseCol = uPersona == 1 ? uAccent * (1.2 + uEnergy * 0.5) : vec3(0.11, 0.16, 0.24);
      specAmt = 0.85;
    } else if (mat > 3.5 && mat < 4.5) {
      // Hair / brows
      baseCol = uPersona == 2 ? vec3(0.76, 0.73, 0.69) : (uPersona == 1 ? uAccent * 0.85 : vec3(0.20, 0.17, 0.16));
      specAmt = 0.12;
    } else if (mat > 4.5 && mat < 5.5) {
      // Mouth cavity
      baseCol = uPersona == 1 ? uAccent * (0.45 + uEnergy * 0.7) : vec3(0.32, 0.12, 0.14);
      specAmt = 0.05;
    } else if (mat > 5.5 && mat < 6.5) {
      // Glasses / headset accent
      baseCol = mix(vec3(0.18, 0.20, 0.24), uAccent, 0.55);
      specAmt = 0.75;
    } else if (mat > 6.5) {
      // Shoulders / studio jacket
      baseCol = uPersona == 2 ? vec3(0.80, 0.78, 0.74) : mix(vec3(0.18, 0.22, 0.28), uAccent, 0.35);
      specAmt = 0.10;
    }

    vec3 lit = baseCol * (0.28 + 0.74 * diff + 0.24 * fill);
    lit += vec3(1.0) * spec * specAmt;
    lit += uAccent * rim * (0.35 + uEnergy * 0.35);

    // Emissive accent boost on Studio Bot eyes/mouth
    if (uPersona == 1 && (mat > 2.5 && mat < 3.5 || mat > 4.5 && mat < 5.5)) {
      lit = max(lit, baseCol * 0.9);
    }

    col = lit;
  }

  // Subtle gamma & vignette
  col = pow(max(col, 0.0), vec3(0.92));
  gl_FragColor = vec4(col, 1.0);
}
`;

const compile = (gl: WebGLRenderingContext, type: number, src: string): WebGLShader => {
  const s = gl.createShader(type);
  if (!s) throw new Error('Shader creation failed');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s) || 'Shader compile error';
    gl.deleteShader(s);
    throw new Error(msg);
  }
  return s;
};

export const TeacherAvatar: React.FC<TeacherAvatarProps> = ({
  playing,
  voiceLabel,
  caption,
  useDeviceSpeech,
  deviceVisemeRef,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [persona, setPersona] = useState<AvatarPersona>(savedPersona);
  const [fallback2d, setFallback2d] = useState(false);

  const propsRef = useRef({ playing, useDeviceSpeech, persona });
  propsRef.current = { playing, useDeviceSpeech, persona };

  const selectPersona = (p: AvatarPersona) => {
    setPersona(p);
    try { localStorage.setItem(PERSONA_KEY, p); } catch { /* ignore */ }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = (canvas.getContext('webgl', { antialias: true, alpha: false })
      || canvas.getContext('experimental-webgl', { antialias: true, alpha: false })) as WebGLRenderingContext | null;
    if (!gl) {
      setFallback2d(true);
      return;
    }

    let alive = true;
    let raf = 0;

    let prog: WebGLProgram;
    let vs: WebGLShader;
    let fs: WebGLShader;
    let vbo: WebGLBuffer | null = null;
    try {
      vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
      fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const p = gl.createProgram();
      if (!p) throw new Error('Program creation failed');
      prog = p;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'Link error');
      }
      gl.useProgram(prog);
      vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    } catch {
      setFallback2d(true);
      return;
    }

    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uViseme = gl.getUniformLocation(prog, 'uViseme');
    const uEnergy = gl.getUniformLocation(prog, 'uEnergy');
    const uBlink = gl.getUniformLocation(prog, 'uBlink');
    const uLook = gl.getUniformLocation(prog, 'uLook');
    const uAccent = gl.getUniformLocation(prog, 'uAccent');
    const uBg = gl.getUniformLocation(prog, 'uBg');
    const uPersona = gl.getUniformLocation(prog, 'uPersona');

    let accent = readCssRgb('--accent', [0.25, 0.78, 0.88]);
    let bg = readCssRgb('--surface', [0.10, 0.12, 0.16]);
    const mo = new MutationObserver(() => {
      accent = readCssRgb('--accent', [0.25, 0.78, 0.88]);
      bg = readCssRgb('--surface', [0.10, 0.12, 0.16]);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });

    const look = { tx: 0, ty: 0, x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      look.tx = Math.max(-1, Math.min(1, (e.clientX - cx) / 380));
      look.ty = Math.max(-1, Math.min(1, (cy - e.clientY) / 380));
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    const smooth: VisemeFrame = { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
    let nextBlink = performance.now() + 2600;
    let blinkVal = 0;
    const t0 = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const frame = (now: number) => {
      if (!alive) return;
      const { playing: isPlaying, useDeviceSpeech: isDevice, persona: curPersona } = propsRef.current;

      let target: VisemeFrame = { energy: 0, jawOpen: 0, mouthWide: 0, mouthRound: 0, sibilant: 0 };
      if (isPlaying) {
        if (isDevice) {
          const dv = deviceVisemeRef?.current;
          const pulse = 0.55 + 0.45 * Math.sin(now * 0.017);
          if (dv && dv.energy > 0.01) {
            target = {
              energy: dv.energy * pulse,
              jawOpen: dv.jawOpen * pulse,
              mouthWide: dv.mouthWide,
              mouthRound: dv.mouthRound,
              sibilant: dv.sibilant,
            };
            dv.energy *= 0.94;
          } else {
            target = { energy: 0.35 * pulse, jawOpen: 0.32 * pulse, mouthWide: 0.25, mouthRound: 0.2, sibilant: 0.1 };
          }
        } else {
          const tap = getAudioTap();
          target = sampleVisemes(tap);
        }
      }

      // Fast attack, smooth release for natural lip sync
      const mixVal = (cur: number, dst: number) => cur + (dst - cur) * (dst > cur ? 0.42 : 0.2);
      smooth.energy = mixVal(smooth.energy, target.energy);
      smooth.jawOpen = mixVal(smooth.jawOpen, target.jawOpen);
      smooth.mouthWide = mixVal(smooth.mouthWide, target.mouthWide);
      smooth.mouthRound = mixVal(smooth.mouthRound, target.mouthRound);
      smooth.sibilant = mixVal(smooth.sibilant, target.sibilant);

      // Natural blinking every 2.5–5.5 seconds
      if (now >= nextBlink) {
        const dt = now - nextBlink;
        if (dt < 140) {
          blinkVal = Math.sin((dt / 140) * Math.PI);
        } else {
          blinkVal = 0;
          nextBlink = now + 2400 + Math.random() * 3200;
        }
      }

      look.x += (look.tx - look.x) * 0.08;
      look.y += (look.ty - look.y) * 0.08;

      resize();
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - t0) * 0.001);
      gl.uniform4f(uViseme, smooth.jawOpen, smooth.mouthWide, smooth.mouthRound, smooth.sibilant);
      gl.uniform1f(uEnergy, smooth.energy);
      gl.uniform1f(uBlink, blinkVal);
      gl.uniform2f(uLook, look.x, look.y);
      gl.uniform3f(uAccent, accent[0], accent[1], accent[2]);
      gl.uniform3f(uBg, bg[0], bg[1], bg[2]);
      gl.uniform1i(uPersona, curPersona === 'bot' ? 1 : curPersona === 'classic' ? 2 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      mo.disconnect();
      window.removeEventListener('pointermove', onPointer);
      if (vbo) gl.deleteBuffer(vbo);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [deviceVisemeRef]);

  return (
    <aside
      aria-label="Teacher avatar"
      className="fixed bottom-16 right-4 z-40 w-64 overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-brand-border/70 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5 font-medium text-brand-text">
          <span className={`h-2 w-2 rounded-full ${playing ? 'animate-pulse bg-brand-accent' : 'bg-brand-text-muted/40'}`} />
          <span className="truncate">{voiceLabel || 'Teacher'}</span>
        </div>
        <div className="flex items-center gap-1">
          {PERSONAS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPersona(p.id)}
              className={`rounded px-1.5 py-0.5 text-[11px] transition ${persona === p.id ? 'bg-brand-accent/20 text-brand-accent font-medium' : 'text-brand-text-muted hover:text-brand-text'}`}
            >
              {p.label}
            </button>
          ))}
          <Button variant="ghost" size="icon" className="text-muted-foreground ml-0.5 p-0.5" type="button" onClick={onClose} aria-label="Hide teacher avatar">
            <XIcon className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="relative h-52 w-full bg-brand-well">
        {fallback2d ? (
          <div className="flex h-full w-full items-center justify-center text-xs text-brand-text-muted">
            3D avatar requires WebGL
          </div>
        ) : (
          <canvas ref={canvasRef} className="h-full w-full block" aria-hidden="true" />
        )}
      </div>

      {caption && (
        <p className="line-clamp-2 border-t border-brand-border/70 px-3 py-2 text-[11px] leading-snug text-brand-text-muted">
          {caption}
        </p>
      )}
    </aside>
  );
};
