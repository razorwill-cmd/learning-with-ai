// Run: docker run --rm -v "$PWD/backend:/app" -w /app node:22-bookworm-slim node -r ts-node/register --test services/explainerScene.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromAi, outline, parseStored, SceneStep, toStored } from './explainerScene';

const steps: SceneStep[] = [
  { at: 0, do: 'add', id: 'ax', kind: 'axes', w: 10, h: 6, xmin: -3, xmax: 3, ymin: -1, ymax: 9 },
  { at: 1.5, dur: 2, do: 'add', id: 'g', kind: 'graph', on: 'ax', expr: 'x^2', color: 'amber' },
  { at: 4, do: 'add', id: 't', kind: 'text', text: 'Slope grows', y: 3.5 },
  { at: 6, do: 'move', id: 't', x: 2, y: 1 },
  { at: 7, do: 'fade_out', id: 't' },
];

test('stored scenes round-trip', () => {
  assert.deepEqual(parseStored(toStored(steps)), steps);
});

test('old Python scenes and junk count as not generated', () => {
  assert.equal(parseStored('from manim import *\nclass ExplainerScene(Scene): ...'), null);
  assert.equal(parseStored('{"v":2,"steps":[]}'), null);
  assert.equal(parseStored('{"v":1,"steps":[]}'), null);
  assert.equal(parseStored(''), null);
});

const blank = { at: 0, dur: 0.8, do: 'add', id: 'a', kind: 'none', x: 0, y: 0, x2: 0, y2: 0, w: 0, h: 0, r: 0, size: 0, xmin: 0, xmax: 0, ymin: 0, ymax: 0, text: '', color: 'default', fill: false, on: '', expr: '' };

test('fromAi keeps only the fields each step uses', () => {
  const out = fromAi([
    { ...blank, id: 'c', kind: 'circle', x: 1, r: 2, fill: true, text: 'ignored', expr: 'ignored' },
    { ...blank, id: 'ax', kind: 'axes', w: 8, h: 5, xmin: -2, xmax: 2, ymin: 0, ymax: 4 },
    { ...blank, id: 'g', kind: 'graph', on: 'ax', expr: 'x^2', color: 'amber', x: 3 },
    { ...blank, id: 't', kind: 'text', text: 'Hi', size: 0 },
    { ...blank, at: 2, do: 'move', id: 'c', kind: 'none', x: 3, y: -1, r: 9 },
    { ...blank, at: 3, do: 'recolor', id: 'c', color: 'rose' },
    { ...blank, at: 4, dur: 0, do: 'fade_out', id: 'c', x: 5 },
    'nonsense',
    { ...blank, at: '1' },
  ]);
  assert.deepEqual(out, [
    { at: 0, dur: 0.8, do: 'add', id: 'c', kind: 'circle', x: 1, y: 0, r: 2, fill: true },
    { at: 0, dur: 0.8, do: 'add', id: 'ax', kind: 'axes', x: 0, y: 0, w: 8, h: 5, xmin: -2, xmax: 2, ymin: 0, ymax: 4 },
    { at: 0, dur: 0.8, do: 'add', id: 'g', kind: 'graph', on: 'ax', expr: 'x^2', color: 'amber' },
    { at: 0, dur: 0.8, do: 'add', id: 't', kind: 'text', x: 0, y: 0, text: 'Hi' },
    { at: 2, dur: 0.8, do: 'move', id: 'c', x: 3, y: -1 },
    { at: 3, dur: 0.8, do: 'recolor', id: 'c', color: 'rose' },
    { at: 4, dur: 0, do: 'fade_out', id: 'c' },
  ]);
  assert.equal(fromAi(Array(200).fill({ ...blank, do: 'highlight' })).length, 80);
  assert.deepEqual(fromAi('x' as any), []);
  assert.equal(fromAi([{ ...blank, id: 't', kind: 'text', text: 'two\nlines\there' }])[0].text, 'two lines here');
});

test('outline reads as plain steps for the learner', () => {
  assert.deepEqual(outline(steps), [
    '0:00 Draw axes',
    '0:01 Plot y = x^2',
    '0:04 Write “Slope grows”',
    '0:06 Move the text',
    '0:07 Fade out the text',
  ]);
});
