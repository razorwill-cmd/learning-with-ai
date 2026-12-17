// The file reader service (reader/, always on, on the private "files" network): PDF pages, Word text and SCORM
// package files are read there, each in its own limited process, so a hostile or huge file can't stall or crash
// the backend. Its refusals (400, 413, 503 busy) come back with its message; anything else means it is unavailable.
export class ReaderError extends Error { constructor(public status: number, message: string) { super(message); } }

const UNAVAILABLE = 'Reading files is unavailable right now. Try again in a minute.';
const unavailable = () => new ReaderError(503, UNAVAILABLE);

// Read each time, so tests (and a changed setting) take effect. 295 s: up to 10 s waiting plus 280 s reading, and
// under the 300 s after which Node's own fetch gives up.
const baseUrl = () => (process.env.READER_URL || 'http://reader:8882').trim().replace(/\/+$/, '');
const timeoutMs = () => Number(process.env.READER_TIMEOUT_MS) || 295_000;

const refusalFrom = (status: number, body: Buffer): ReaderError => {
  if ([400, 413, 503].includes(status)) {
    let message: unknown;
    try { message = JSON.parse(body.toString('utf8'))?.message; } catch { /* not JSON */ }
    if (typeof message === 'string' && message) return new ReaderError(status, message);
  }
  return unavailable();
};

const ask = async (path: string, bytes: Buffer, signal?: AbortSignal): Promise<Buffer> => {
  let res: Response;
  let body: Buffer;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array(bytes),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs())]) : AbortSignal.timeout(timeoutMs()),
    });
    body = Buffer.from(await res.arrayBuffer());
  } catch {
    throw unavailable();
  }
  if (res.ok) return body;
  throw refusalFrom(res.status, body);
};

const json = (body: Buffer): any => {
  try { return JSON.parse(body.toString('utf8')); } catch { throw unavailable(); }
};

// The text of each page, in order ('' for a page with no text), and the numbers (from 1) of the pages that are
// pictures of text. A reader from before scans could be read doesn't say, which counts as none.
export const readPdf = async (bytes: Buffer, signal?: AbortSignal): Promise<{ pages: string[]; scanned: number[] }> => {
  const { pages, scanned = [] } = json(await ask('/pdf', bytes, signal)) ?? {};
  if (!Array.isArray(pages) || !pages.every((p) => typeof p === 'string')) throw unavailable();
  if (!Array.isArray(scanned) || !scanned.every((p) => Number.isInteger(p) && p >= 1 && p <= pages.length)) throw unavailable();
  return { pages, scanned };
};

// Reads pages that are pictures, calling `onPage` as each is done (null: it could not be read). A book can take an hour,
// so only `signal` ends it; the reader itself gives up on a page that takes too long.
export const readScans = async (bytes: Buffer, pages: number[], lang: string, onPage: (page: number, text: string | null) => void | Promise<void>, signal?: AbortSignal): Promise<void> => {
  const early = new ReaderError(503, 'Reading the scanned pages stopped early. Please try again.');
  const head = Buffer.from(`${JSON.stringify({ pages, lang })}\n`);
  let res: Response;
  try {
    res = await fetch(`${baseUrl()}/ocr`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(Buffer.concat([head, bytes])), signal });
  } catch { throw unavailable(); }
  if (!res.ok || !res.body) throw refusalFrom(res.status, Buffer.from(await res.arrayBuffer().catch(() => new ArrayBuffer(0))));
  const decoder = new TextDecoder();
  let rest = '';
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop()!;
      for (const line of lines) {
        const l = JSON.parse(line);
        if (l.done) return;
        if (pages.includes(l.page)) await onPage(l.page, typeof l.text === 'string' ? l.text : null);
      }
    }
  } catch { throw early; }
  throw early;
};

// The raw text, paragraphs separated by a blank line.
export const readDocx = async (bytes: Buffer, signal?: AbortSignal): Promise<string> => {
  const text = json(await ask('/docx', bytes, signal))?.text;
  if (typeof text !== 'string') throw unavailable();
  return text;
};

// The package's files, with safe paths: one line of JSON {"files":[{path,size}]}, then the bytes of each in order.
export const readZip = async (bytes: Buffer): Promise<{ filePath: string; data: Buffer }[]> => {
  const body = await ask('/zip', bytes);
  const nl = body.indexOf(0x0a);
  if (nl < 0) throw unavailable();
  const files = json(body.subarray(0, nl))?.files;
  if (!Array.isArray(files)) throw unavailable();
  const out: { filePath: string; data: Buffer }[] = [];
  let pos = nl + 1;
  for (const f of files) {
    if (typeof f?.path !== 'string' || !Number.isSafeInteger(f?.size) || f.size < 0 || pos + f.size > body.length) throw unavailable();
    out.push({ filePath: f.path, data: body.subarray(pos, pos + f.size) });
    pos += f.size;
  }
  if (pos !== body.length) throw unavailable();
  return out;
};
