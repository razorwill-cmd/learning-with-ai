import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { Spinner } from '@/src/components/ui/spinner';
import { Slider } from '@/src/components/ui/slider';

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

interface DepthViewerProps {
  imageUrl: string;
  depthUrl: string;
  alt: string;
  onClose: () => void;
}

const VERT_SRC = `
attribute vec2 aPos;
attribute vec2 aUv;
uniform sampler2D uDepth;
uniform float uRelief;
uniform float uAspect;
uniform vec2 uRot;
uniform float uZoom;
varying vec2 vUv;
varying float vDepth;

void main() {
  vUv = aUv;
  float d = texture2D(uDepth, aUv).r;
  vDepth = d;
  // Place image quad in 3D space with depth displacement along +Z (brighter = closer)
  vec3 p = vec3(aPos.x * uAspect, aPos.y, (d - 0.5) * uRelief);

  // Rotate around Y (yaw) then X (pitch)
  float cy = cos(uRot.x), sy = sin(uRot.x);
  float cx = cos(uRot.y), sx = sin(uRot.y);
  vec3 r1 = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  vec3 r2 = vec3(r1.x, r1.y * cx - r1.z * sx, r1.y * sx + r1.z * cx);

  // Simple perspective projection
  float camZ = 2.6 / uZoom;
  float z = camZ - r2.z;
  float fov = 1.65;
  gl_Position = vec4(r2.x * fov / uAspect, r2.y * fov, (r2.z * 0.25), max(0.25, z));
}
`;

const FRAG_SRC = `
precision mediump float;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform int uMode;
varying vec2 vUv;
varying float vDepth;

vec3 turboPalette(float t) {
  vec3 c0 = vec3(0.18, 0.08, 0.35);
  vec3 c1 = vec3(0.13, 0.56, 0.78);
  vec3 c2 = vec3(0.32, 0.85, 0.52);
  vec3 c3 = vec3(0.98, 0.82, 0.22);
  vec3 c4 = vec3(0.92, 0.25, 0.18);
  if (t < 0.25) return mix(c0, c1, t * 4.0);
  if (t < 0.50) return mix(c1, c2, (t - 0.25) * 4.0);
  if (t < 0.75) return mix(c2, c3, (t - 0.50) * 4.0);
  return mix(c3, c4, (t - 0.75) * 4.0);
}

void main() {
  vec4 col = texture2D(uColor, vUv);
  if (uMode == 1) {
    gl_FragColor = vec4(turboPalette(vDepth), 1.0);
    return;
  }
  // Subtle depth-based ambient occlusion & rim highlight so relief reads cleanly
  float shade = 0.90 + 0.14 * vDepth;
  gl_FragColor = vec4(col.rgb * shade, col.a);
}
`;

const compile = (gl: WebGLRenderingContext, type: number, src: string): WebGLShader => {
  const s = gl.createShader(type);
  if (!s) throw new Error('Could not create shader');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s) || 'Shader compile error';
    gl.deleteShader(s);
    throw new Error(msg);
  }
  return s;
};

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = src;
  });

const makeTexture = (gl: WebGLRenderingContext, img: HTMLImageElement, unit: number): WebGLTexture => {
  const tex = gl.createTexture();
  if (!tex) throw new Error('Could not create texture');
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  return tex;
};

