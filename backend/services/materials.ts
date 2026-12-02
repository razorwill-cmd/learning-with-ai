// A learner's own material (a PDF, Word file, text or pasted notes) that a course is built from.
// It is turned into plain text once, on upload, and kept with the course. The course outline is
// planned from it, and each lesson gets the passages that best match that lesson.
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
const readText = async (name: string, data?: string, text?: string): Promise<string> => {
  if (typeof text === 'string' && text.trim()) return text;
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
      return (pages as string[]).join('\n\n');
    } catch (e) {
      if (e instanceof MaterialError) throw e;
      throw bad('That PDF could not be read. It may be protected or damaged.');
    } finally {
      await pdf?.destroy?.().catch(() => undefined);
    }
  }
  if (ext === 'docx') {
    checkDocxZip(bytes);
    try { return (await mammoth.extractRawText({ buffer: bytes })).value; } catch { throw bad('That Word file could not be read.'); }
  }
  if (['txt', 'md', 'markdown', 'text', 'csv'].includes(ext || '')) return bytes.toString('utf8');
  throw bad('Use a PDF, Word (.docx), text or Markdown file.');
};

export interface Material { id: string; name: string; chars: number }

export const saveMaterial = async (userId: string, body: any): Promise<Material> => {
  // Uploads that never became a course are removed after a day.
  await pool.query('DELETE FROM plan_materials WHERE planId IS NULL AND createdAt < ?', [Date.now() - 86_400_000]);
  const [[{ n }]]: any = await pool.query('SELECT COUNT(*) AS n FROM plan_materials WHERE userId = ? AND planId IS NULL', [userId]);
  if (Number(n) >= MAX_PENDING_PER_USER) throw new MaterialError(429, 'You have too many unused uploads right now. Start a course with one or try again later.');
  const name = String(body?.name || 'My notes').replace(/[\\/]/g, ' ').trim().slice(0, 200) || 'My notes';
  const text = clean(await readText(name, body?.data, body?.text));
  if (text.length < 200) throw bad('There is too little text in that to build a course from. Scanned pages without real text cannot be read.');
  const kept = text.slice(0, MAX_CHARS);
  const id = `mat-${uuid()}`;
  await pool.query('INSERT INTO plan_materials SET ?', [{ id, userId, planId: null, name, text: kept, createdAt: Date.now() }]);
  return { id, name, chars: kept.length };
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

// Passages of about 1,500 characters, split at paragraph breaks.
const passages = (text: string): string[] => {
  const out: string[] = [];
  let cur = '';
  for (const para of text.split(/\n\n+/)) {
    if (cur && cur.length + para.length > 1500) { out.push(cur); cur = ''; }
    cur = cur ? `${cur}\n\n${para}` : para;
    while (cur.length > 2500) { out.push(cur.slice(0, 1500)); cur = cur.slice(1500); }
  }
  if (cur.trim()) out.push(cur);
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
