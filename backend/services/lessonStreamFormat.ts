import type { LessonImage, LessonVideo } from './media';

export type LessonStreamPhase = 'analyzing' | 'researching' | 'outlining' | 'writing' | 'finalizing';

export type LessonStreamEvent =
  | { type: 'status'; phase: LessonStreamPhase; message: string; progress?: number }
  | { type: 'token'; text: string }
  | { type: 'done'; status: 'complete'; lessonId: string; partsCount: number; sourcesCount: number; referencesChecked: boolean }
  | { type: 'error'; message: string; code?: number; retryable?: boolean };

export const formatSseEvent = (event: LessonStreamEvent): string =>
  `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

// Strips <think>...</think> reasoning tags incrementally while streaming from OpenAI-compatible reasoning models.
export const createThinkFilter = () => {
  let inThink = false;
  let pending = '';
  const push = (chunk: string): string => {
    pending += chunk;
    let out = '';
    while (pending.length) {
      if (inThink) {
        const end = pending.search(/<\/think>/i);
        if (end >= 0) {
          pending = pending.slice(end + 8);
          inThink = false;
        } else {
          // Keep at most 7 trailing chars in case </think> splits across chunks.
          pending = pending.slice(-7);
          break;
        }
      } else {
        const start = pending.search(/<think>/i);
        if (start >= 0) {
          out += pending.slice(0, start);
          pending = pending.slice(start + 7);
          inThink = true;
        } else {
          // Keep any trailing partial prefix of "<think>".
          const lt = pending.lastIndexOf('<');
          if (lt >= 0 && '<think>'.startsWith(pending.slice(lt).toLowerCase())) {
            out += pending.slice(0, lt);
            pending = pending.slice(lt);
          } else {
            out += pending;
            pending = '';
          }
          break;
        }
      }
    }
    return out;
  };
  const flush = (): string => {
    if (inThink) { pending = ''; return ''; }
    const rest = pending;
    pending = '';
    return rest;
  };
  return { push, flush };
};

const s = (v: unknown, max = 2000): string => String(v ?? '').slice(0, max);
const sl = (v: unknown, max = 40): any[] => (Array.isArray(v) ? v.slice(0, max) : []);

// A code part sometimes starts with a sentence meant for the learner, which breaks the code when
// copied. Leading lines that read as prose (no code characters, ending in a full stop) move out.
const CODE_HINT = /\w\(|[=;{}<>`$|\\]|^(import|from|def|class|print|for|if|return|let|const|fn|use|pub|var|function|SELECT|INSERT)\b/;
const isProse = (line: string) => /^[A-Z].*[.:]$/.test(line) && line.split(/\s+/).length >= 6 && !CODE_HINT.test(line);
export const PLAIN_LANG = /^(|text|plain|plaintext|txt|output|console|log|markdown|md)$/i;

export const splitProse = (parts: any[]) => parts.flatMap((p: any) => {
  if (p?.type !== 'code' || typeof p.content !== 'string' || PLAIN_LANG.test(String(p.language || '').trim())) return [p];
  const lines = p.content.split('\n');
  let n = 0;
  while (n < lines.length && (isProse(lines[n].trim()) || (n > 0 && !lines[n].trim()))) n++;
  if (!n) return [p];
  const prose = lines.slice(0, n).join(' ').replace(/\s+/g, ' ').trim();
  const code = lines.slice(n).join('\n').replace(/^\n+/, '');
  return code.trim() ? [{ type: 'explanation', content: prose }, { ...p, content: code }] : [{ ...p, type: 'explanation', content: prose }];
});

export interface LessonMediaSet { images: LessonImage[]; videos: LessonVideo[] }

export const attachMedia = (parts: any[], m?: LessonMediaSet) => {
  const used = new Set<string>();
  return splitProse(parts).flatMap((p: any) => {
    const { media, caption, ...rest } = p;
    if (p.type === 'image' || p.type === 'video') {
      const item = p.type === 'image' ? m?.images[media - 1] : m?.videos[media - 1];
      const key = `${p.type}:${media}`;
      if (!Number.isInteger(media) || !item || used.has(key)) return [];
      used.add(key);
      return [p.type === 'image' ? { ...rest, image: { ...item, caption: s(caption, 400) || (item as LessonImage).caption } } : { ...rest, video: item }];
    }
    if (p.type === 'diagram') return String(p.content || '').trim() ? [{ ...rest, ...(caption ? { caption: s(caption, 400) } : {}) }] : [];
    return [rest];
  });
};

// Converts streamed lesson Markdown into the structured FormattedCodePart[] persisted in MySQL.
const SOURCE_COMMENT_RE = /<!--\s*sources?\s*:\s*([\d,\s]+)\s*-->/gi;
const MEDIA_DIRECTIVE_RE = /^\[\[(image|video):(\d+)(?:\|([^\]]*))?\]\]$/i;
const CAPTION_LINE_RE = /^(?:\*([^*][^*]*)\*|_([^_][^_]*)_)$/;

const extractSourceNums = (raw: string, maxSources: number): { cleaned: string; sources: number[] } => {
  const nums = new Set<number>();
  const cleaned = raw.replace(SOURCE_COMMENT_RE, (_m, listStr: string) => {
    for (const piece of listStr.split(/[,\s]+/)) {
      const n = Number(piece.trim());
      if (Number.isInteger(n) && n >= 1 && n <= maxSources) nums.add(n);
    }
    return '';
  });
  return { cleaned, sources: [...nums] };
};

