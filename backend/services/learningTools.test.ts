import { test } from 'node:test';
import assert from 'node:assert/strict';
import { curriculum, memoryFields } from './learningTools';

test('an editable outline contains text only and preserves module order', () => {
  assert.deepEqual(curriculum({ title: ' Sky ', ownerId: 'other', chatPersona: 'ignored', modules: [
    { title: ' Two ', description: ' Example ', lessons: ['hidden'], quiz: ['hidden'] }, { title: 'One' },
  ] }), { title: 'Sky', modules: [{ title: 'Two', description: 'Example' }, { title: 'One', description: '' }] });
});
test('invalid outlines fail before starting a job', () => {
  for (const modules of [[], [{}], [{ title: ' ' }], [{ title: 'x', description: 'x'.repeat(2001) }], Array(41).fill({ title: 'x' })]) {
    assert.throws(() => curriculum({ title: 'Test', modules }), { status: 400 });
  }
  assert.throws(() => curriculum(null), { status: 400 });
});
test('memory never accepts an account identifier or a chat transcript', () => {
  const profile = { enabled: false, useProgress: true, notes: '', goal: 'Learn', preferences: 'Show examples' };
  assert.deepEqual(memoryFields({ ...profile, userId: 'another user', messages: ['private'] }), profile);
  assert.throws(() => memoryFields({ ...profile, enabled: 'true' }), { status: 400 });
  assert.throws(() => memoryFields({ ...profile, notes: 'x'.repeat(1501) }), { status: 400 });
});
