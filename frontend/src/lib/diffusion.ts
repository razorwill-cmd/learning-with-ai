// Pure helpers for the Inception Labs Mercury-style parallel diffusion / denoising animation.
// Characters arrive as muted-grey ASCII cipher noise and independently lock into final text
// in parallel, then completed blocks graduate seamlessly into rich rendered Markdown.

export const MERCURY_CIPHER =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()-_=+[]{}|;:<>?/~';

// Fast deterministic integer hash for stable per-character jitter across frames.
const hash32 = (n: number): number => {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};

/**
 * Generates one realistic paragraph of muted-grey ASCII cipher noise (matching the pre-resolve
 * Mercury diffusion state before real text tokens arrive).
 */
export const buildMercuryNoiseParagraph = (
  wordLengths: readonly number[],
  tick: number,
  seedOffset: number,
): string => {
  const words: string[] = [];
  for (let w = 0; w < wordLengths.length; w++) {
    const len = wordLengths[w];
    let word = '';
    for (let c = 0; c < len; c++) {
      // Mutate characters organically across frames (~50% refresh per tick, matching Mercury's churn).
      const phase = Math.floor((tick + (hash32(seedOffset * 97 + w * 31 + c * 13) % 3)) / 2);
      const h = hash32(seedOffset * 1009 + w * 131 + c * 17 + phase * 53);
      word += MERCURY_CIPHER[h % MERCURY_CIPHER.length];
    }
    words.push(word);
  }
  return words.join(' ');
};

export interface MarkdownBlock {
  start: number;
  end: number;
  text: string;
}

/**
 * Splits streaming Markdown into top-level paragraph/section blocks separated by blank lines,
 * keeping fenced code blocks (``` or ~~~) intact so code never splits mid-block.
 */
export const splitMarkdownBlocks = (markdown: string): MarkdownBlock[] => {
  if (!markdown) return [];
  const blocks: MarkdownBlock[] = [];
  const lines = markdown.split('\n');

  let blockStart = -1;
  let blockEnd = 0;
  let offset = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset += rawLine.length + 1; // +1 for '\n'

    if (inFence) {
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) inFence = false;
      blockEnd = lineEnd;
      continue;
    }

    const fenceMatch = line.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      if (blockStart === -1) blockStart = lineStart;
      blockEnd = lineEnd;
      continue;
    }

    if (!line.trim()) {
      if (blockStart !== -1) {
        blocks.push({ start: blockStart, end: blockEnd, text: markdown.slice(blockStart, blockEnd) });
        blockStart = -1;
      }
      continue;
    }

    // Drop a redundant leading `# Lesson Title` H1 (LessonIntro already renders lesson.title as <h1>).
    if (blocks.length === 0 && blockStart === -1 && /^#\s+\S/.test(line)) {
      continue;
    }

    // Keep `## Heading` lines as their own block so headings denoise cleanly at heading scale.
    if (/^##\s+/.test(line)) {
      if (blockStart !== -1) {
        blocks.push({ start: blockStart, end: blockEnd, text: markdown.slice(blockStart, blockEnd) });
        blockStart = -1;
      }
      blocks.push({ start: lineStart, end: lineEnd, text: line });
      continue;
    }

    if (blockStart === -1) blockStart = lineStart;
    blockEnd = lineEnd;
  }

  if (blockStart !== -1) {
    blocks.push({ start: blockStart, end: blockEnd, text: markdown.slice(blockStart, blockEnd) });
  }
  return blocks;
};

const HIDDEN_COMMENT_RE = /<!--[\s\S]*?(?:-->|$)/g;

/**
 * Applies Mercury-style parallel character denoising to a text block using each character's
 * arrival timestamp (`bornAt`). Spaces and newlines stay intact while non-whitespace characters
 * independently unscramble from ASCII cipher glyphs into the real text over `durationMs`.
 */
export const denoiseTextBlock = (
  text: string,
  baseOffset: number,
  bornAt: readonly number[],
  now: number,
  tick: number,
  durationMs = 480,
): { rendered: string; settled: boolean } => {
  // Never flash raw hidden source comments like `<!-- sources: 1, 2 -->` during denoising.
  const visible = text.replace(HIDDEN_COMMENT_RE, '').replace(/\n+$/, '');
  if (!visible) return { rendered: '', settled: true };

  let settled = true;
  let out = '';

  for (let i = 0; i < visible.length; i++) {
    const ch = visible[i];
    if (ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r') {
      out += ch;
      continue;
    }

    const absIdx = baseOffset + i;
    const birth = bornAt[absIdx] ?? now;
    const age = now - birth;

    // Each character locks in at its own stochastic time between 30% and 100% of durationMs,
    // so real letters peek through early and the whole block crystallizes in parallel.
    const lockTime = durationMs * (0.3 + ((hash32(absIdx * 2654435761) % 700) / 1000));
    if (age >= lockTime) {
      out += ch;
    } else {
      settled = false;
      const h = hash32(absIdx * 37 + tick * 71);
      out += MERCURY_CIPHER[h % MERCURY_CIPHER.length];
    }
  }

  return { rendered: out, settled };
};
