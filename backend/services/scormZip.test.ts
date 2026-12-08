// Run: docker run --rm -v "$PWD:/r" -w /r/backend node:22-bookworm-slim node -r ts-node/register --test services/scormZip.test.ts
// SCORM packages are unpacked by the reader service (reader/src/paths.rs); the player still checks each requested
// path with the TypeScript copy of the same rules. Both run the same table of cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import * as scormZip from './scormZip';

const cases: { raw: string; out: string | null }[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../../reader/tests/zip-paths.json'), 'utf8'));

test('normalizeZipPath agrees with the reader on every case', () => {
  assert.ok(cases.length >= 30);
  for (const c of cases) assert.equal(scormZip.normalizeZipPath(c.raw), c.out, JSON.stringify(c.raw));
});

test('only the path rules are left here: unpacking is the reader\'s', () => {
  assert.deepEqual(Object.keys(scormZip), ['normalizeZipPath']);
});
