// A YouTube video's captions, through yt-dlp: YouTube gives nothing to a plain request for them. Only captions are
// fetched, never video or sound, and only one track: asking for several is soon refused ("too many requests").
import { execFile } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

export class CaptionError extends Error {}
const NONE = 'That video has no captions. Paste its transcript instead.';
const CLOSED = 'That video is private, removed or age-limited. Paste its transcript instead.';
const KEPT_BACK = "YouTube did not let the app read that video's captions. Try again later, or paste the transcript.";

// Both steps together: the learner is waiting for the answer.
const timeoutMs = () => Number(process.env.YTDLP_TIMEOUT_MS) || 50_000;

const run = (args: string[], cwd: string, signal: AbortSignal): Promise<string> => new Promise((resolve, reject) => {
  execFile(process.env.YTDLP_PATH || '/usr/local/bin/yt-dlp', ['--ignore-config', '--no-cache-dir', '--no-playlist', '--no-warnings', '--js-runtimes', 'node', '--skip-download', ...args], {
    cwd, signal, killSignal: 'SIGKILL', maxBuffer: 50_000_000,
    env: { PATH: process.env.PATH, HOME: cwd, LANG: 'C.UTF-8' }, // none of the app's own settings, which hold secrets
  }, (error, stdout, stderr) => {
    if (!error) return resolve(stdout);
    console.error('[youtube] captions not fetched:', signal.aborted ? 'too slow' : stderr.match(/HTTP Error \d+/)?.[0] || error.code || error.name);
    const closed = /private video|video (is )?unavailable|has been removed|no longer available|members-only|confirm your age|age.restricted/i.test(stderr);
    reject(new CaptionError(closed ? CLOSED : KEPT_BACK));
  });
});

// Written captions in the learner's language or English, then automatic ones in the language spoken, then any written
// ones. Automatic captions are also offered machine-translated into every language: those are never used.
const choose = (video: any, language: string): { code: string; automatic: boolean } | null => {
  const codes = (tracks: unknown) => Object.entries(tracks && typeof tracks === 'object' ? tracks : {})
    .filter(([code, formats]) => /^[\w-]{2,40}$/.test(code) && code !== 'live_chat' && Array.isArray(formats) && formats.some(f => f?.ext === 'json3')).map(([code]) => code);
  const is = (code: string, lang: string) => code.toLowerCase().split('-')[0] === lang;
  const written = codes(video?.subtitles), automatic = codes(video?.automatic_captions);
  const liked = written.find(c => is(c, language)) ?? written.find(c => is(c, 'en'));
  if (liked) return { code: liked, automatic: false };
  const spoken = automatic.find(c => c.endsWith('-orig')) ?? automatic.find(c => c === video?.language);
  if (spoken) return { code: spoken, automatic: true };
  return written[0] ? { code: written[0], automatic: false } : null;
};

const textOf = (json3: string): string => (JSON.parse(json3).events as any[])
  .map(e => (Array.isArray(e?.segs) ? e.segs.map((s: any) => s?.utf8 ?? '').join('') : '').replace(/\s+/g, ' ').trim())
  .filter(Boolean).join('\n');

export const fetchCaptions = async (videoId: string, language: string): Promise<{ title: string; text: string }> => {
  if (!/^[\w-]{11}$/.test(videoId)) throw new CaptionError('That does not look like a link to a YouTube video.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lwa-captions-'));
  const signal = AbortSignal.timeout(timeoutMs());
  try {
    const found = await run(['--dump-single-json', '--', `https://www.youtube.com/watch?v=${videoId}`], dir, signal);
    const video = JSON.parse(found);
    const track = choose(video, language.toLowerCase().split('-')[0]);
    if (!track) throw new CaptionError(NONE);
    // What was just found is used again, so YouTube is asked for the track alone.
    await fs.writeFile(path.join(dir, 'video.json'), found);
    await run(['--load-info-json', 'video.json', track.automatic ? '--write-auto-subs' : '--write-subs', '--sub-langs', track.code, '--sub-format', 'json3', '-o', 'captions'], dir, signal);
    const text = textOf(await fs.readFile(path.join(dir, `captions.${track.code}.json3`), 'utf8'));
    if (!text) throw new CaptionError(KEPT_BACK);
    return { title: String(video.title || '').trim() || `YouTube (${videoId})`, text };
  } catch (e) {
    throw e instanceof CaptionError ? e : new CaptionError(KEPT_BACK);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
};
