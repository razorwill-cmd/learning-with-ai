import React, { useEffect, useRef } from 'react';
import { Crop, MAX_ZOOM, MIN_ZOOM, clampCrop, fitCrop, panBy } from '../../lib/logoGeometry';
import { LoadedImage, renderLogo } from '../../lib/logoImage';

const FRAME = 220;  // CSS pixels
const CHECKER: React.CSSProperties = {
  backgroundImage: 'conic-gradient(rgb(var(--text) / .08) 25%, transparent 0 50%, rgb(var(--text) / .08) 0 75%, transparent 0)',
  backgroundSize: '16px 16px',
};
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };

// A square crop frame: drag to move the image, the slider or +/− to zoom, arrow keys to nudge. The dashed circle
// is the part a round phone icon mask keeps.
export const LogoCropper: React.FC<{ source: LoadedImage; crop: Crop; onChange: (c: Crop) => void; label: string }> = ({ source, crop, onChange, label }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cropRef = useRef(crop);  // the latest crop, so several moves between renders add up
  cropRef.current = crop;
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const px = Math.round(FRAME * (window.devicePixelRatio || 1));
    c.width = px;
    c.height = px;
    c.getContext('2d')!.drawImage(renderLogo(source, crop, px), 0, 0);
  }, [source, crop]);

  const set = (next: Crop) => {
    cropRef.current = next;
    onChange(next);
  };
  const zoomTo = (zoom: number) => set(clampCrop(source.size, { ...cropRef.current, zoom }));

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (step) set(panBy(source.size, cropRef.current, step[0], step[1], FRAME));
    else if (e.key === '+' || e.key === '=') zoomTo(cropRef.current.zoom + 0.1);
    else if (e.key === '-' || e.key === '_') zoomTo(cropRef.current.zoom - 0.1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="w-[220px]">
      <div
        tabIndex={0}
        role="application"
        aria-label={`${label} crop: arrow keys move, plus and minus zoom`}
        onKeyDown={onKeyDown}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={e => {
          const from = drag.current;
          if (!from) return;
          drag.current = { x: e.clientX, y: e.clientY };
          set(panBy(source.size, cropRef.current, e.clientX - from.x, e.clientY - from.y, FRAME));
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        className="relative h-[220px] w-[220px] cursor-grab touch-none overflow-hidden rounded-[10px] border border-brand-border focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold-text/40 active:cursor-grabbing"
        style={CHECKER}
      >
        <canvas ref={canvasRef} className="h-full w-full" />
        <div className="pointer-events-none absolute inset-[10%] rounded-full border border-dashed border-brand-text/40" />
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="text-xs text-brand-text-muted">Zoom</span>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={e => zoomTo(Number(e.target.value))}
          aria-label={`${label} zoom`}
          className="min-w-0 flex-1 accent-brand-gold"
        />
        <button type="button" onClick={() => set(fitCrop(source.size))} className="btn-quiet px-2.5 py-1 text-xs">Fit</button>
      </div>
    </div>
  );
};
