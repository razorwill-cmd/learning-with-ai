import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMercuryNoiseParagraph,
  denoiseTextBlock,
  splitMarkdownBlocks,
} from '../src/lib/diffusion.ts';

test('buildMercuryNoiseParagraph preserves word lengths and spaces', () => {
  const out = buildMercuryNoiseParagraph([4, 7, 2, 5], 3, 1);
  assert.deepEqual(out.split(' ').map(w => w.length), [4, 7, 2, 5]);
});

test('splitMarkdownBlocks splits on blank lines while keeping fenced code blocks intact', () => {
  const md = [
    '## Intro',
    'First paragraph.',
    '',
    '```python',
    'x = 1',
    '',
    'print(x)',
    '```',
    '',
    'Closing paragraph.',
  ].join('\n');

  const blocks = splitMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].text, '## Intro');
  assert.equal(blocks[1].text, 'First paragraph.');
  assert.equal(blocks[2].text, '```python\nx = 1\n\nprint(x)\n```');
  assert.equal(blocks[3].text, 'Closing paragraph.');
});

test('denoiseTextBlock scrambles freshly arrived characters in parallel and locks once duration elapses', () => {
  const text = 'Love it - photography is a fantastic hobby to build a project around.';
  const bornAt = Array.from({ length: text.length }, () => 1000);

  // Immediately at arrival (age 0ms): spaces stay spaces, non-spaces are scrambled, not settled.
  const early = denoiseTextBlock(text, 0, bornAt, 1000, 1, 480);
  assert.equal(early.settled, false);
  assert.equal(early.rendered.length, text.length);
  assert.notEqual(early.rendered, text);
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ') assert.equal(early.rendered[i], ' ');
  }

  // Midway through (age 280ms): some real characters peek through while others still scramble.
  const mid = denoiseTextBlock(text, 0, bornAt, 1280, 5, 480);
  assert.equal(mid.settled, false);
  let matching = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ' ' && mid.rendered[i] === text[i]) matching++;
  }
  assert.ok(matching > 5 && matching < text.replace(/ /g, '').length);

  // After duration (age >= 480ms): 100% resolved and settled.
  const done = denoiseTextBlock(text, 0, bornAt, 1500, 9, 480);
  assert.equal(done.settled, true);
  assert.equal(done.rendered, text);
});

test('denoiseTextBlock strips hidden HTML source comments cleanly', () => {
  const text = 'Key fact.\n<!-- sources: 1, 2 -->';
  const bornAt = Array.from({ length: text.length }, () => 0);
  const res = denoiseTextBlock(text, 0, bornAt, 1000, 1, 480);
  assert.equal(res.settled, true);
  assert.equal(res.rendered, 'Key fact.');
});

test('splitMarkdownBlocks drops redundant leading H1 title while keeping subsequent headings and paragraphs', () => {
  const md = '# Redundant Title\n\n## Core Idea\nFirst explanation.\n\nSecond paragraph.';
  const blocks = splitMarkdownBlocks(md);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].text, '## Core Idea');
  assert.equal(blocks[1].text, 'First explanation.');
  assert.equal(blocks[2].text, 'Second paragraph.');
  for (const b of blocks) {
    assert.equal(md.slice(b.start, b.end), b.text);
  }
});

test('splitMarkdownBlocks handles CRLF line endings with exact offsets and fenced code blocks', () => {
  const md = [
    '# Title',
    '',
    '## Section One',
    'Line one.',
    '',
    '```python',
    '# comment inside fence',
    '## fake heading inside fence',
    'print("ok")',
    '```',
    '',
    'After fence.',
  ].join('\r\n');

  const blocks = splitMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].text, '## Section One');
  assert.equal(blocks[1].text, 'Line one.');
  assert.match(blocks[2].text, /## fake heading inside fence/);
  assert.equal(blocks[3].text, 'After fence.');
  // Offsets remain aligned with the original markdown string so bornAt indices stay accurate.
  for (const b of blocks) {
    assert.equal(md.slice(b.start, b.end), b.text);
  }
});
