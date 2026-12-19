import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'zlib';
import { buildScorm12Package } from './scormExport';
import { LearningPlan } from '../types';

const unpackZip = (buf: Buffer): Map<string, string> => {
  const files = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8);
    const compLen = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const start = offset + 30 + nameLen + extraLen;
    const raw = method === 8 ? zlib.inflateRawSync(buf.subarray(start, start + compLen)) : buf.subarray(start, start + compLen);
    files.set(name, raw.toString('utf8'));
    offset = start + compLen;
  }
  return files;
};

test('SCORM 1.2 export reports incomplete until all items finish and persists suspend_data', () => {
  const plan: LearningPlan = {
    id: 'plan-scorm-test',
    ownerId: 'u1',
    topic: 'Testing',
    title: 'SCORM Course',
    useSources: false,
    autoWrite: false,
    isCollaborative: false,
    collaborators: [],
    modules: [
      {
        id: 'm1',
        title: 'Module 1',
        description: 'Desc',
        lessons: [
          { id: 'l1', title: 'Lesson 1', description: '', concepts: [], completed: false, contentParts: [{ type: 'explanation', content: 'Hello' }] },
          { id: 'l2', title: 'Lesson 2', description: '', concepts: [], completed: false, contentParts: [{ type: 'explanation', content: 'World' }] },
        ],
        quiz: [{ question: '2+2?', options: ['3', '4'], correctOptionIndex: 1, explanation: 'Four' }],
      },
    ],
  };

  const { filename, buffer } = buildScorm12Package(plan);
  assert.equal(filename, 'scorm-course-scorm12.zip');
  const files = unpackZip(buffer);
  assert.ok(files.has('imsmanifest.xml'));
  const scormJs = files.get('scorm.js')!;
  const indexHtml = files.get('index.html')!;

  assert.match(scormJs, /cmi\.suspend_data/);
  assert.match(scormJs, /cmi\.core\.lesson_location/);
  assert.doesNotMatch(scormJs, /status\s*\?\s*'passed'\s*:\s*'completed'/);
  assert.match(indexHtml, /const status = !allDone \? 'incomplete'/);
  assert.match(indexHtml, /window\.LwaScorm\.saveState/);
  assert.match(indexHtml, /window\.LwaScorm\.loadState/);
});
