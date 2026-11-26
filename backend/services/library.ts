// The learner's offline library (Kiwix, from Project NOMAD). Lesson research reads it before
// the web, so well-covered topics need fewer paid web searches. Everything here is optional:
// if the library is off or slow, research simply goes to the web as before.

// Where the backend reaches the library, and the address the learner's browser opens.
const BASE = (process.env.LIBRARY_URL ?? 'http://host.docker.internal:8090').replace(/\/+$/, '');
const PUBLIC = (process.env.LIBRARY_PUBLIC_URL ?? 'http://localhost:8090').replace(/\/+$/, '');
const ON = BASE !== '' && process.env.LIBRARY_URL !== 'off';

export interface LibraryPage { title: string; book: string; url: string; text: string }

// Uncompressed on purpose: decoding some large gzip pages crashes Node 22's fetch outright
// (an uncatchable undici assertion). Very large pages, such as whole printed books, are skipped.
const MAX_BYTES = 3_000_000;
const get = async (path: string, ms: number): Promise<string> => {
  const r = await fetch(BASE + path, { signal: AbortSignal.timeout(ms), headers: { 'accept-encoding': 'identity' } });
  const size = Number(r.headers.get('content-length') || 0);
  if (!r.ok || size > MAX_BYTES || r.headers.get('content-encoding')) {
    await r.body?.cancel().catch(() => undefined);
    throw new Error(r.ok ? 'library page too large or compressed' : `library ${r.status}`);
  }
  return r.text();
};

const decode = (t: string): string => t
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

// English collections with a full-text index. Mixed-language collections make Kiwix refuse a search.
let books: { at: number; names: string[] } | null = null;
const searchable = async (): Promise<string[]> => {
  if (books && Date.now() - books.at < 10 * 60_000) return books.names;
  const xml = await get('/catalog/v2/entries?count=-1', 5000);
  const names = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => m[1])
    .filter(e => /<language>eng<\/language>/.test(e) && /_ftindex:yes/.test(e))
    .map(e => /href="\/content\/([^"/]+)"/.exec(e)?.[1]).filter((n): n is string => Boolean(n));
  books = { at: Date.now(), names };
  return names;
};

// Readable text of one article, without menus, scripts and markup.
const articleText = async (link: string): Promise<string> => {
  const html = await get(link, 6000);
  const body = (/<body[\s\S]*?>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html)
    .replace(/<(script|style|nav|header|footer|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<table[^>]*class="[^"]*(sidebar|navbox|infobox|metadata|ambox)[^"]*"[\s\S]*?<\/table>/gi, ' ') // menus and boxes beside the article
    .replace(/<\/(p|div|li|h[1-6]|tr|pre|section)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(body).replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
};

// Up to `max` library articles about the lesson, with their text. Never throws.
export const searchLibrary = async (query: string, max = 4): Promise<LibraryPage[]> => {
  if (!ON || !query.trim()) return [];
  try {
    const names = await searchable();
    if (!names.length) return [];
    const q = new URLSearchParams({ pattern: query.slice(0, 200), format: 'xml', pageLength: String(max * 3) });
    names.forEach(n => q.append('books.name', n));
    const xml = await get(`/search?${q}`, 8000);
    const seen = new Set<string>();
    const hits = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]).map(i => ({
      title: decode(/<title>([\s\S]*?)<\/title>/.exec(i)?.[1] ?? '').trim(),
      link: decode(/<link>([\s\S]*?)<\/link>/.exec(i)?.[1] ?? '').trim(),
      book: decode(/<book>[\s\S]*?<title>([\s\S]*?)<\/title>/.exec(i)?.[1] ?? '').trim(),
    })).filter(h => h.title && h.link.startsWith('/content/') && !seen.has(h.title.toLowerCase()) && seen.add(h.title.toLowerCase())).slice(0, max);
    const pages = await Promise.all(hits.map(async h => {
      const text = await articleText(h.link).catch(() => '');
      return text.length < 300 ? null : { title: h.title, book: h.book, url: PUBLIC + encodeURI(decodeURI(h.link)), text: text.slice(0, 6000) };
    }));
    return pages.filter((p): p is LibraryPage => p !== null);
  } catch (e) {
    console.error('[library] not used:', e instanceof Error ? e.message : e);
    return [];
  }
};