export const parseStreamedLessonMarkdown = (
  markdown: string,
  opts?: { research?: { notes?: string; sources: { title: string; url: string }[] }; media?: LessonMediaSet },
): any[] => {
  const maxSources = opts?.research?.sources.length || 0;
  const normalized = String(markdown || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  // Drop a redundant leading H1 title (LessonIntro already renders lesson.title as <h1>).
  let startIdx = 0;
  if (/^#\s+\S/.test(lines[0])) {
    startIdx = 1;
    while (startIdx < lines.length && !lines[startIdx].trim()) startIdx++;
  }

  const rawParts: any[] = [];
  let pendingHeader: string | undefined;
  let proseBuf: string[] = [];
  let sectionSources: number[] = [];

  const attachSectionSources = (part: any) => {
    if (!sectionSources.length) return part;
    const merged = [...new Set([...(Array.isArray(part.sources) ? part.sources : []), ...sectionSources])];
    return merged.length ? { ...part, sources: merged } : part;
  };

  const flushProse = (emitHeaderOnly = false) => {
    const raw = proseBuf.join('\n').trim();
    proseBuf = [];
    if (!raw) {
      if (emitHeaderOnly && pendingHeader) {
        const part: any = { type: 'explanation', header: s(pendingHeader, 300), content: '' };
        pendingHeader = undefined;
        rawParts.push(attachSectionSources(part));
      }
      return;
    }
    const { cleaned, sources } = extractSourceNums(raw, maxSources);
    if (sources.length) sectionSources = [...new Set([...sectionSources, ...sources])];
    const content = cleaned.trim();
    if (!content) {
      if (emitHeaderOnly && pendingHeader) {
        const part: any = { type: 'explanation', header: s(pendingHeader, 300), content: '' };
        pendingHeader = undefined;
        rawParts.push(attachSectionSources(part));
      }
      return;
    }
    const part: any = { type: 'explanation', content: s(content, 60000) };
    if (pendingHeader) {
      part.header = s(pendingHeader, 300);
      pendingHeader = undefined;
    }
    rawParts.push(attachSectionSources(part));
  };

  let i = startIdx;
  while (i < lines.length) {
    const line = lines[i];

    // Check for fenced code or mermaid block: ```lang or ~~~lang
    const fenceMatch = line.match(/^(`{3,}|~{3,})([^\n]*)$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const fenceChar = fence[0];
      const fenceLen = fence.length;
      const lang = fenceMatch[2].trim().split(/\s+/)[0] || '';
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      const blockLines: string[] = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        blockLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing fence
      const blockContent = blockLines.join('\n').replace(/\n+$/, '');

      if (lang.toLowerCase() === 'mermaid') {
        flushProse(true);
        let caption: string | undefined;
        let look = i;
        while (look < lines.length && !lines[look].trim()) look++;
        const capMatch = look < lines.length ? lines[look].trim().match(CAPTION_LINE_RE) : null;
        if (capMatch && !lines[look].includes('**')) {
          caption = (capMatch[1] || capMatch[2] || '').trim();
          i = look + 1;
        }
        if (blockContent.trim()) {
          rawParts.push({ type: 'diagram', content: s(blockContent, 60000), ...(caption ? { caption: s(caption, 400) } : {}) });
        }
        continue;
      }

      if (lang && !PLAIN_LANG.test(lang)) {
        flushProse(true);
        if (blockContent.trim()) {
          rawParts.push(attachSectionSources({ type: 'code', language: s(lang, 30), content: s(blockContent, 60000) }));
        }
        continue;
      }

      // Unlabeled or plaintext/output fences stay inline inside explanation Markdown.
      proseBuf.push(line, ...blockLines, fence);
      continue;
    }

    // Section heading (## Title)
    const headingMatch = line.match(/^##\s+(.+?)\s*#*$/);
    if (headingMatch) {
      flushProse();
      sectionSources = [];
      pendingHeader = headingMatch[1].trim();
      i++;
      continue;
    }

    // Standalone source comment (<!-- sources: 1, 2 -->)
    const trimmedLine = line.trim();
    if (/^<!--\s*sources?\s*:\s*[\d,\s]+\s*-->$/i.test(trimmedLine)) {
      const { sources } = extractSourceNums(trimmedLine, maxSources);
      if (sources.length) {
        sectionSources = [...new Set([...sectionSources, ...sources])];
        if (!proseBuf.some(l => l.trim()) && rawParts.length) {
          const prev = rawParts[rawParts.length - 1];
          if (prev.type === 'explanation' || prev.type === 'code') {
            rawParts[rawParts.length - 1] = attachSectionSources(prev);
          }
        }
      }
      i++;
      continue;
    }

    // Optional media directive: [[image:1|Caption]] or [[video:1|Note]]
    const mediaMatch = trimmedLine.match(MEDIA_DIRECTIVE_RE);
    if (mediaMatch) {
      flushProse(true);
      const kind = mediaMatch[1].toLowerCase();
      const num = Number(mediaMatch[2]);
      const detail = (mediaMatch[3] || '').trim();
      if (kind === 'image') rawParts.push({ type: 'image', media: num, caption: detail });
      else rawParts.push({ type: 'video', media: num, content: detail });
      i++;
      continue;
    }

    proseBuf.push(line);
    i++;
  }
  flushProse();

  const attached = attachMedia(rawParts, opts?.media).map((p: any) => {
    const { sources, ...rest } = p;
    const good = [...new Set(sl(sources).filter((n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= maxSources))];
    return good.length ? { ...rest, sources: good } : rest;
  });
  if (attached.length) return attached;
  const fallback = extractSourceNums(normalized, maxSources).cleaned.trim();
  return fallback ? [{ type: 'explanation', content: s(fallback, 60000) }] : [];
};
