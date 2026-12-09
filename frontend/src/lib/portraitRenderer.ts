// GPU-accelerated photorealistic portrait morphing renderer (WebGL1 + Canvas2D fallback).
// Uses anatomically anchored lower-jaw & mouth-corner UV warp fields so transitions across
// closed, half-open, wide "ee/s", conversational talk, wide "ah", and rounded "oh/oo" stay
// razor-sharp with zero double-lip or double-chin ghosting.

export interface PortraitLandmarks {
  mx: number;        // normalized mouth center X (0..1)
  my: number;        // normalized lip parting line Y (0..1)
  mw: number;        // normalized mouth half-width (0..1)
  jawDrop: number;   // normalized vertical drop of lower lip from idle -> talk
  roundDrop: number; // normalized vertical drop of lower lip from idle -> round
  chinY: number;     // normalized chin bottom Y in idle
  neckY: number;     // normalized neck/collar cutoff Y where warp reaches 0
  eyeCx: number;     // normalized eye ellipse center X
  eyeCy: number;     // normalized eye ellipse center Y
  eyeRx: number;     // normalized eye ellipse half-width
  eyeRy: number;     // normalized eye ellipse half-height
}

export interface PortraitSourceImages {
  idle: HTMLImageElement;
  talk: HTMLImageElement | null;
  round: HTMLImageElement | null;
  blink: HTMLImageElement | null;
  width: number;
  height: number;
}

export interface PortraitRenderParams {
  open: number;       // 0..1.38 (0=closed, 1=talk, >1=wide "ah")
  round: number;      // 0..1.25 (1="oh", >1=tight "oo/w")
  wide: number;       // -0.15..1.0 horizontal corner stretch ("ee/s")
  blink: number;      // 0..1 eyelid blink
  offsetX: number;    // canvas px horizontal shift (parallax)
  offsetY: number;    // canvas px vertical shift (breathing + nod + parallax)
  tilt: number;       // radians subtle head tilt
  scale: number;      // subtle breathing scale
  overscan: number;   // cover-fit overscan (1.0 or 1.055)
  rimRgb: [number, number, number]; // 0..1 RGB accent color
  rimAlpha: number;   // 0..0.14 subtle speaking rim light
}

