import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  CheckCircle2,
  CircleAlert,
  Maximize2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Spinner } from '@/src/components/ui/spinner';
import type { LessonStreamController } from '../hooks/useLessonStream';
import type { LessonStreamPhase } from '../services/db';

const PHASE_LABEL: Record<LessonStreamPhase, string> = {
  analyzing: 'Analyzing',
  researching: 'Researching',
  outlining: 'Outlining',
  writing: 'Writing live',
  finalizing: 'Finalizing',
};

interface Props {
  stream: LessonStreamController;
  hasPersistedContent: boolean;
  autoScrollPaused: boolean;
  onResumeAutoScroll: () => void;
  onBackToPlan: () => void;
}

export const LessonStreamOverlay: React.FC<Props> = ({
  stream,
  hasPersistedContent,
  autoScrollPaused,
  onResumeAutoScroll,
  onBackToPlan,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [userExpanded, setUserExpanded] = useState(false);
  const [donePhase, setDonePhase] = useState<'hidden' | 'visible' | 'fading'>('hidden');

  // Reset overlay mode whenever a fresh stream begins.
  useEffect(() => {
    if (stream.state === 'connecting') {
      setMinimized(false);
      setUserExpanded(false);
      setDonePhase('hidden');
    }
  }, [stream.state]);

  // Smoothly minimize into the compact floating status pill once live text starts streaming,
  // unless the user explicitly expanded the overlay back open.
  useEffect(() => {
    if (stream.isActive && stream.hasTokens && !userExpanded) {
      setMinimized(true);
    }
  }, [stream.isActive, stream.hasTokens, userExpanded]);

  // Briefly display completion pill with a checkmark, then fade out automatically.
  useEffect(() => {
    if (stream.state !== 'done') {
      if (stream.state === 'idle') setDonePhase('hidden');
      return;
    }
    setDonePhase('visible');
    const fadeTimer = setTimeout(() => setDonePhase('fading'), 1300);
    const hideTimer = setTimeout(() => setDonePhase('hidden'), 1850);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [stream.state]);

  if (stream.state === 'idle') return null;

  // Completion pill that automatically fades out after `done`.
  if (stream.state === 'done') {
    if (donePhase === 'hidden') return null;
    return (
      <div
        role="status"
        aria-live="polite"
        data-stream-pill="done"
        className={`lesson-stream-pill pointer-events-none ${donePhase === 'fading' ? 'is-fading' : ''}`}
      >
        <CheckCircle2 className="size-4 shrink-0 text-brand-good" aria-hidden="true" />
        <span className="text-sm font-medium text-brand-text">Lesson ready</span>
      </div>
    );
  }

  // Error or user-cancelled state: preserve partial text on canvas and surface Retry.
  if (stream.state === 'error' || stream.state === 'aborted') {
    const isError = stream.state === 'error';
    const title = isError ? 'Generation interrupted' : 'Generation stopped';
    const detail = isError
      ? stream.error || 'Could not finish writing this lesson.'
      : stream.hasTokens
        ? 'You stopped generation mid-stream. Partial text is kept above.'
        : 'Generation was cancelled before text arrived.';

    // Partial text already visible (or rewriting an existing lesson): keep canvas readable with a compact bottom card.
    if (stream.hasTokens || hasPersistedContent) {
      return (
        <div
          role={isError ? 'alert' : 'status'}
          aria-live="polite"
          data-stream-pill={stream.state}
          className="lesson-stream-pill lesson-stream-pill-alert"
        >
        <div className="flex min-w-0 items-start gap-2.5">
          {isError ? (
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-brand-bad" aria-hidden="true" />
          ) : (
            <Square className="mt-0.5 size-4 shrink-0 text-brand-amber" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brand-text">{title}</p>
            <p className="mt-0.5 break-words text-xs leading-relaxed text-brand-text-muted">{detail}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {stream.retryable && (
                  <Button
                    type="button"
                    size="sm"
                    variant={hasPersistedContent ? 'outline' : 'default'}
                    onClick={stream.retry}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    {isError ? 'Try again' : 'Generate again'}
                  </Button>
                )}
                {hasPersistedContent ? (
                  <Button type="button" size="sm" variant="ghost" onClick={stream.reset}>
                    Keep previous version
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={onBackToPlan}>
                    Back to course
                  </Button>
                )}
              </div>
            </div>
            {hasPersistedContent && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 shrink-0 text-brand-text-muted"
                onClick={stream.reset}
                aria-label="Dismiss notice"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        </div>
      );
    }

    // No text streamed yet and no persisted version: centered translucent recovery card.
    return (
      <div className="lesson-stream-scrim" role={isError ? 'alert' : 'status'} aria-live="polite">
        <div className="lesson-stream-card appear">
          <div className="flex items-start gap-3">
            <span
              className={`grid size-9 shrink-0 place-items-center rounded-lg ${
                isError ? 'bg-brand-bad/15 text-brand-bad' : 'bg-brand-amber/15 text-brand-amber'
              }`}
            >
              {isError ? <CircleAlert className="size-5" /> : <Square className="size-4" />}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-brand-text">{title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-brand-text-muted">{detail}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onBackToPlan}>
              Back to course
            </Button>
            {stream.retryable && (
              <Button type="button" size="sm" onClick={stream.retry}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {isError ? 'Try again' : 'Start generation'}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Active streaming states: connecting | streaming | finalizing
  const phaseLabel = stream.phase ? PHASE_LABEL[stream.phase] : 'Preparing';
  const progressValue = stream.progress ?? 15;
  const rawMessage = stream.statusMessage || 'Writing lesson...';
  const pillMessage =
    stream.phase === 'writing'
      ? rawMessage.replace(/^Writing:\s*/i, '').trim() || 'Writing lesson...'
      : rawMessage;

  if (minimized) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-stream-pill="active"
        className="lesson-stream-pill appear"
      >
        <div className="flex w-full min-w-0 items-center gap-2.5">
          <Spinner className="size-4 shrink-0 text-brand-gold-text" aria-hidden="true" />
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-brand-gold-text">
                {phaseLabel}
              </span>
              <span
                className="min-w-0 flex-1 truncate text-xs font-medium text-brand-text"
                title={rawMessage}
              >
                {pillMessage}
              </span>
            </div>
            <Progress
              value={progressValue}
              aria-label="Lesson generation progress"
              className="mt-1.5 h-1 w-full"
            />
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {autoScrollPaused && stream.hasTokens && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-xs"
                onClick={onResumeAutoScroll}
              >
                <ArrowDown className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Follow</span>
              </Button>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 text-brand-text-muted hover:text-brand-text"
              onClick={() => {
                setUserExpanded(true);
                setMinimized(false);
              }}
              aria-label="Expand status overlay"
              title="Expand status"
            >
              <Maximize2 className="size-3.5" />
            </Button>
            {progressValue < 100 && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 text-brand-text-muted hover:text-brand-bad"
                onClick={stream.cancel}
                aria-label="Cancel generation"
                title="Cancel generation"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lesson-stream-scrim" role="status" aria-live="polite" data-stream-overlay="expanded">
      <div className="lesson-stream-card appear">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-gold/15 text-brand-gold-text">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold-text">
                {phaseLabel}
              </p>
              <h2 className="text-base font-semibold text-brand-text">
                {stream.isRefresh ? 'Updating this lesson' : 'Writing your lesson live'}
              </h2>
            </div>
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0 text-brand-text-muted hover:text-brand-text"
            onClick={() => {
              setUserExpanded(false);
              setMinimized(true);
            }}
            aria-label="Minimize status overlay"
            title="Minimize to corner"
          >
            <Minimize2 className="size-4" />
          </Button>
        </div>

        <div className="mt-4 flex min-w-0 items-center gap-2.5 text-sm text-brand-text">
          <Spinner className="size-4 shrink-0 text-brand-gold-text" aria-hidden="true" />
          <span className="shimmer min-w-0 break-words font-medium">
            {stream.statusMessage || 'Preparing your lesson...'}
          </span>
        </div>

        <Progress
          value={progressValue}
          aria-label="Lesson generation progress"
          className="mt-3.5 h-1.5"
        />

        <p className="mt-3 text-xs leading-relaxed text-brand-text-muted">
          {stream.hasTokens
            ? 'Text is streaming onto the page behind this card. Minimize anytime to read along.'
            : 'Once writing begins, this card minimizes automatically so you can read right away.'}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {progressValue < 100 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={stream.cancel}
            >
              Cancel
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setUserExpanded(false);
              setMinimized(true);
            }}
          >
            <Minimize2 className="size-3.5" aria-hidden="true" />
            Minimize
          </Button>
        </div>
      </div>
    </div>
  );
};
