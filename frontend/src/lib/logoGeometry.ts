// Crop and icon maths for the logo upload. Pure: no imports and no DOM, so node can test it as is.

// The phone icon's background: none (transparent), white, the accent colour, or a custom #rrggbb.
export type IconBackground = 'none' | 'white' | 'accent' | `#${string}`;

export interface Size { w: number; h: number }
// zoom 1 fits the whole image in the square; (cx, cy) is the image point at the square's centre, in source pixels.
export interface Crop { zoom: number; cx: number; cy: number }
export interface Rect { x: number; y: number; w: number; h: number }

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const ICON_INSET = 0.8;  // phone icons draw the logo at 80%, centred, so round masks don't cut it

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export const fitCrop = (src: Size): Crop => ({ zoom: 1, cx: src.w / 2, cy: src.h / 2 });

export const clampCrop = (src: Size, c: Crop): Crop => ({
  zoom: clamp(c.zoom, MIN_ZOOM, MAX_ZOOM),
  cx: clamp(c.cx, 0, src.w),
  cy: clamp(c.cy, 0, src.h),
});

// Where the whole source image lands in a size×size square (multiply before dividing, so whole numbers stay whole).
export const placement = (src: Size, c: Crop, size: number): Rect => {
  const m = Math.max(src.w, src.h);
  return {
    x: size / 2 - (c.cx * c.zoom * size) / m,
    y: size / 2 - (c.cy * c.zoom * size) / m,
    w: (src.w * c.zoom * size) / m,
    h: (src.h * c.zoom * size) / m,
  };
};

// Dragging by (dx, dy) screen pixels in a frame-pixel-wide square moves the image with the pointer.
export const panBy = (src: Size, c: Crop, dx: number, dy: number, frame: number): Crop => {
  const m = Math.max(src.w, src.h);
  return clampCrop(src, { ...c, cx: c.cx - (dx * m) / (c.zoom * frame), cy: c.cy - (dy * m) / (c.zoom * frame) });
};

const micro = (n: number) => Math.round(n * 1e6) / 1e6;
export const iconRect = (size: number): Rect => {
  const w = micro(size * ICON_INSET), x = micro((size - w) / 2);
  return { x, y: x, w, h: w };
};

// "9 117 227" (a CSS colour variable) → "#0975e3".
export const rgbTripletToHex = (triplet: string): string =>
  '#' + triplet.trim().split(/[\s,]+/).slice(0, 3).map(n => clamp(Math.round(Number(n) || 0), 0, 255).toString(16).padStart(2, '0')).join('');

// The colour drawn behind a phone icon, or null for a transparent one. "accent" is baked in at save.
export const backgroundFill = (bg: IconBackground, accentTriplet: string): string | null =>
  bg === 'none' ? null : bg === 'white' ? '#ffffff' : bg === 'accent' ? rgbTripletToHex(accentTriplet) : bg.toLowerCase();

// An SVG's shape from its viewBox, longest side 1024; null when it has none. An SVG with only a viewBox has no
// size of its own, so browsers disagree about drawing it: the loader writes this size into it.
export const svgSize = (text: string): Size | null => {
  const root = /<svg\b[^>]*>/i.exec(text)?.[0] || '';
  const vb = /\sviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(root);
  const nums = (vb?.[1] ?? vb?.[2] ?? '').trim().split(/[\s,]+/).map(Number);
  const [w, h] = nums.slice(2);
  if (nums.length !== 4 || !(w > 0) || !(h > 0)) return null;
  const k = 1024 / Math.max(w, h);
  return { w: Math.round(w * k), h: Math.round(h * k) };
};