export interface PortraitRenderer {
  setSource(images: PortraitSourceImages, landmarks: PortraitLandmarks): void;
  render(params: PortraitRenderParams): void;
  dispose(): void;
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vScreen;
void main() {
  vScreen = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec2 vScreen;

uniform sampler2D uIdle;
uniform sampler2D uTalk;
uniform sampler2D uRound;
uniform sampler2D uBlink;

uniform vec2 uCanvasSize;
uniform vec2 uDrawSize;
uniform vec2 uOffset;
uniform float uTilt;
uniform float uScale;

uniform vec4 uMouth;   // mx, my, mw, jawDrop
uniform vec4 uJaw;     // roundDrop, chinY, neckY, hasTalkRoundMask (unused)
uniform vec4 uEye;     // eyeCx, eyeCy, eyeRx, eyeRy
uniform vec4 uLip;     // open, round, wide, blink
uniform vec4 uAccent;  // r, g, b, rimAlpha

void main() {
  // Top-down canvas pixel coordinates (matches HTMLImageElement texture layout)
  vec2 s = vec2(vScreen.x, 1.0 - vScreen.y);
  vec2 p = s * uCanvasSize;

  // Inverse cover-fit + living portrait transform (translate, rotate, scale)
  vec2 rel = p - (uCanvasSize * 0.5 + uOffset);
  float cs = cos(-uTilt);
  float sn = sin(-uTilt);
  vec2 rot = vec2(rel.x * cs - rel.y * sn, rel.x * sn + rel.y * cs) / max(0.001, uScale);
  vec2 uv = rot / max(vec2(1.0), uDrawSize) + 0.5;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    gl_FragColor = vec4(0.047, 0.059, 0.078, 1.0);
    return;
  }

  vec3 col = texture2D(uIdle, uv).rgb;

  float openAmt = uLip.x;
  float roundAmt = uLip.y;
  float wideAmt = uLip.z;
  float blinkAmt = uLip.w;

  // 1. Anatomically aligned jaw + lip warp-morph (only computed inside mouth/chin ellipse)
  if (openAmt > 0.002 || roundAmt > 0.002) {
    float mx = uMouth.x;
    float my = uMouth.y;
    float mw = uMouth.z;
    float jawDrop = uMouth.w;
    float roundDrop = uJaw.x;
    float chinY = uJaw.y;
    float neckY = uJaw.z;

    float dx = uv.x - mx;
    float mxN = dx / (mw * 2.15);
    float myN = (uv.y - (my + 0.048)) / 0.125;
    float mask = 1.0 - smoothstep(0.50, 1.0, mxN * mxN + myN * myN);

    if (mask > 0.001) {
      // Smooth lower-jaw + chin vertical warp weight: 0 above lip line, tapers to 0 before collar
      float vTop = smoothstep(my - 0.004, my + 0.016, uv.y);
      float vChin = 1.0 - 0.32 * smoothstep(my + 0.025, chinY, uv.y);
      float vNeck = 1.0 - smoothstep(chinY - 0.008, neckY, uv.y);
      float hx = dx / (mw * 1.95);
      float hw = exp(-hx * hx);
      float jw = vTop * vChin * vNeck * hw;

      // Mouth-corner localized horizontal warp for "ee/s" stretch and "oh/oo" pucker
      float dyCorner = (uv.y - (my + 0.008)) / 0.032;
      float vCorner = exp(-dyCorner * dyCorner);
      float cxNorm = dx / (mw * 1.35);
      float cornerX = (dx / mw) * exp(-cxNorm * cxNorm) * vCorner;

      float tOpen = clamp(openAmt, 0.0, 1.0);
      float extraAh = max(0.0, openAmt - 1.0);
      float tRound = clamp(roundAmt, 0.0, 1.0);
      float extraOo = max(0.0, roundAmt - 1.0);

      // Mutually normalized weights so we never triple-stack unaligned layers
      float sSum = tOpen + tRound;
      float wTalk = sSum > 1.0 ? (tOpen / sSum) : tOpen;
      float wRnd = sSum > 1.0 ? (tRound / sSum) : tRound;
      float wIdle = sSum > 1.0 ? 0.0 : (1.0 - sSum);

      float targetY = (wTalk * jawDrop + wRnd * roundDrop) * jw;
      float targetX = (wRnd * -0.008 + extraOo * -0.007 + wideAmt * 0.007) * cornerX;

      vec3 acc = vec3(0.0);

      if (wIdle > 0.001) {
        acc += texture2D(uIdle, clamp(uv - vec2(targetX, targetY), 0.0, 1.0)).rgb * wIdle;
      }

      if (wTalk > 0.001) {
        // Extra wide-"ah" jaw drop starts just below upper teeth so upper teeth never stretch
        float ahV = smoothstep(my + 0.012, my + 0.030, uv.y) * vChin * vNeck * hw;
        float tyTalk = targetY - jawDrop * jw + (extraAh * jawDrop * 0.72) * ahV;
        vec3 tCol = texture2D(uTalk, clamp(uv - vec2(targetX, tyTalk), 0.0, 1.0)).rgb;

        if (extraAh > 0.02) {
          float lum = dot(tCol, vec3(0.299, 0.587, 0.114));
          float cavY = smoothstep(my + 0.006, my + 0.016, uv.y) * (1.0 - smoothstep(my + 0.026, my + 0.044, uv.y));
          float cavXNorm = dx / (mw * 0.65);
          float cavX = exp(-(cavXNorm * cavXNorm));
          float dark = 1.0 - extraAh * 0.22 * cavY * cavX * (1.0 - smoothstep(0.20, 0.45, lum));
          tCol *= dark;
        }
        acc += tCol * wTalk;
      }

      if (wRnd > 0.001) {
        float tyRnd = targetY - roundDrop * jw;
        float txRnd = targetX + 0.008 * cornerX;
        acc += texture2D(uRound, clamp(uv - vec2(txRnd, tyRnd), 0.0, 1.0)).rgb * wRnd;
      }

      col = mix(col, acc, mask);
    }
  }

  // 2. Independent natural eyelid blink inside calibrated eye ellipse
  if (blinkAmt > 0.005) {
    vec2 e = (uv - uEye.xy) / max(vec2(0.001), uEye.zw);
    float eyeMask = 1.0 - smoothstep(0.40, 1.0, dot(e, e));
    if (eyeMask > 0.001) {
      vec3 blinkCol = texture2D(uBlink, uv).rgb;
      col = mix(col, blinkCol, clamp(blinkAmt, 0.0, 1.0) * eyeMask);
    }
  }

  // 3. Subtle audio-reactive studio rim light (screen blend on bottom-right)
  if (uAccent.a > 0.001) {
    vec2 d = (s - vec2(0.82, 0.88)) * vec2(1.0, uCanvasSize.y / max(1.0, uCanvasSize.x));
    float dist = length(d);
    float glow = (1.0 - smoothstep(0.05, 0.72, dist)) * uAccent.a;
    col = 1.0 - (1.0 - col) * (1.0 - uAccent.rgb * glow);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

const compileShader = (gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null => {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
};

const createTexture = (gl: WebGLRenderingContext): WebGLTexture | null => {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
};

const uploadImage = (gl: WebGLRenderingContext, tex: WebGLTexture, img: HTMLImageElement) => {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
};

class WebGLPortraitRenderer implements PortraitRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private buf: WebGLBuffer;
  private texIdle: WebGLTexture;
  private texTalk: WebGLTexture;
  private texRound: WebGLTexture;
  private texBlink: WebGLTexture;
  private uniforms: Record<string, WebGLUniformLocation | null>;
  private imgW = 720;
  private imgH = 540;
  private ready = false;
  private lost = false;
  private onContextLost: (e: Event) => void;

  constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.canvas = canvas;
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) throw new Error('WebGL shader compile failed');

    const prog = gl.createProgram();
    if (!prog) throw new Error('WebGL program creation failed');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      throw new Error('WebGL program link failed');
    }
    this.program = prog;

    const buf = gl.createBuffer();
    if (!buf) throw new Error('WebGL buffer failed');
    this.buf = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const tIdle = createTexture(gl);
    const tTalk = createTexture(gl);
    const tRound = createTexture(gl);
    const tBlink = createTexture(gl);
    if (!tIdle || !tTalk || !tRound || !tBlink) throw new Error('WebGL texture failed');
    this.texIdle = tIdle;
    this.texTalk = tTalk;
    this.texRound = tRound;
    this.texBlink = tBlink;

    gl.useProgram(prog);
    const posLoc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const names = [
      'uIdle', 'uTalk', 'uRound', 'uBlink',
      'uCanvasSize', 'uDrawSize', 'uOffset', 'uTilt', 'uScale',
      'uMouth', 'uJaw', 'uEye', 'uLip', 'uAccent',
    ];
    this.uniforms = {};
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(prog, name);
    }
    gl.uniform1i(this.uniforms.uIdle, 0);
    gl.uniform1i(this.uniforms.uTalk, 1);
    gl.uniform1i(this.uniforms.uRound, 2);
    gl.uniform1i(this.uniforms.uBlink, 3);

