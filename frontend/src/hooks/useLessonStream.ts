import { useCallback, useEffect, useRef, useState } from 'react';
import * as db from '../services/db';

export type LessonStreamState = 'idle' | 'connecting' | 'streaming' | 'finalizing' | 'done' | 'error' | 'aborted';

export interface LessonStreamController {
  runId: number;
  state: LessonStreamState;
  phase: db.LessonStreamPhase | null;
  statusMessage: string;
  progress: number | null;
  markdown: string;
  hasTokens: boolean;
  error: string | null;
  retryable: boolean;
  isRefresh: boolean;
  isActive: boolean;
  start: (opts?: { refresh?: boolean }) => void;
  cancel: () => void;
  retry: () => void;
  reset: () => void;
}

interface UseLessonStreamOptions {
  planId: string;
  lessonId: string;
  onComplete: () => Promise<unknown> | void;
}

export const useLessonStream = ({ planId, lessonId, onComplete }: UseLessonStreamOptions): LessonStreamController => {
  const [ownerLessonId, setOwnerLessonId] = useState(lessonId);
  const [runId, setRunId] = useState(0);
  const [state, setState] = useState<LessonStreamState>('idle');
  const [phase, setPhase] = useState<db.LessonStreamPhase | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [hasTokens, setHasTokens] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(true);
  const [isRefresh, setIsRefresh] = useState(false);

  const controllerRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const markdownRef = useRef('');
  const rafRef = useRef<number | null>(null);
  const lastRefreshRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const flushMarkdown = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setMarkdown(markdownRef.current);
  }, []);

  const scheduleFlush = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setMarkdown(markdownRef.current);
    });
  }, []);

  const stopController = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.abort();
      controllerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Clean up any active stream and reset state when switching lessons or unmounting.
  // Resetting to 'idle' also keeps React StrictMode dev remounts able to auto-start cleanly.
  useEffect(() => {
    setOwnerLessonId(lessonId);
    return () => {
      runIdRef.current += 1;
      stopController();
      markdownRef.current = '';
      setState('idle');
      setPhase(null);
      setStatusMessage('');
      setProgress(null);
      setMarkdown('');
      setHasTokens(false);
      setError(null);
      setRetryable(true);
      setIsRefresh(false);
    };
  }, [planId, lessonId, stopController]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    stopController();
    markdownRef.current = '';
    setState('idle');
    setPhase(null);
    setStatusMessage('');
    setProgress(null);
    setMarkdown('');
    setHasTokens(false);
    setError(null);
    setRetryable(true);
    setIsRefresh(false);
  }, [stopController]);

  const start = useCallback((opts?: { refresh?: boolean }) => {
    const refresh = Boolean(opts?.refresh);
    lastRefreshRef.current = refresh;
    const nextRunId = ++runIdRef.current;
    stopController();

    const ac = new AbortController();
    controllerRef.current = ac;
    markdownRef.current = '';

    setOwnerLessonId(lessonId);
    setRunId(nextRunId);
    setIsRefresh(refresh);
    setState('connecting');
    setPhase('analyzing');
    setStatusMessage(refresh ? 'Preparing updated lesson...' : 'Preparing your lesson...');
    setProgress(8);
    setMarkdown('');
    setHasTokens(false);
    setError(null);
    setRetryable(true);

    let receivedTerminal = false;

    const run = async () => {
      try {
        await db.streamLessonGeneration(planId, lessonId, {
          refresh,
          signal: ac.signal,
          onEvent: event => {
            if (runIdRef.current !== nextRunId) return;
            if (event.type === 'status') {
              setPhase(event.phase);
              setStatusMessage(event.message);
              if (typeof event.progress === 'number') setProgress(event.progress);
              if (event.phase === 'finalizing') {
                flushMarkdown();
                setState('finalizing');
              } else if (event.phase === 'writing') {
                setState('streaming');
              }
            } else if (event.type === 'token') {
              if (!event.text) return;
              markdownRef.current += event.text;
              if (markdownRef.current.trim().length > 0) {
                setHasTokens(true);
                setState('streaming');
              }
              scheduleFlush();
            } else if (event.type === 'done') {
              receivedTerminal = true;
              // Lesson is already persisted; if hydration fails, retrying should load it rather than regenerating.
              lastRefreshRef.current = false;
              flushMarkdown();
              setProgress(100);
              setStatusMessage('Lesson ready');
              setState('finalizing');
              void Promise.resolve(onCompleteRef.current())
                .then(() => {
                  if (runIdRef.current === nextRunId) {
                    setState('done');
                  }
                })
                .catch(err => {
                  console.error('Refreshing streamed lesson failed', err);
                  if (runIdRef.current === nextRunId) {
                    setError('The lesson was saved, but refreshing the page failed. Try again to load the final version.');
                    setRetryable(true);
                    setState('error');
                  }
                });
            } else if (event.type === 'error') {
              receivedTerminal = true;
              flushMarkdown();
              setError(event.message || 'Lesson generation was interrupted.');
              setRetryable(event.retryable !== false);
              setState('error');
            }
          },
        });

        if (runIdRef.current !== nextRunId) return;
        if (!receivedTerminal && !ac.signal.aborted) {
          flushMarkdown();
          setError('The connection ended before the lesson finished. Your partial text is preserved below.');
          setRetryable(true);
          setState('error');
        }
      } catch (err: any) {
        if (runIdRef.current !== nextRunId) return;
        flushMarkdown();
        if (ac.signal.aborted || err?.name === 'AbortError') {
          setState('aborted');
          setStatusMessage('Generation stopped');
          return;
        }
        const status = typeof err?.status === 'number' ? err.status : 0;
        const canRetry = status === 0 || status === 408 || status === 429 || status >= 500;
        setError(err?.message || 'Lesson generation failed. Please try again.');
        setRetryable(canRetry);
        setState('error');
      } finally {
        if (controllerRef.current === ac) {
          controllerRef.current = null;
        }
      }
    };

    void run();
  }, [planId, lessonId, stopController, flushMarkdown, scheduleFlush]);

  const cancel = useCallback(() => {
    if (!controllerRef.current) return;
    runIdRef.current += 1;
    controllerRef.current.abort();
    controllerRef.current = null;
    flushMarkdown();
    setState('aborted');
    setStatusMessage('Generation stopped');
  }, [flushMarkdown]);

  const retry = useCallback(() => {
    start({ refresh: lastRefreshRef.current });
  }, [start]);

  // Synchronously isolate state when navigating directly from one lesson to another,
  // avoiding a 1-frame flash of the previous lesson's stream before the cleanup effect runs.
  const sameLesson = ownerLessonId === lessonId;
  const effectiveState: LessonStreamState = sameLesson ? state : 'idle';
  const isActive = effectiveState === 'connecting' || effectiveState === 'streaming' || effectiveState === 'finalizing';

  return {
    runId,
    state: effectiveState,
    phase: sameLesson ? phase : null,
    statusMessage: sameLesson ? statusMessage : '',
    progress: sameLesson ? progress : null,
    markdown: sameLesson ? markdown : '',
    hasTokens: sameLesson ? hasTokens : false,
    error: sameLesson ? error : null,
    retryable: sameLesson ? retryable : true,
    isRefresh: sameLesson ? isRefresh : false,
    isActive,
    start,
    cancel,
    retry,
    reset,
  };
};
