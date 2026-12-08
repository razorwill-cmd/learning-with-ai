// The uploaded logo, as fixed-size PNGs the admin's browser draws from their crop (see the logo upload spec).
// The server never decodes images: it checks the PNG signature and size, stores the bytes, and serves them.

export const ASSET_SIZES = { logo: 512, 'logo-dark': 512, favicon: 64, 'icon-192': 192, 'icon-512': 512 } as const;
export type AssetName = keyof typeof ASSET_SIZES;
export type IconBackground = 'none' | 'white' | 'accent' | `#${string}`;
export const MAX_ASSET_BYTES = 1048576;

export class AssetError extends Error {
  status = 400;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Width and height from the IHDR chunk, which a PNG must start with; null for anything that isn't a PNG.
export const pngSize = (buf: Buffer): { width: number; height: number } | null => {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE) || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
};

// A data URL or bare base64 PNG of exactly the asset's size, at most 1 MB.
export const decodeAsset = (name: AssetName, value: unknown): Buffer => {
  if (typeof value !== 'string' || !value) throw new AssetError(`The ${name} image is missing.`);
  const buf = Buffer.from(value.replace(/^data:image\/png;base64,/, ''), 'base64');
  if (buf.length > MAX_ASSET_BYTES) throw new AssetError(`The ${name} image is over 1 MB.`);
  const size = pngSize(buf);
  if (!size) throw new AssetError(`The ${name} image isn’t a PNG.`);
  const n = ASSET_SIZES[name];
  if (size.width !== n || size.height !== n) throw new AssetError(`The ${name} image must be ${n}×${n} pixels.`);
  return buf;
};

export const parseIconBackground = (raw: unknown): IconBackground => {
  if (raw === 'none' || raw === 'white' || raw === 'accent') return raw;
  if (typeof raw === 'string' && /^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase() as IconBackground;
  throw new AssetError('Choose a phone icon background: none, white, accent or a colour like #1a2b3c.');
};

// Versioned, so a new upload gets a new address and caches never show the old one.
export const assetUrl = (name: AssetName, version: number): string => `/api/branding/${name}.png?v=${version}`;

// The web app manifest: the install name and the phone icons (the default icon until a logo is uploaded).
export const buildManifest = (appName: string, versions: Partial<Record<AssetName, number>>, bg: IconBackground): Record<string, unknown> => {
  const v192 = versions['icon-192'], v512 = versions['icon-512'];
  const png = (purpose: string) => [
    { src: assetUrl('icon-192', v192!), sizes: '192x192', type: 'image/png', purpose },
    { src: assetUrl('icon-512', v512!), sizes: '512x512', type: 'image/png', purpose },
  ];
  const icons = v192 && v512
    ? [...png('any'), ...(bg === 'none' ? [] : png('maskable'))]
    : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }];
  return {
    name: appName,
    short_name: appName,
    description: 'Self-hosted courses, lessons, quizzes, and spaced review built with AI.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#1e1f22',
    theme_color: '#1e1f22',
    icons,
  };
};
