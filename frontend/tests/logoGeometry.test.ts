import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backgroundFill, clampCrop, fitCrop, iconRect, panBy, placement, rgbTripletToHex, svgSize } from '../src/lib/logoGeometry.ts';

test('wide image fits inside the square, centred', () => {
  assert.deepEqual(placement({ w: 1200, h: 300 }, fitCrop({ w: 1200, h: 300 }), 512), { x: 0, y: 192, w: 512, h: 128 });
});
test('zoom 2 on a square image doubles it around the centre', () => {
  assert.deepEqual(placement({ w: 400, h: 400 }, { zoom: 2, cx: 200, cy: 200 }, 512), { x: -256, y: -256, w: 1024, h: 1024 });
});
test('clampCrop keeps zoom in 1..4 and the centre on the image', () => {
  const s = { w: 400, h: 300 };
  assert.deepEqual(clampCrop(s, { zoom: 9, cx: -10, cy: 500 }), { zoom: 4, cx: 0, cy: 300 });
  assert.equal(clampCrop(s, { zoom: 0.5, cx: 1, cy: 1 }).zoom, 1);
});
test('panBy moves the image with the pointer', () => {
  assert.equal(panBy({ w: 400, h: 400 }, fitCrop({ w: 400, h: 400 }), 50, 0, 200).cx, 100);
});
test('phone icon inset and colours', () => {
  assert.deepEqual(iconRect(192), { x: 19.2, y: 19.2, w: 153.6, h: 153.6 });
  assert.equal(rgbTripletToHex('9 117 227'), '#0975e3');
  assert.equal(backgroundFill('none', ''), null);
  assert.equal(backgroundFill('white', ''), '#ffffff');
  assert.equal(backgroundFill('accent', '0 113 237'), '#0071ed');
  assert.equal(backgroundFill('#AbCdEf', ''), '#abcdef');
});
test('an SVG with only a viewBox keeps its shape, longest side 1024', () => {
  assert.deepEqual(svgSize('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><path d="M0 0h1"/></svg>'), { w: 1024, h: 256 });
  assert.deepEqual(svgSize("<?xml version='1.0'?>\n<svg viewBox='-5,-5 30,60'>"), { w: 512, h: 1024 });
  assert.equal(svgSize('<svg width="10" height="10"></svg>'), null);
  assert.equal(svgSize('<svg viewBox="0 0 0 10"></svg>'), null);
});
