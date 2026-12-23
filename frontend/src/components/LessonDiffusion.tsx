import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildMercuryNoiseParagraph,
  denoiseTextBlock,
  splitMarkdownBlocks,
} from '../lib/diffusion';
import type { LessonStreamPhase } from '../services/db';
import { TextbookProse } from './TextbookProse';

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const NOISE_PARAGRAPHS: readonly (readonly number[])[] = [
  [2, 7, 1, 2, 3, 9, 8, 1, 6, 6, 4, 2, 1, 3, 10, 2, 3, 3, 6, 8],
  [7, 1, 6, 1, 5, 4, 5, 1, 5, 10, 2, 4, 6, 5, 10, 7, 9, 10, 3, 7, 8, 5, 7, 4, 6, 7],
  [5, 8, 4, 7, 2, 9, 5, 6, 3, 8, 4, 6, 7, 3, 5, 9, 4, 6],
];

const INLINE_TAIL_WORDS: readonly number[] = [4, 7, 3, 6];

/**
 * Pre-token Mercury-style diffusion noise field displayed on the lesson canvas
 * while the model analyzes, researches, and outlines before the first tokens arrive.
 */
export const LessonDiffusionField: React.FC<{ phase?: LessonStreamPhase | null }> = ({ phase }) => {
  const reduced = useMemo(prefersReducedMotion, []);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      if (now - last >= 52) {
        last = now;
        setTick(t => t + 1);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  if (reduced) {
    return (
      <div className="py-4 text-sm text-brand-text-muted" data-phase={phase || 'analyzing'} aria-hidden="true">
        Preparing lesson content…
      </div>
    );
  }

  return (
    <div
      className="lesson-mercury-field"
      data-phase={phase || 'analyzing'}
      aria-hidden="true"
    >
      {NOISE_PARAGRAPHS.map((lengths, idx) => (
        <p key={idx} className="lesson-mercury-block">
          {buildMercuryNoiseParagraph(lengths, tick, idx + 1)}
        </p>
      ))}
    </div>
  );
};

interface StreamProps {
  markdown: string;
  streaming: boolean;
  planId?: string;
}

/**
 * Renders live streaming Markdown using Inception Labs Mercury-style parallel character denoising:
 * - Newly arriving blocks render in the same body font in muted grey with rapidly unscrambling
 *   ASCII cipher characters (`A-Za-z0-9` + symbols) that lock into real words in parallel.
 * - Completed blocks seamlessly graduate into crisp full-contrast rendered Markdown (`TextbookProse`).
 */
export const LessonDiffusionStream: React.FC<StreamProps> = ({ markdown, streaming, planId }) => {
  const reduced = useMemo(prefersReducedMotion, []);
  const bornAtRef = useRef<number[]>([]);
  const settledBlocksRef = useRef(0);
  const [frame, setFrame] = useState(() => ({ now: performance.now(), tick: 0 }));

  // Record arrival timestamps for every newly received character.
  const nowStamp = performance.now();
  if (markdown.length < bornAtRef.current.length) {
    bornAtRef.current.length = markdown.length;
    settledBlocksRef.current = 0;
  } else if (markdown.length > bornAtRef.current.length) {
    const startLen = bornAtRef.current.length;
    for (let i = startLen; i < markdown.length; i++) {
      bornAtRef.current.push(nowStamp);
    }
  }

  const blocks = useMemo(() => splitMarkdownBlocks(markdown), [markdown]);

  // Partition blocks into:
  // 1) Leading completely-settled blocks -> rendered once as crisp formatted Markdown.
  // 2) Active denoising trailing block(s) -> rendered in muted grey unscrambling in parallel.
  // Uses a monotonic high-water mark so per-frame denoising stays O(1) even on 6,000-word lessons.
  const { settledMarkdown, activeBlocks, hasUnsettled } = useMemo(() => {
    if (reduced || !blocks.length) {
      return {
        settledMarkdown: reduced ? blocks.map(b => b.text).join('\n\n') : '',
        activeBlocks: [] as { key: number; heading: boolean; text: string }[],
        hasUnsettled: false,
      };
    }

    const bornAt = bornAtRef.current;
    // Never skip past the final block if it could still receive more tokens.
    const maxSkip = streaming ? Math.max(0, blocks.length - 1) : blocks.length;
    const scanFrom = Math.min(settledBlocksRef.current, maxSkip);
    let firstActiveIdx = blocks.length;
    const denoised: { block: (typeof blocks)[number]; heading: boolean; rendered: string; settled: boolean }[] = [];

    for (let i = scanFrom; i < blocks.length; i++) {
      const b = blocks[i];
      const isLastStreamingBlock = streaming && i === blocks.length - 1;
      const headingPrefix = b.text.match(/^##\s+/);
      const sourceText = headingPrefix ? b.text.slice(headingPrefix[0].length) : b.text;
      const sourceOffset = headingPrefix ? b.start + headingPrefix[0].length : b.start;
      const res = denoiseTextBlock(sourceText, sourceOffset, bornAt, frame.now, frame.tick);
      if (firstActiveIdx === blocks.length && (!res.settled || isLastStreamingBlock)) {
        firstActiveIdx = i;
      }
      if (i >= firstActiveIdx) {
        denoised.push({ block: b, heading: Boolean(headingPrefix), rendered: res.rendered, settled: res.settled });
      }
    }

    settledBlocksRef.current = Math.max(settledBlocksRef.current, Math.min(firstActiveIdx, maxSkip));

    const settledParts = blocks.slice(0, firstActiveIdx).map(b => b.text);
    const active = denoised
      .filter(d => d.rendered.trim().length > 0)
      .map(d => ({
        key: d.block.start,
        heading: d.heading,
        text: d.rendered,
      }));

    return {
      settledMarkdown: settledParts.join('\n\n'),
      activeBlocks: active,
      hasUnsettled: denoised.some(d => !d.settled),
    };
  }, [blocks, markdown, streaming, frame.now, frame.tick, reduced]);

  // Keep the ~20fps denoising animation running only while streaming or characters are still resolving.
  const needsLoop = !reduced && (streaming || hasUnsettled);
  useEffect(() => {
    if (!needsLoop) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      if (now - last >= 50) {
        last = now;
        setFrame(prev => ({ now, tick: prev.tick + 1 }));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [needsLoop]);

  const trailingCipher = useMemo(() => {
    if (!streaming || reduced) return '';
    return buildMercuryNoiseParagraph(INLINE_TAIL_WORDS, frame.tick, 73);
  }, [streaming, reduced, frame.tick]);

  return (
    <div className="lesson-stream-canvas" data-streaming={streaming}>
      {settledMarkdown && (
        <TextbookProse
          text={settledMarkdown}
          planId={planId}
          className="prose max-w-[75ch] text-[17px] leading-[1.75]"
        />
      )}
      {activeBlocks.length > 0 ? (
        <div className="lesson-mercury-active" aria-live="off">
          {activeBlocks.map((b, idx) => {
            const isTail = streaming && idx === activeBlocks.length - 1;
            return (
              <p
                key={b.key}
                className={b.heading ? 'lesson-mercury-heading' : 'lesson-mercury-block'}
              >
                {b.text}
                {isTail && trailingCipher && (
                  <span className="lesson-mercury-tail" aria-hidden="true">
                    {' '}{trailingCipher}
                  </span>
                )}
              </p>
            );
          })}
        </div>
      ) : streaming && !reduced && !settledMarkdown && trailingCipher ? (
        <div className="lesson-mercury-active" aria-live="off">
          <p className="lesson-mercury-block">
            <span className="lesson-mercury-tail" aria-hidden="true">{trailingCipher}</span>
          </p>
        </div>
      ) : null}
      {streaming && reduced && <span className="lesson-stream-caret" aria-hidden="true" />}
    </div>
  );
};
