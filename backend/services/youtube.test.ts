import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { CaptionError, fetchCaptions } from './youtube';

// A stand-in for yt-dlp: first asked what a video has, then for one track of it. It notes how it was called.
const dir = path.join(os.tmpdir(), `lwa-youtube-test-${process.pid}`);
const program = path.join(dir, 'yt-dlp');
const ID = 'aircAruvnKk';
const setUp = async (video: unknown, { stderr = '', hang = false, track = 'x' as unknown } = {}) => {
  await fs.mkdir(dir, { recursive: true });
  await fs.rm(`${program}.log`, { force: true });
  await fs.writeFile(program, `#!/usr/bin/env node
const fs = require('fs'), a = process.argv.slice(2), at = k => a[a.indexOf(k) + 1];
fs.appendFileSync(${JSON.stringify(`${program}.log`)}, JSON.stringify({ a, cwd: process.cwd(), secret: process.env.SECRET_FOR_TEST || null }) + '\\n');
if (${hang}) setTimeout(() => {}, 60000);
else if (${JSON.stringify(stderr)}) { console.error(${JSON.stringify(stderr)}); process.exit(1); }
else if (a.includes('--dump-single-json')) process.stdout.write(${JSON.stringify(JSON.stringify(video))});
else fs.writeFileSync(at('-o') + '.' + at('--sub-langs') + '.json3', ${JSON.stringify(typeof track === 'string' && track !== 'x' ? track : '')} || JSON.stringify({ events: [{ id: 1 }, { segs: [{ utf8: 'All of ' }, { utf8: at('--sub-langs') }] }, { segs: [{ utf8: '\\n' }] }, { segs: [{ utf8: 'two\\nlines' }] }] }));
`, { mode: 0o755 });
};
const calls = async () => (await fs.readFile(`${program}.log`, 'utf8')).trim().split('\n').map(l => JSON.parse(l) as { a: string[]; cwd: string; secret: string | null });
beforeEach(() => { process.env.YTDLP_PATH = program; delete process.env.YTDLP_TIMEOUT_MS; });
after(() => fs.rm(dir, { recursive: true, force: true }));
const track = [{ ext: 'json3' }];
const refused = (message: RegExp) => (e: unknown) => e instanceof CaptionError && message.test(e.message);

test('the captions come as lines of text under the video\'s title', async () => {
  await setUp({ title: 'Neural networks', subtitles: { en: track }, automatic_captions: {} });
  assert.deepEqual(await fetchCaptions(ID, 'en'), { title: 'Neural networks', text: 'All of en\ntwo lines' });
});

test('one track only: written before automatic, the learner\'s language before English, never a machine translation', async () => {
  const pick = async (subtitles: unknown, automatic_captions: unknown, lang: string, language?: string) => {
    await setUp({ title: 't', language, subtitles, automatic_captions });
    const { text } = await fetchCaptions(ID, lang);
    assert.equal((await calls()).length, 2);
    return text.split('\n')[0].replace('All of ', '');
  };
  assert.equal(await pick({ en: track, es: track }, {}, 'es'), 'es');
  assert.equal(await pick({ 'en-GB': track, fr: track }, {}, 'es'), 'en-GB');
  assert.equal(await pick({ ja: track, live_chat: track }, {}, 'es'), 'ja');
  assert.equal(await pick({ ja: track }, { 'en-orig': track, en: track, es: track }, 'es'), 'en-orig'); // spoken in English
  assert.equal(await pick({}, { es: track, 'de-orig': track, en: track }, 'es'), 'de-orig'); // es is translated
  assert.equal(await pick({}, { en: track, fr: track }, 'fr', 'en'), 'en');
});

test('each way it can fail has its own words', async () => {
  await setUp({ title: 't', subtitles: { live_chat: track }, automatic_captions: {} });
  await assert.rejects(fetchCaptions(ID, 'en'), refused(/^That video has no captions\. Paste its transcript instead\.$/));
  for (const stderr of ['ERROR: [youtube] x: Private video. Sign in if you\'ve been granted access', 'ERROR: [youtube] x: Video unavailable', 'ERROR: [youtube] x: This video is unavailable', 'ERROR: [youtube] x: Sign in to confirm your age.']) {
    await setUp({}, { stderr });
    await assert.rejects(fetchCaptions(ID, 'en'), refused(/^That video is private, removed or age-limited\. Paste its transcript instead\.$/), stderr);
  }
  const kept = refused(/^YouTube did not let the app read that video's captions\. Try again later, or paste the transcript\.$/);
  for (const stderr of ['ERROR: HTTP Error 429: Too Many Requests', 'ERROR: [youtube] x: Sign in to confirm you’re not a bot']) {
    await setUp({}, { stderr });
    await assert.rejects(fetchCaptions(ID, 'en'), kept, stderr);
  }
  await setUp({ title: 't', subtitles: { en: track } }, { track: 'not json' });
  await assert.rejects(fetchCaptions(ID, 'en'), kept);
  process.env.YTDLP_PATH = path.join(dir, 'missing');
  await assert.rejects(fetchCaptions(ID, 'en'), kept);
});

test('a slow one is stopped', async () => {
  await setUp({}, { hang: true });
  process.env.YTDLP_TIMEOUT_MS = '400';
  const t = Date.now();
  await assert.rejects(fetchCaptions(ID, 'en'), refused(/Try again later/));
  assert.ok(Date.now() - t < 3000);
});

test('only a real video id gets as far as the program, which gets none of the app\'s secrets and leaves nothing behind', async () => {
  await setUp({ title: 't', subtitles: { en: track } });
  for (const id of ['../x', '--exec=ls', '', 'aircAruvnKk&list=1', 'a'.repeat(12)]) await assert.rejects(fetchCaptions(id, 'en'), refused(/link/));
  await assert.rejects(fs.access(`${program}.log`));
  process.env.SECRET_FOR_TEST = 'x';
  await fetchCaptions(ID, 'en');
  for (const c of await calls()) {
    assert.equal(c.secret, null);
    assert.ok(c.a.includes('--ignore-config') && c.a.includes('--skip-download'));
    await assert.rejects(fs.access(c.cwd));
  }
});
