// A learner's own material (a PDF, Word file, text, pasted notes, or a web/YouTube URL) that a course is built from.
// It is turned into plain text once, on upload, and kept with the course. The course outline is
// planned from it, and each lesson gets the passages that best match that lesson.
import dns from 'dns/promises';
import net from 'net';
import { v4 as uuid } from 'uuid';
import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';
import { pool } from './database';

export const MAX_FILE_BYTES = 7_000_000; // sent as base64 within the 10 MB request limit
const MAX_CHARS = 400_000; // about 100,000 words, roughly a 300-page book

export class MaterialError extends Error { constructor(public status: number, message: string) { super(message); } }
const bad = (m: string) => new MaterialError(400, m);

const clean = (t: string) => t.replace(/\r\n?/g, '\n').replace(/[ \t\f\v]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const MAX_DOCX_UNCOMPRESSED = 25_000_000;
const MAX_DOCX_ENTRIES = 2000;
const MAX_PDF_PAGES = 1000;
const MAX_PENDING_PER_USER = 20;

// Inspect ZIP Central Directory uncompressed sizes before passing a .docx buffer to mammoth.
const checkDocxZip = (buf: Buffer) => {
  if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) throw bad('That Word file could not be read.');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw bad('That Word file could not be read.');
  const entries = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entries > MAX_DOCX_ENTRIES || cdOffset + cdSize > buf.length) throw bad('That Word file is too large or damaged.');
  let pos = cdOffset, total = 0;
  for (let i = 0; i < entries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) throw bad('That Word file could not be read.');
    const uncomp = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    if (uncomp === 0xffffffff) throw bad('That Word file is too large.');
    total += uncomp;
    if (total > MAX_DOCX_UNCOMPRESSED) throw bad('That Word file expands to too much data. Try a smaller document.');
    pos += 46 + nameLen + extraLen + commentLen;
  }
};

// Plain text from an uploaded file, or pasted text.
const readText = async (name: string, data?: string, text?: string): Promise<{ text: string; pages?: number }> => {
  if (typeof text === 'string' && text.trim()) return { text };
  if (typeof data !== 'string' || !data) throw bad('Choose a file or paste some text.');
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length) throw bad('That file is empty.');
  if (bytes.length > MAX_FILE_BYTES) throw bad('That file is too large. The limit is 7 MB.');
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'pdf' || bytes.subarray(0, 5).toString() === '%PDF-') {
    let pdf: any = null;
    try {
      pdf = await getDocumentProxy(new Uint8Array(bytes));
      if (typeof pdf?.numPages === 'number' && pdf.numPages > MAX_PDF_PAGES) throw bad(`That PDF has too many pages (limit is ${MAX_PDF_PAGES}).`);
      const { text: pages } = await extractText(pdf, { mergePages: false });
      const pageList = pages as string[];
      const tagged = pageList
        .map((p, idx) => (p && p.trim() ? `[Page ${idx + 1}]\n${p.trim()}` : ''))
        .filter(Boolean)
        .join('\n\n');
      return { text: tagged, pages: pageList.length };
    } catch (e) {
      if (e instanceof MaterialError) throw e;
      throw bad('That PDF could not be read. It may be protected or damaged.');
    } finally {
      await pdf?.destroy?.().catch(() => undefined);
    }
  }
  if (ext === 'docx') {
    checkDocxZip(bytes);
    try { return { text: (await mammoth.extractRawText({ buffer: bytes })).value }; } catch { throw bad('That Word file could not be read.'); }
  }
  if (['txt', 'md', 'markdown', 'text', 'csv'].includes(ext || '')) return { text: bytes.toString('utf8') };
  throw bad('Use a PDF, Word (.docx), text or Markdown file.');
};

const MAX_URL_BYTES = 2_000_000;
const URL_TIMEOUT_MS = 12_000;

const isPrivateIp = (ip: string): boolean => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const low = ip.toLowerCase();
  if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80') || low.startsWith('ff')) return true;
  if (low.startsWith('::ffff:')) return isPrivateIp(low.slice(7));
  return false;
};

const assertSafeUrl = async (raw: string): Promise<URL> => {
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
        const loc = res.headers.get('location');
        if (!loc) throw bad('That URL redirected to an invalid address.');
        current = await assertSafeUrl(new URL(loc, current).toString());
        continue;
      }
      if (!res.ok) throw bad(`Could not load that URL (HTTP ${res.status}).`);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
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