    this.onContextLost = (e: Event) => {
      e.preventDefault();
      this.lost = true;
    };
    canvas.addEventListener('webglcontextlost', this.onContextLost);
  }

  setSource(images: PortraitSourceImages, landmarks: PortraitLandmarks): void {
    if (this.lost) return;
    const gl = this.gl;
    this.imgW = images.width || 720;
    this.imgH = images.height || 540;

    gl.useProgram(this.program);
    uploadImage(gl, this.texIdle, images.idle);
    uploadImage(gl, this.texTalk, images.talk || images.idle);
    uploadImage(gl, this.texRound, images.round || images.idle);
    uploadImage(gl, this.texBlink, images.blink || images.idle);

    gl.uniform4f(this.uniforms.uMouth, landmarks.mx, landmarks.my, landmarks.mw, landmarks.jawDrop);
    gl.uniform4f(this.uniforms.uJaw, landmarks.roundDrop, landmarks.chinY, landmarks.neckY, 0);
    gl.uniform4f(this.uniforms.uEye, landmarks.eyeCx, landmarks.eyeCy, landmarks.eyeRx, landmarks.eyeRy);
    this.ready = true;
  }

  render(params: PortraitRenderParams): void {
    if (!this.ready || this.lost) return;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (cw <= 0 || ch <= 0) return;

    const gl = this.gl;
    gl.viewport(0, 0, cw, ch);
    gl.useProgram(this.program);

    const imgAspect = this.imgW / this.imgH;
    let drawW = cw * params.overscan;
    let drawH = drawW / imgAspect;
    if (drawH < ch * params.overscan) {
      drawH = ch * params.overscan;
      drawW = drawH * imgAspect;
    }

    gl.uniform2f(this.uniforms.uCanvasSize, cw, ch);
    gl.uniform2f(this.uniforms.uDrawSize, drawW, drawH);
    gl.uniform2f(this.uniforms.uOffset, params.offsetX, params.offsetY);
    gl.uniform1f(this.uniforms.uTilt, params.tilt);
    gl.uniform1f(this.uniforms.uScale, params.scale);
    gl.uniform4f(this.uniforms.uLip, params.open, params.round, params.wide, params.blink);
    gl.uniform4f(
      this.uniforms.uAccent,
      params.rimRgb[0],
      params.rimRgb[1],
      params.rimRgb[2],
      params.rimAlpha,
    );

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texIdle);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texTalk);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.texRound);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.texBlink);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    const gl = this.gl;
    gl.deleteTexture(this.texIdle);
    gl.deleteTexture(this.texTalk);
    gl.deleteTexture(this.texRound);
    gl.deleteTexture(this.texBlink);
    gl.deleteBuffer(this.buf);
    gl.deleteProgram(this.program);
  }
}

