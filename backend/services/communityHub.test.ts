import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { mentions } from './communityHub';
import { endEventStreams, trackEventStream } from './userEvents';

test('public mentions are unique and ignore code, quotes and email addresses', () => {
  assert.deepEqual(mentions('Hi @River.Moon, @river.moon and (@test_1) @Sky-walk.\n> @quoted\nme@domain.com `@inline`\n```\n@code\n```'), ['river.moon', 'test_1', 'sky-walk']);
  assert.deepEqual(mentions('@a @' + 'x'.repeat(33)), []);
  assert.equal(mentions(Array.from({length:20}, (_,i) => '@name' + i).join(' ')).length, 12);
});

test('shutdown ends open event streams once and leaves already closed streams alone', () => {
  class FakeResponse extends EventEmitter {
    writableEnded = false;
    calls = 0;
    end() { this.writableEnded = true; this.calls++; this.emit('close'); }
  }
  const closed = new FakeResponse(), open = new FakeResponse();
  for (const r of [closed, open]) assert.ok(trackEventStream(r as unknown as Response));
  closed.emit('close');
  endEventStreams();
  endEventStreams();
  assert.equal(closed.calls, 0);
  assert.equal(open.calls, 1);
});
