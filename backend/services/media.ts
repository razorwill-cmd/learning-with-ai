// Pictures and videos for lessons. Pictures are captioned figures from Wikipedia articles.
// Videos are YouTube videos a search found, checked here to exist and to allow embedding.
// Everything is optional and never throws.

export interface LessonImage { src: string; caption: string; article: string; page: string }
export interface LessonVideo { id: string; title: string; channel: string }

const ONLINE = process.env.WIKIPEDIA_ONLINE !== 'off';
// Wikipedia refuses clients that do not name a web address. Set APP_URL to where this copy of the
// app (or its source code) lives.
const AGENT = { 'user-agent': `LearningWithAI/1.0 (+${process.env.APP_URL || 'http://localhost'})` };
const decode = (t: string): string => t
  .replace(/&#(\d+);/g, (m, n) => { const cp = Number(n); return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : m; })
  .replace(/&#x([0-9a-f]+);/gi, (m, n) => { const cp = parseInt(n, 16); return cp >= 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : m; })
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const text = (html: string) => decode(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

const getJson = async (url: string) => {
  const r = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json() as Promise<any>;
};

const fromWikipedia = async (query: string): Promise<LessonImage[]> => {
  if (!ONLINE) return [];
  const found = await getJson(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', list: 'search', srsearch: query.slice(0, 200), srlimit: '3', format: 'json' })}`);
  const titles: string[] = (found?.query?.search ?? []).map((x: any) => String(x.title));
  const lists = await Promise.all(titles.map(async t => {
    const media = await getJson(`https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(t.replace(/ /g, '_'))}`).catch(() => null);
    return (media?.items ?? []).map((it: any): LessonImage | null => {
      const best = (it.srcset ?? []).at(-1)?.src;
      const caption = text(String(it.caption?.text ?? ''));
      const src = best ? (best.startsWith('//') ? `https:${best}` : best).split('?')[0] : ''; // without Wikipedia's tracking parameters
      if (it.type !== 'image' || caption.length < 15 || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(src) || /\.svg$/i.test(src)) return null;
      return { src, caption: caption.slice(0, 400), article: t, page: `https://en.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}` };
    }).filter((x: LessonImage | null): x is LessonImage => x !== null);
  }));
  return lists.flat();
};

// Up to 8 captioned pictures from the Wikipedia articles that best match the lesson.
export const findImages = async (query: string): Promise<LessonImage[]> => {
  try {
    const images = await fromWikipedia(query);
    const seen = new Set<string>();
    return images.filter(i => !seen.has(i.src) && seen.add(i.src)).slice(0, 8);
  } catch (e) {
    console.error('[media] no pictures:', e instanceof Error ? e.message : e);
    return [];
  }
};

// YouTube video ids in a URL, or null.
export const youtubeId = (u: string): string | null => {
  try {
    const url = new URL(u);
    const host = url.hostname.replace(/^(www|m)\./, '');
    const id = host === 'youtu.be' ? url.pathname.slice(1) : host === 'youtube.com' ? (url.searchParams.get('v') ?? /^\/(?:embed|shorts|live)\/([\w-]{11})/.exec(url.pathname)?.[1] ?? '') : '';
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
};

// The video exists and its owner allows embedding (YouTube's oEmbed answers 401 or 404 otherwise).
export const checkVideo = async (id: string): Promise<LessonVideo | null> => {
  try {
    const v = await getJson(`https://www.youtube.com/oembed?${new URLSearchParams({ url: `https://www.youtube.com/watch?v=${id}`, format: 'json' })}`);
    return v?.title ? { id, title: String(v.title).slice(0, 200), channel: String(v.author_name ?? '').slice(0, 100) } : null;
  } catch { return null; }
};

// Picture proxy, so lesson pictures load from the app's own address: the page's content rules stay
// strict and readers' browsers do not contact Wikipedia. Only Wikipedia's picture servers are allowed.
const TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_IMAGE_BYTES = 8_000_000;
const validMediaUrl = (src: string): boolean => {
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/[\w/%.()~,'-]+$/.test(src)) return false;
  try {
    const u = new URL(src);
    if (u.protocol !== 'https:' || (u.hostname !== 'upload.wikimedia.org' && u.hostname !== 'thumb.wikimedia.org')) return false;
    const decoded = decodeURIComponent(u.pathname);
    if (!u.pathname.startsWith('/wikipedia/') || !decoded.startsWith('/wikipedia/')) return false;
    if (u.pathname.includes('..') || decoded.includes('..') || decoded.includes('\\')) return false;
    return true;
  } catch { return false; }
};
export const fetchImage = async (src: string): Promise<{ type: string; body: Buffer } | null> => {
  if (!ONLINE || !validMediaUrl(src)) return null;
  const r = await fetch(src, { headers: { ...AGENT, 'accept-encoding': 'identity' }, redirect: 'error', signal: AbortSignal.timeout(10000) });
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!r.ok || !TYPES.includes(type) || Number(r.headers.get('content-length') || 0) > MAX_IMAGE_BYTES || !r.body) {
    await r.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) { await reader.cancel().catch(() => undefined); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return { type, body: Buffer.concat(chunks, total) };
};
