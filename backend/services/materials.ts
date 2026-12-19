// A learner's own material (a PDF, Word file, text, pasted notes, or a web/YouTube URL) that a course is built from.
// It is turned into plain text once, on upload, and kept with the course. The course outline is
// planned from it, and each lesson gets the passages that best match that lesson.
import dns from 'dns/promises';
import net from 'net';
import { v4 as uuid } from 'uuid';
import { pool } from './database';
import { readDocx, readPdf, ReaderError } from './reader';
import { CaptionError, fetchCaptions } from './youtube';

const MAX_INLINE_BYTES = 7_000_000; // sent as base64 within the 10 MB request limit; bigger files come in pieces (uploads.ts)
export const MAX_CHARS = 4_000_000; // about 700,000 words, roughly ten long books; MEDIUMTEXT holds it at 4 bytes each

export class MaterialError extends Error { constructor(public status: number, message: string) { super(message); } }
const bad = (m: string) => new MaterialError(400, m);

const clean = (t: string) => t.replace(/\r\n?/g, '\n').replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

export const MAX_PENDING_PER_USER = 20;
export const TOO_MANY_UNUSED = 'You have too many unused uploads right now. Start a course with one or try again later.';

const thousands = (n: number) => n.toLocaleString('en-US');

// Keeps at most MAX_CHARS, ending at a whole page (or a paragraph), and says what was left out.
export const fitText = (text: string, pages?: number): { text: string; note?: string } => {
  if (text.length <= MAX_CHARS) return { text };
  const marks = [...text.matchAll(/^\[Page (\d+)\]$/gm)];
  const rest = 'The rest is too long for one course.';
  if (text.startsWith('[Page ')) {
    // The first mark past the limit starts the first page left out.
    const cut = marks.findIndex((m, i) => i > 0 && (marks[i + 1]?.index ?? text.length) > MAX_CHARS);
    if (cut > 0) return { text: text.slice(0, marks[cut].index).trim(), note: `Kept pages 1 to ${thousands(Number(marks[cut - 1][1]))} of ${thousands(pages ?? Number(marks[marks.length - 1][1]))}. ${rest}` };
  }
  const at = text.lastIndexOf('\n\n', MAX_CHARS);
  const kept = text.slice(0, at > MAX_CHARS / 2 ? at : MAX_CHARS).trim();
  return { text: kept, note: `Kept about the first ${Math.max(1, Math.round((kept.length / text.length) * 100))}%. ${rest}` };
};

// A book's pages as one text, each under a mark of its own. A page that itself has a line like "[Page 7]" must not
// pass for another page, so such a line gets round brackets.
export const joinPages = (pages: string[]): string => pages
  .map((p, i) => (p.trim() ? `[Page ${i + 1}]\n${clean(p).replace(/^\[(Page \d+)\]$/gm, '($1)')}` : ''))
  .filter(Boolean)
  .join('\n\n');

// What an uploaded file says: a PDF's pages, or the text of anything else.
export const readFile = async (name: string, bytes: Buffer, signal?: AbortSignal): Promise<{ text: string } | { pages: string[]; scanned: number[] }> => {
  const ext = name.toLowerCase().split('.').pop();
  // PDF and Word files are read by the reader service, which has limits of its own.
  try {
    if (ext === 'pdf' || bytes.subarray(0, 5).toString() === '%PDF-') return await readPdf(bytes, signal);
    if (ext === 'docx') return { text: await readDocx(bytes, signal) };
  } catch (e) {
    if (e instanceof ReaderError) throw new MaterialError(e.status, e.message);
    throw e;
  }
  if (['txt', 'md', 'markdown', 'text', 'csv'].includes(ext || '')) return { text: bytes.toString('utf8') };
  throw bad('Use a PDF, Word (.docx), text or Markdown file.');
};

// Text ready to keep, or a refusal when there is nearly none.
export const tooLittle = (text: string) => text.replace(/\s+/g, ' ').trim().length < 200;
export const usable = (raw: string, pages?: number): { text: string; note?: string } => {
  const text = clean(raw);
  if (tooLittle(text)) throw bad('There is too little text in that to build a course from.');
  return fitText(text, pages);
};

// Pasted text, or a small file sent with the request (pages opened before files came in pieces still do that).
const readText = async (name: string, data?: string, text?: string): Promise<{ text: string; pages?: number }> => {
  if (typeof text === 'string' && text.trim()) return { text };
  if (typeof data !== 'string' || !data) throw bad('Choose a file or paste some text.');
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length) throw bad('That file is empty.');
  if (bytes.length > MAX_INLINE_BYTES) throw bad('That file is too large to send this way. Refresh the page and try again.');
  const read = await readFile(name, bytes);
  return 'pages' in read ? { text: joinPages(read.pages), pages: read.pages.length } : read;
};

