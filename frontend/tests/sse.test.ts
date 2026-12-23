import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSseParser, type RawSseFrame } from '../src/lib/sse.ts';

test('createSseParser handles split chunks, CRLF, comments, and multi-line data', () => {
  const frames: RawSseFrame[] = [];
  const parser = createSseParser(f => frames.push(f));

  parser.push(': ping\n\nevent: stat');
  parser.push('us\r\ndata: {"type":"status","phase":"writing","message":"Writing..."}\r\n\r\n');
  parser.push('event: token\ndata: {"type":"token","text":"Hello"}\n\n');
  parser.push('event: done\ndata: line1\ndata: line2');
  parser.flush();

  assert.deepEqual(frames, [
    { event: 'status', data: '{"type":"status","phase":"writing","message":"Writing..."}' },
    { event: 'token', data: '{"type":"token","text":"Hello"}' },
    { event: 'done', data: 'line1\nline2' },
  ]);
});

test('createSseParser defaults unnamed events to message and ignores empty blocks', () => {
  const frames: RawSseFrame[] = [];
  const parser = createSseParser(f => frames.push(f));

  parser.push('\n\n: keepalive\n\ndata: {"ok":true}\n\n');
  parser.flush();

  assert.deepEqual(frames, [{ event: 'message', data: '{"ok":true}' }]);
});