const fetchUrlMaterial = async (rawUrl: string): Promise<{ name: string; text: string }> => {
  const u = await assertSafeUrl(rawUrl);
  const ytId = youtubeVideoId(u);
  if (ytId) {
    const { text: html } = await safeFetchText(`https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}`);
    const title = clean(decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s*-\s*YouTube\s*$/i, ''))) || `YouTube (${ytId})`;
    const tracksMatch = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"/);
    if (tracksMatch) {
      try {
        const tracks: any[] = JSON.parse(tracksMatch[1]);
        const track = tracks.find(t => /^en/i.test(t?.languageCode || '') && !t?.kind) || tracks.find(t => /^en/i.test(t?.languageCode || '')) || tracks[0];
        if (track?.baseUrl) {
          const cap = await safeFetchText(String(track.baseUrl));
          const lines = [...cap.text.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi)].map(m => clean(decodeEntities(m[1]))).filter(Boolean);
          if (lines.length) return { name: title, text: `${title}\n\n${lines.join('\n')}` };
        }
      } catch { /* fall through */ }
    }
    throw bad('That YouTube video does not have captions available. Paste the transcript instead.');
  }
  const { text: raw, contentType, finalUrl } = await safeFetchText(rawUrl);
  if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
    return { name: finalUrl.hostname + finalUrl.pathname.slice(0, 60), text: raw };
  }
  const parsed = htmlToText(raw);
  return { name: parsed.title || finalUrl.hostname, text: parsed.text };
};

export interface Material { id: string; name: string; chars: number; pages?: number }

export const saveMaterial = async (userId: string, body: any): Promise<Material> => {
  // Uploads that never became a course are removed after a day.
  await pool.query('DELETE FROM plan_materials WHERE planId IS NULL AND createdAt < ?', [Date.now() - 86_400_000]);
  const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM plan_materials WHERE userId = ? AND planId IS NULL', [userId]);
  if (Number(n) >= MAX_PENDING_PER_USER) throw new MaterialError(429, 'You have too many unused uploads right now. Start a course with one or try again later.');
  let name = String(body?.name || 'My notes').replace(/[\\/]/g, ' ').trim().slice(0, 200) || 'My notes';
  let rawText: string;
  let pages: number | undefined;
  if (typeof body?.url === 'string' && body.url.trim()) {
    const fetched = await fetchUrlMaterial(body.url.trim());
    name = (fetched.name || name).replace(/[\\/]/g, ' ').trim().slice(0, 200) || 'Web page';
    rawText = fetched.text;
  } else {
    const read = await readText(name, body?.data, body?.text);
    rawText = read.text;
    pages = read.pages;
  }
  const text = clean(rawText);
  if (text.length < 200) throw bad('There is too little text in that to build a course from. Scanned pages without real text cannot be read.');
  const kept = text.slice(0, MAX_CHARS);
  const id = `mat-${uuid()}`;
  await pool.query('INSERT INTO plan_materials SET ?', [{ id, userId, planId: null, name, text: kept, createdAt: Date.now() }]);
  return pages ? { id, name, chars: kept.length, pages } : { id, name, chars: kept.length };
};

export const ownMaterial = async (id: unknown, userId: string): Promise<{ id: string; name: string; text: string } | null> => {
  if (typeof id !== 'string' || !id) return null;
  const [rows]: any[] = await pool.query('SELECT id, name, text FROM plan_materials WHERE id = ? AND userId = ? AND planId IS NULL', [id, userId]);
  if (!rows.length) throw bad('That material is no longer available. Please add it again.');
  return rows[0];
};
export const attachMaterial = async (id: string, planId: string) => { await pool.query('UPDATE plan_materials SET planId = ? WHERE id = ? AND planId IS NULL', [planId, id]); };
export const planMaterial = async (planId: string): Promise<{ name: string; text: string } | null> => {
  const [rows]: any[] = await pool.query('SELECT name, text FROM plan_materials WHERE planId = ? LIMIT 1', [planId]);
  return rows[0] ?? null;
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

// The whole material if it is short, otherwise an even sample of it, for planning the course.
export const overview = (text: string, max = 120_000): string => {
  if (text.length <= max) return text;
  const ps = passages(text), step = Math.max(1, ps.length / Math.max(1, Math.floor(max / 1500)));
  const picked: string[] = [];
  for (let i = 0; i < ps.length && picked.join('').length < max; i += step) picked.push(ps[Math.floor(i)]);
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