// Interactive 3D relief viewer driven by Depth Anything V2 grayscale depth maps.
export const DepthViewer: React.FC<DepthViewerProps> = ({ imageUrl, depthUrl, alt, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [relief, setRelief] = useState(0.45);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(() => !prefersReducedMotion());

  const stateRef = useRef({
    rotX: 0,
    rotY: 0,
    targetX: 0,
    targetY: 0,
    zoom: 1,
    dragging: false,
    lastX: 0,
    lastY: 0,
    relief: 0.45,
    mode: 0,
    autoOrbit: !prefersReducedMotion(),
  });

  useEffect(() => { stateRef.current.relief = relief; }, [relief]);
  useEffect(() => { stateRef.current.mode = showHeatmap ? 1 : 0; }, [showHeatmap]);
  useEffect(() => { stateRef.current.autoOrbit = autoOrbit; }, [autoOrbit]);

  useEffect(() => {
    let alive = true;
    let raf = 0;
    let cleanup: (() => void) | null = null;

    setLoading(true);
    setError('');

    (async () => {
      try {
        const [colorImg, depthImg] = await Promise.all([loadImage(imageUrl), loadImage(depthUrl)]);
        if (!alive) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const gl = (canvas.getContext('webgl', { antialias: true, alpha: true })
          || canvas.getContext('experimental-webgl', { antialias: true, alpha: true })) as WebGLRenderingContext | null;
        if (!gl) throw new Error('WebGL is not available in this browser.');

        // Build subdivided grid mesh (120x120 = 14,400 vertices, fits 16-bit Uint16Array indices cleanly)
        const N = 120;
        const verts = new Float32Array((N + 1) * (N + 1) * 4);
        let vi = 0;
        for (let y = 0; y <= N; y++) {
          const v = y / N;
          const py = v * 2 - 1;
          for (let x = 0; x <= N; x++) {
            const u = x / N;
            verts[vi++] = u * 2 - 1;
            verts[vi++] = py;
            verts[vi++] = u;
            verts[vi++] = v;
          }
        }
        const indices = new Uint16Array(N * N * 6);
        let ii = 0;
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            const a = y * (N + 1) + x;
            const b = a + 1;
            const c = a + (N + 1);
            const d = c + 1;
            indices[ii++] = a; indices[ii++] = b; indices[ii++] = c;
            indices[ii++] = b; indices[ii++] = d; indices[ii++] = c;
          }
        }

        const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        const prog = gl.createProgram();
        if (!prog) throw new Error('Could not create WebGL program');
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(prog) || 'Program link error');
        }
        gl.useProgram(prog);

        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

        const ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

        const aPos = gl.getAttribLocation(prog, 'aPos');
        const aUv = gl.getAttribLocation(prog, 'aUv');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

        const colorTex = makeTexture(gl, colorImg, 0);
        const depthTex = makeTexture(gl, depthImg, 1);

        const uColor = gl.getUniformLocation(prog, 'uColor');
        const uDepth = gl.getUniformLocation(prog, 'uDepth');
        const uRelief = gl.getUniformLocation(prog, 'uRelief');
        const uAspect = gl.getUniformLocation(prog, 'uAspect');
        const uRot = gl.getUniformLocation(prog, 'uRot');
        const uZoom = gl.getUniformLocation(prog, 'uZoom');
        const uMode = gl.getUniformLocation(prog, 'uMode');

        gl.uniform1i(uColor, 0);
        gl.uniform1i(uDepth, 1);
        gl.enable(gl.DEPTH_TEST);

        const aspect = Math.max(0.4, Math.min(2.4, colorImg.naturalWidth / Math.max(1, colorImg.naturalHeight)));
        const resize = () => {
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const w = Math.max(1, Math.round(rect.width * dpr));
          const h = Math.max(1, Math.round(rect.height * dpr));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          gl.viewport(0, 0, canvas.width, canvas.height);
        };
        resize();
        window.addEventListener('resize', resize);

        const t0 = performance.now();
        const render = (now: number) => {
          if (!alive) return;
          const st = stateRef.current;
          const t = (now - t0) * 0.001;
          const idleX = st.autoOrbit && !st.dragging ? Math.sin(t * 0.75) * 0.24 : 0;
          const idleY = st.autoOrbit && !st.dragging ? Math.cos(t * 0.55) * 0.10 : 0;
          st.rotX += (st.targetX + idleX - st.rotX) * 0.1;
          st.rotY += (st.targetY + idleY - st.rotY) * 0.1;

          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.uniform1f(uRelief, st.relief);
          gl.uniform1f(uAspect, aspect);
          gl.uniform2f(uRot, st.rotX, st.rotY);
          gl.uniform1f(uZoom, st.zoom);
          gl.uniform1i(uMode, st.mode);
          gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
          raf = requestAnimationFrame(render);
        };

        setLoading(false);
        raf = requestAnimationFrame(render);

        cleanup = () => {
          window.removeEventListener('resize', resize);
          cancelAnimationFrame(raf);
          gl.deleteTexture(colorTex);
          gl.deleteTexture(depthTex);
          gl.deleteBuffer(vbo);
          gl.deleteBuffer(ibo);
          gl.deleteProgram(prog);
          gl.deleteShader(vs);
          gl.deleteShader(fs);
        };
      } catch (e: any) {
        if (alive) {
          setError(e?.message || 'Could not start 3D depth view.');
          setLoading(false);
        }
      }
    })();

    return () => {
      alive = false;
      cleanup?.();
    };
  }, [imageUrl, depthUrl]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    stateRef.current.dragging = true;
    stateRef.current.lastX = e.clientX;
    stateRef.current.lastY = e.clientY;
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.targetX = Math.max(-0.75, Math.min(0.75, st.targetX + dx * 0.006));
    st.targetY = Math.max(-0.55, Math.min(0.55, st.targetY + dy * 0.006));
  };
  const onPointerUp = () => { stateRef.current.dragging = false; };
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const st = stateRef.current;
    st.zoom = Math.max(0.75, Math.min(1.9, st.zoom - e.deltaY * 0.0008));
  };
  const resetView = () => {
    const st = stateRef.current;
    st.targetX = 0;
    st.targetY = 0;
    st.zoom = 1;
  };

  return (
    <div className="relative bg-brand-well">
      <div className="relative flex h-[380px] sm:h-[460px] w-full items-center justify-center overflow-hidden">
        <canvas
          ref={canvasRef}
          aria-label={`Interactive 3D view of ${alt}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        />
        {loading && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-brand-well/80 text-sm text-brand-text-muted">
            <Spinner className="size-5 text-brand-accent" />
            <span className="shimmer">Building 3D depth map…</span>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-brand-well/95 p-6 text-center text-sm text-brand-text-muted">
            <p>{error}</p>
            <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={onClose}>
              Back to 2D image
            </Button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border bg-brand-surface px-4 py-2.5 text-xs text-brand-text-muted">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span id="depth-relief" aria-hidden="true">Depth</span>
            <Slider min={0.1} max={0.95} step={0.05} value={[relief]} onValueChange={([v]) => setRelief(v)} aria-label="Depth" className="w-24" />
          </div>
          <button
            type="button"
            onClick={() => setShowHeatmap(v => !v)}
            className={`rounded-md border px-2.5 py-1 transition ${showHeatmap ? 'border-brand-accent bg-brand-accent/15 text-brand-text' : 'border-brand-border hover:text-brand-text'}`}
          >
            {showHeatmap ? '3D Photo' : 'Depth Map'}
          </button>
          <button
            type="button"
            onClick={() => setAutoOrbit(v => !v)}
            className={`rounded-md border px-2.5 py-1 transition ${autoOrbit ? 'border-brand-accent bg-brand-accent/15 text-brand-text' : 'border-brand-border hover:text-brand-text'}`}
          >
            {autoOrbit ? 'Motion: On' : 'Motion: Off'}
          </button>
          <button type="button" onClick={resetView} className="rounded-md border border-brand-border px-2.5 py-1 hover:text-brand-text">
            Reset
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline">Drag to tilt · Scroll to zoom</span>
          <Button variant="outline" className="px-2.5 py-1 text-xs" type="button" onClick={onClose}>
            2D View
          </Button>
        </div>
      </div>
    </div>
  );
};
