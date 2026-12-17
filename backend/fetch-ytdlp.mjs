// yt-dlp, put at the path given and checked against the sha256 recorded here. Used while building the image.
// When YouTube changes and captions stop coming, a newer VERSION with its SUM (SHA2-256SUMS on its release page) is
// usually the cure.
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import process from 'node:process';

const VERSION = '2026.12.12';
const SUM = '64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf';
const res = await globalThis.fetch(`https://github.com/yt-dlp/yt-dlp/releases/download/${VERSION}/yt-dlp`);
if (!res.ok) throw new Error(`yt-dlp ${VERSION} could not be downloaded (HTTP ${res.status})`);
const bytes = Buffer.from(await res.arrayBuffer());
if (createHash('sha256').update(bytes).digest('hex') !== SUM) throw new Error(`yt-dlp ${VERSION} does not match its recorded sha256`);
writeFileSync(process.argv[2], bytes);
