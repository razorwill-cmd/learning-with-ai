// The file reader service (reader/, always on, on the private "files" network): PDF pages, Word text and SCORM
// package files are read there, each in its own limited process, so a hostile or huge file can't stall or crash
// the backend. Its refusals (400, 413, 503 busy) come back with its message; anything else means it is unavailable.
export class ReaderError extends Error { constructor(public status: number, message: string) { super(message); } }

const UNAVAILABLE = 'Reading files is unavailable right now. Try again in a minute.';
const unavailable = () => new ReaderError(503, UNAVAILABLE);

// Read each time, so tests (and a changed setting) take effect. 45 s: up to 10 s waiting plus 30 s reading.
const baseUrl = () => (process.env.READER_URL || 'http://reader:8882').trim().replace(/\/+$/, '');
const timeoutMs = () => Number(process.env.READER_TIMEOUT_MS) || 45_000;

const ask = async (path: string, bytes: Buffer): Promise<Buffer> => {
  let res: Response;
  let body: Buffer;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(timeoutMs()),
    });
    body = Buffer.from(await res.arrayBuffer());
  } catch {
    throw unavailable();
  }
  if (res.ok) return body;
  if ([400, 413, 503].includes(res.status)) {
    let message: unknown;
    try { message = JSON.parse(body.toString('utf8'))?.message; } catch { /* not JSON */ }
    if (typeof message === 'string' && message) throw new ReaderError(res.status, message);
  }
  throw unavailable();
};

const json = (body: Buffer): any => {
  try { return JSON.parse(body.toString('utf8')); } catch { throw unavailable(); }
};

// The text of each page, in order ('' for a page with no text).
export const readPdf = async (bytes: Buffer): Promise<string[]> => {
  const pages = json(await ask('/pdf', bytes))?.pages;
  if (!Array.isArray(pages) || !pages.every((p) => typeof p === 'string')) throw unavailable();
  return pages;
};

// The raw text, paragraphs separated by a blank line.
export const readDocx = async (bytes: Buffer): Promise<string> => {
  const text = json(await ask('/docx', bytes))?.text;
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
