// Run: docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/brandAssets.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AssetError, MAX_ASSET_BYTES, assetUrl, buildManifest, decodeAsset, parseIconBackground, pngSize } from './brandAssets';

// Signature + IHDR header only: all the server reads.
const png = (w: number, h: number, pad = 0) => {
  const b = Buffer.alloc(33 + pad);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
};
const b64 = (b: Buffer) => 'data:image/png;base64,' + b.toString('base64');

test('pngSize reads the IHDR size and refuses anything else', () => {
  assert.deepEqual(pngSize(png(512, 512)), { width: 512, height: 512 });
  assert.equal(pngSize(Buffer.from('GIF89a................................')), null);
  assert.equal(pngSize(png(512, 512).subarray(0, 20)), null);
});

test('decodeAsset takes data URLs or bare base64 of the exact size', () => {
  assert.equal(decodeAsset('icon-192', b64(png(192, 192))).length, 33);
  assert.equal(decodeAsset('favicon', png(64, 64).toString('base64')).length, 33);
  assert.throws(() => decodeAsset('icon-192', b64(png(64, 64))), (e: unknown) => e instanceof AssetError && /192×192/.test(e.message));
  assert.throws(() => decodeAsset('logo', b64(Buffer.from('GIF89a'))), /isn’t a PNG/);
  assert.throws(() => decodeAsset('logo', b64(png(512, 512, MAX_ASSET_BYTES))), /over 1 MB/);
  assert.throws(() => decodeAsset('logo', undefined), /missing/);
});

test('parseIconBackground', () => {
  assert.equal(parseIconBackground('white'), 'white');
  assert.equal(parseIconBackground('#AbCdEf'), '#abcdef');
  assert.throws(() => parseIconBackground('purple'), AssetError);
  assert.throws(() => parseIconBackground('#abc'), AssetError);
});

test('buildManifest: default icon without a logo, versioned PNGs with one', () => {
  const plain = buildManifest('MindWick', {}, 'white') as any;
  assert.equal(plain.name, 'MindWick'); assert.equal(plain.short_name, 'MindWick'); assert.equal(plain.display, 'standalone');
  assert.deepEqual(plain.icons, [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]);
  const v = { 'icon-192': 5, 'icon-512': 6 };
  const branded = buildManifest('MindWick', v, 'white') as any;
  assert.deepEqual(branded.icons.map((i: any) => `${i.src} ${i.sizes} ${i.purpose}`), [
    `${assetUrl('icon-192', 5)} 192x192 any`, `${assetUrl('icon-512', 6)} 512x512 any`,
    `${assetUrl('icon-192', 5)} 192x192 maskable`, `${assetUrl('icon-512', 6)} 512x512 maskable`,
  ]);
  assert.equal((buildManifest('MindWick', v, 'none') as any).icons.length, 2);
});