const MAX_URL_BYTES = 2_000_000;
const URL_TIMEOUT_MS = 12_000;

const expandIpv6Groups = (raw: string): number[] | null => {
  const s = raw.toLowerCase().split('%')[0];
  // Handle embedded dotted-quad IPv4 suffix (e.g. ::ffff:127.0.0.1)
  let work = s;
  if (work.includes('.')) {
    const lastColon = work.lastIndexOf(':');
    if (lastColon === -1) return null;
    const v4 = work.slice(lastColon + 1);
    if (!net.isIPv4(v4)) return null;
    const [a, b, c, d] = v4.split('.').map(Number);
    work = `${work.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = work.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (fill < 0 || (halves.length === 1 && left.length !== 8)) return null;
  const parts = [...left, ...Array(fill).fill('0'), ...right];
  if (parts.length !== 8) return null;
  const groups: number[] = [];
  for (const p of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
    groups.push(parseInt(p, 16));
  }
  return groups;
};

const isPrivateIpv4Octets = (a: number, b: number, c: number): boolean =>
  a === 0 ||
  a === 10 ||
  a === 127 ||
  (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b <= 31) ||
  (a === 192 && b === 168) ||
  (a === 192 && b === 0 && c === 0) ||
  (a === 198 && (b === 18 || b === 19)) ||
  (a === 100 && b >= 64 && b <= 127) ||
  a >= 224;

export const isPrivateIp = (ip: string): boolean => {
  const clean = ip.trim().replace(/^\[|\]$/g, '');
  if (net.isIPv4(clean)) {
    const [a, b, c] = clean.split('.').map(Number);
    return isPrivateIpv4Octets(a, b, c);
  }
  const g = expandIpv6Groups(clean);
  if (!g) return true; // fail closed on unparseable IP
  // :: (unspecified) and ::1 (loopback)
  const firstSixZero = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0;
  if (firstSixZero && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true;
  // IPv4-mapped (::ffff:0:0/96), IPv4-compatible (::/96), and SIIT IPv4-translated (::ffff:0:0:0/96)
  if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && ((g[4] === 0 && (g[5] === 0xffff || g[5] === 0)) || (g[4] === 0xffff && g[5] === 0))) {
    const a = (g[6] >> 8) & 0xff, b = g[6] & 0xff, c = (g[7] >> 8) & 0xff;
    return isPrivateIpv4Octets(a, b, c);
  }
  // NAT64 well-known prefix 64:ff9b::/96 and local 64:ff9b:1::/48
  if (g[0] === 0x0064 && g[1] === 0xff9b) return true;
  // 6to4 (2002::/16) and Teredo (2001:0000::/32) tunneling prefixes
  if (g[0] === 0x2002) return true;
  if (g[0] === 0x2001 && g[1] === 0x0000) return true;
  // Discard prefix 100::/64
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;
  // Unique local fc00::/7 (fc00..fdff), link-local fe80::/10, deprecated site-local fec0::/10, multicast ff00::/8
  if ((g[0] & 0xfe00) === 0xfc00) return true;
  if ((g[0] & 0xffc0) === 0xfe80) return true;
  if ((g[0] & 0xffc0) === 0xfec0) return true;
  if ((g[0] & 0xff00) === 0xff00) return true;
  return false;
};

export const assertSafeUrl = async (raw: string): Promise<URL> => {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw bad('Enter a valid http:// or https:// URL.'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw bad('Only http:// and https:// URLs are supported.');
  if (u.username || u.password) throw bad('URLs with embedded credentials are not allowed.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw bad('Private or local network URLs cannot be fetched.');
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw bad('Private or local network URLs cannot be fetched.');
  } else {
    let addrs: { address: string }[];
    try { addrs = await dns.lookup(host, { all: true }); } catch { throw bad('That website could not be reached.'); }
    if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw bad('Private or local network URLs cannot be fetched.');
  }
  return u;
};

const safeFetchText = async (rawUrl: string): Promise<{ text: string; contentType: string; finalUrl: URL }> => {
  let current = await assertSafeUrl(rawUrl);
  for (let hop = 0; hop < 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), URL_TIMEOUT_MS);
    try {
      const res = await fetch(current.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LearningWithAI/1.0)', 'Accept-Language': 'en-US,en;q=0.9' },
      });
      if (res.status >= 300 && res.status < 400) {
        res.body?.cancel().catch(() => undefined);
        const loc = res.headers.get('location');
        if (!loc) throw bad('That URL redirected to an invalid address.');
        current = await assertSafeUrl(new URL(loc, current).toString());
        continue;
      }
      if (!res.ok) throw bad(`Could not load that URL (HTTP ${res.status}).`);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !/^(text\/|application\/(xhtml\+xml|xml|json|rss\+xml|atom\+xml))/.test(contentType)) {
        res.body?.cancel().catch(() => undefined);
        throw bad('That URL points to a binary file rather than a web page. Download it and upload it as a file instead.');
      }
      const reader = res.body?.getReader();
      if (!reader) return { text: await res.text(), contentType, finalUrl: current };
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > MAX_URL_BYTES) { reader.cancel().catch(() => undefined); break; }
          chunks.push(value);
        }
      }
      return { text: Buffer.concat(chunks).toString('utf8'), contentType, finalUrl: current };
    } catch (e: any) {
      if (e instanceof MaterialError) throw e;
      throw bad(e?.name === 'AbortError' ? 'That website took too long to respond.' : 'Could not fetch that URL.');
    } finally {
      clearTimeout(timer);
    }
  }
  throw bad('That URL redirected too many times.');
};

const decodeEntities = (s: string) => s
  .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&#(\d+);/g, (_, n) => { const c = Number(n); return Number.isFinite(c) && c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => { const c = parseInt(h, 16); return Number.isFinite(c) && c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; });

const htmlToText = (html: string): { title: string; text: string } => {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? clean(decodeEntities(titleMatch[1].replace(/<[^>]+>/g, ''))) : '';
  const body = html.replace(/<(script|style|noscript|svg|iframe|template)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const mainMatch = body.match(/<(article|main)[^>]*>([\s\S]*?)<\/\1>/i);
  const primary = mainMatch && mainMatch[2].replace(/<[^>]+>/g, '').trim().length >= 300 ? mainMatch[2] : body.replace(/<(nav|footer|header|aside)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const text = decodeEntities(primary.replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|pre|br)[^>]*>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '));
  return { title, text };
};

const youtubeVideoId = (u: URL): string | null => {
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
  if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (u.pathname === '/watch') return u.searchParams.get('v');
    const m = u.pathname.match(/^\/(shorts|embed|live)\/([^/?]+)/);
    return m ? m[2] : null;
  }
  return null;
};

const fetchUrlMaterial = async (rawUrl: string, language: string): Promise<{ name: string; text: string }> => {
  const u = await assertSafeUrl(rawUrl);
  const ytId = youtubeVideoId(u);
  if (ytId) {
    try {
      const { title, text } = await fetchCaptions(ytId, language);
      return { name: title, text: `${title}\n\n${text}` };
    } catch (e) { throw e instanceof CaptionError ? bad(e.message) : e; }
  }
  const { text: raw, contentType, finalUrl } = await safeFetchText(rawUrl);
  if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
    return { name: finalUrl.hostname + finalUrl.pathname.slice(0, 60), text: raw };
  }
  const parsed = htmlToText(raw);
  return { name: parsed.title || finalUrl.hostname, text: parsed.text };
};

export interface Material { id: string; name: string; chars: number; pages?: number; message?: string }

export const saveMaterial = async (userId: string, body: any): Promise<Material> => {
  // Uploads that never became a course are removed after a day.
  await pool.query('DELETE FROM plan_materials WHERE planId IS NULL AND createdAt < ?', [Date.now() - 86_400_000]);
  const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM plan_materials WHERE userId = ? AND planId IS NULL', [userId]);
  if (Number(n) >= MAX_PENDING_PER_USER) throw new MaterialError(429, TOO_MANY_UNUSED);
  let name = String(body?.name || 'My notes').replace(/[\\/]/g, ' ').trim().slice(0, 200) || 'My notes';
  let rawText: string;
  let pages: number | undefined;
  if (typeof body?.url === 'string' && body.url.trim()) {
    const fetched = await fetchUrlMaterial(body.url.trim(), typeof body.language === 'string' ? body.language.slice(0, 20) : 'en');
    name = (fetched.name || name).replace(/[\\/]/g, ' ').trim().slice(0, 200) || 'Web page';
    rawText = fetched.text;
  } else {
    const read = await readText(name, body?.data, body?.text);
    rawText = read.text;
    pages = read.pages;
  }
  const { text, note } = usable(rawText, pages);
  const id = `mat-${uuid()}`;
  await pool.query('INSERT INTO plan_materials SET ?', [{ id, userId, planId: null, name, text, pages: pages ?? null, message: note ?? null, createdAt: Date.now() }]);
  return { id, name, chars: text.length, ...(pages ? { pages } : {}), ...(note ? { message: note } : {}) };
};

export const ownMaterial = async (id: unknown, userId: string): Promise<{ id: string; name: string; text: string } | null> => {
  if (typeof id !== 'string' || !id) return null;
  const [rows]: any[] = await pool.query('SELECT id, name, text, status FROM plan_materials WHERE id = ? AND userId = ? AND planId IS NULL', [id, userId]);
  if (rows[0]?.status === 'reading') throw new MaterialError(409, 'Your file is still being read. Please wait for it to finish.');
  if (rows[0]?.status !== 'ready') throw bad('That material is no longer available. Please add it again.');
  return rows[0];
};
export const attachMaterial = async (id: string, planId: string) => { await pool.query('UPDATE plan_materials SET planId = ? WHERE id = ? AND planId IS NULL', [planId, id]); };
export const planMaterial = async (planId: string): Promise<{ name: string; text: string } | null> => {
  const [rows]: any[] = await pool.query('SELECT name, text FROM plan_materials WHERE planId = ? LIMIT 1', [planId]);
  return rows[0] ?? null;
};
// Existing uploads store the PDF reader's page markers on lines of their own.
export const indexedPage = (text: string, page: number): string | null => {
  if (!text.startsWith('[Page ')) return null;
  const markers = /^\[Page (\d+)\]$/gm;
  let start: number | undefined;
  for (const marker of text.matchAll(markers)) {
    if (start !== undefined) return text.slice(start, marker.index).trim() || null;
    if (Number(marker[1]) === page) start = marker.index! + marker[0].length;
  }
  return start === undefined ? null : text.slice(start).trim() || null;
};

export const planMaterialName = async (planId: string): Promise<string | null> => {
  const [rows]: any[] = await pool.query('SELECT name FROM plan_materials WHERE planId = ? LIMIT 1', [planId]);
  return rows[0]?.name ?? null;
};

// Passages of about 1,500 characters, split at paragraph breaks. Preserves the active [Page N] marker
// on every chunk so textbook/syllabus PDFs always retain exact page citations during retrieval.
const passages = (text: string): string[] => {
  const out: string[] = [];
  let cur = '';
  let activePage = '';
  const pushChunk = (chunk: string) => {
    const trimmed = chunk.trim();
    if (!trimmed) return;
    out.push(activePage && !/^\[Page \d+\]/.test(trimmed) ? `${activePage}\n${trimmed}` : trimmed);
  };
  for (const para of text.split(/\n\n+/)) {
    const pageHit = para.match(/\[Page \d+\]/g);
    if (cur && cur.length + para.length > 1500) { pushChunk(cur); cur = ''; }
    cur = cur ? `${cur}\n\n${para}` : para;
    if (pageHit?.length) activePage = pageHit[pageHit.length - 1];
    while (cur.length > 2500) { pushChunk(cur.slice(0, 1500)); cur = cur.slice(1500); }
  }
  if (cur.trim()) pushChunk(cur);
  return out;
};

// The whole material if it is short. For planning a course from a longer one: its start (title, contents,
// introduction), then passages spread evenly over the rest.
export const overview = (text: string, max = 120_000): string => {
  if (text.length <= max) return text;
  const ps = passages(text), picked: string[] = [];
  let size = 0, i = 0;
  while (i < ps.length && size + ps[i].length <= 15_000) size += ps[i++].length;
  picked.push(ps.slice(0, i).join('\n\n'));
  const rest = ps.slice(i), each = rest.reduce((n, p) => n + p.length, 0) / rest.length;
  const step = Math.max(1, rest.length / Math.max(1, Math.floor((max - size) / each)));
  for (let at = i; at < ps.length; at += step) {
    const p = ps[Math.floor(at)];
    if (size + p.length > max) break;
    picked.push(p); size += p.length;
  }
  return picked.join('\n\n[...]\n\n');
};

// The passages that best match a lesson, in the material's own order. Simple word scoring:
// rarer words count more, so "photosynthesis" outweighs "process".
const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
export const relevant = (text: string, about: string, max = 24_000): string => {
  const ps = passages(text);
  if (text.length <= max) return text;
  const query = [...new Set(words(about))];
  const df = new Map<string, number>();
  const sets = ps.map(p => new Set(words(p)));
  for (const s of sets) for (const w of query) if (s.has(w)) df.set(w, (df.get(w) ?? 0) + 1);
  const scored = ps.map((p, i) => ({ i, score: query.reduce((n, w) => n + (sets[i].has(w) ? Math.log(1 + ps.length / (df.get(w) ?? 1)) : 0), 0) }));
  const chosen: number[] = [];
  let size = 0;
  for (const { i, score } of scored.sort((a, b) => b.score - a.score)) {
    if (score <= 0 || size + ps[i].length > max) continue;
    chosen.push(i); size += ps[i].length;
  }
  return chosen.sort((a, b) => a - b).map(i => ps[i]).join('\n\n[...]\n\n');
};