// Clean Canvas 2D fallback if WebGL is unavailable: draws at most ONE crisp mouth layer
// (never triple-stacks idle + talk + round and never shifts layers vertically).
const buildMasked2DLayer = (
  img: HTMLImageElement,
  cxNorm: number,
  cyNorm: number,
  rxNorm: number,
  ryNorm: number,
): HTMLCanvasElement => {
  const w = img.naturalWidth || 720;
  const h = img.naturalHeight || 540;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.drawImage(img, 0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';
  const cx = cxNorm * w;
  const cy = cyNorm * h;
  const rx = rxNorm * w;
  const ry = ryNorm * h;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.50, 0, 0, rx);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.74, 'rgba(0,0,0,0.95)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return c;
};

class Canvas2DPortraitRenderer implements PortraitRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private idle: HTMLImageElement | null = null;
  private talkLayer: HTMLCanvasElement | null = null;
  private roundLayer: HTMLCanvasElement | null = null;
  private blinkLayer: HTMLCanvasElement | null = null;
  private imgW = 720;
  private imgH = 540;

  constructor(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
    this.canvas = canvas;
    this.ctx = ctx;
  }

  setSource(images: PortraitSourceImages, lm: PortraitLandmarks): void {
    this.idle = images.idle;
    this.imgW = images.width || 720;
    this.imgH = images.height || 540;
    const mCy = lm.my + 0.048;
    const mRx = lm.mw * 2.15;
    const mRy = 0.125;
    this.talkLayer = images.talk ? buildMasked2DLayer(images.talk, lm.mx, mCy, mRx, mRy) : null;
    this.roundLayer = images.round ? buildMasked2DLayer(images.round, lm.mx, mCy, mRx, mRy) : null;
    this.blinkLayer = images.blink ? buildMasked2DLayer(images.blink, lm.eyeCx, lm.eyeCy, lm.eyeRx, lm.eyeRy) : null;
  }

  render(params: PortraitRenderParams): void {
    if (!this.idle) return;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (cw <= 0 || ch <= 0) return;

    const ctx = this.ctx;
    const imgAspect = this.imgW / this.imgH;
    let drawW = cw * params.overscan;
    let drawH = drawW / imgAspect;
    if (drawH < ch * params.overscan) {
      drawH = ch * params.overscan;
      drawW = drawH * imgAspect;
    }

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0c0f14';
    ctx.fillRect(0, 0, cw, ch);

    ctx.translate(cw * 0.5 + params.offsetX, ch * 0.5 + params.offsetY);
    ctx.rotate(params.tilt);
    ctx.scale(params.scale, params.scale);

    const ox = -drawW * 0.5;
    const oy = -drawH * 0.5;
    ctx.globalAlpha = 1;
    ctx.drawImage(this.idle, ox, oy, drawW, drawH);

    // Draw ONLY the dominant mouth shape with crisp S-curve opacity to avoid ghosting.
    const dominantRound = params.round >= params.open;
    const rawLevel = Math.min(1, dominantRound ? params.round : params.open);
    const crispAlpha = rawLevel < 0.18 ? 0 : Math.min(1, (rawLevel - 0.18) / 0.55);
    const activeLayer = dominantRound ? this.roundLayer : this.talkLayer;
    if (activeLayer && crispAlpha > 0.01) {
      ctx.globalAlpha = crispAlpha;
      ctx.drawImage(activeLayer, ox, oy, drawW, drawH);
    }

    if (this.blinkLayer && params.blink > 0.01) {
      ctx.globalAlpha = Math.min(1, params.blink);
      ctx.drawImage(this.blinkLayer, ox, oy, drawW, drawH);
    }
    ctx.restore();

    if (params.rimAlpha > 0.001) {
      ctx.save();
      const glow = ctx.createRadialGradient(cw * 0.82, ch * 0.88, cw * 0.05, cw * 0.82, ch * 0.88, cw * 0.72);
      const r = Math.round(params.rimRgb[0] * 255);
      const g = Math.round(params.rimRgb[1] * 255);
      const b = Math.round(params.rimRgb[2] * 255);
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${params.rimAlpha.toFixed(3)})`);
      glow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    }
  }

  dispose(): void {
    this.idle = null;
    this.talkLayer = null;
    this.roundLayer = null;
    this.blinkLayer = null;
  }
}

export const createPortraitRenderer = (canvas: HTMLCanvasElement): PortraitRenderer | null => {
  try {
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });
    if (gl) {
      return new WebGLPortraitRenderer(canvas, gl);
    }
  } catch {
    // Fall back cleanly to 2D canvas below.
  }
  const ctx2d = canvas.getContext('2d', { alpha: false });
  return ctx2d ? new Canvas2DPortraitRenderer(canvas, ctx2d) : null;
};
