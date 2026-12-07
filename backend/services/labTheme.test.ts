// Run: docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/labTheme.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themeLabHtml } from './labTheme';

const lab = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="background:#141518">x</body></html>';

test('light theme flips the dark lab to light colours', () => {
  const out = themeLabHtml(lab, 'light');
  assert.match(out, /<head><style id="lwa-theme">[^<]*filter:invert\(1\) hue-rotate\(180deg\)/);
  assert.match(out, /<body style="background:#141518">x<\/body>/);
});

test('dark theme leaves the colours alone but still fills the frame', () => {
  const out = themeLabHtml(lab, 'dark');
  assert.doesNotMatch(out, /invert/);
  assert.match(out, /<style id="lwa-theme">[^<]*min-height:100%/);
});

test('a lab with no head still gets the style', () => {
  const out = themeLabHtml('<div>bare</div>', 'light');
  assert.match(out, /^<style id="lwa-theme">[^<]*invert[^<]*<\/style><div>bare<\/div>$/);
});
