import { Crop, Size, iconRect, placement, svgSize } from './logoGeometry';

// Reading an uploaded image and drawing the logo and phone icons from the admin's crop, all in the browser.
// The server only ever receives PNGs at fixed sizes; an SVG is drawn through <img>, so its scripts never run.
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';

export interface LoadedImage { image: CanvasImageSource; size: Size }

const UNREADABLE = 'That file isn’t an image this browser can read.';

const imageFromBlob = (blob: Blob): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(UNREADABLE)); };
  img.src = url;
});

// Writes an explicit width and height into the root <svg>, replacing any it had.
const withSize = (text: string, size: Size): string => text.replace(/<svg\b[^>]*>/i, root =>
  root.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '').replace(/^<svg/i, `<svg width="${size.w}" height="${size.h}"`));

export const loadImage = async (file: Blob): Promise<LoadedImage> => {
  if (file.size > MAX_SOURCE_BYTES) throw new Error('That file is over 10 MB.');
  if (file.type === 'image/svg+xml' || /\.svg$/i.test((file as File).name || '')) {
    const text = await file.text();
    const size = svgSize(text);
    const img = await imageFromBlob(new Blob([size ? withSize(text, size) : text], { type: 'image/svg+xml' }));
    const natural = img.naturalWidth && img.naturalHeight ? { w: img.naturalWidth, h: img.naturalHeight } : null;
    return { image: img, size: size || natural || { w: 512, h: 512 } };
  }
  try {
    const bitmap = await createImageBitmap(file);  // a GIF gives its first frame
    return { image: bitmap, size: { w: bitmap.width, h: bitmap.height } };
  } catch {
    const img = await imageFromBlob(file);
    if (!img.naturalWidth || !img.naturalHeight) throw new Error(UNREADABLE);
    return { image: img, size: { w: img.naturalWidth, h: img.naturalHeight } };
  }
};

const canvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
const context = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
};

// The source at full, half, quarter… size, made once per image so dragging the crop stays smooth.
const pyramids = new WeakMap<LoadedImage, { image: CanvasImageSource; w: number }[]>();
const levelFor = (src: LoadedImage, drawnWidth: number): CanvasImageSource => {
  const levels = pyramids.get(src) || [{ image: src.image, w: src.size.w }];
  pyramids.set(src, levels);
  // Halve until the image is at most twice the width it is drawn at: one big jump makes a jagged logo.
  for (;;) {
    const last = levels[levels.length - 1];
    if (last.w <= drawnWidth * 2 || last.w < 2) return last.image;
    const half = canvas(last.w / 2, (last.w / 2) * (src.size.h / src.size.w));
    context(half).drawImage(last.image, 0, 0, half.width, half.height);
    levels.push({ image: half, w: half.width });
  }
};

// The logo: the crop drawn on a transparent size×size square.
export const renderLogo = (src: LoadedImage, c: Crop, size: number): HTMLCanvasElement => {
  const r = placement(src.size, c, size);
  const out = canvas(size, size);
  context(out).drawImage(levelFor(src, r.w), r.x, r.y, r.w, r.h);
  return out;
};

// A phone icon: the background (or none), then the logo at 80%, centred.
export const renderIcon = (logo: HTMLCanvasElement, size: number, fill: string | null): HTMLCanvasElement => {
  const out = canvas(size, size);
  const ctx = context(out);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, size, size);
  }
  const r = iconRect(size);
  ctx.drawImage(logo, r.x, r.y, r.w, r.h);
  return out;
};

// The accent colour as "r g b", from the page's CSS.
export const accentTriplet = (): string => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();

export const toPng = (c: HTMLCanvasElement): string => c.toDataURL('image/png');
