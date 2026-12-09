import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { XIcon } from './icons/XIcon';
import { Button } from '@/src/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface ExplainerVideoModalProps {
  planId: string;
  lessonId: string;
  lessonTitle: string;
  onClose: () => void;
}

export const ExplainerVideoModal: React.FC<ExplainerVideoModalProps> = ({
  planId,
  lessonId,
  lessonTitle,
  onClose,
}) => {
  const [scene, setScene] = useState<db.ExplainerScene | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [stage, setStage] = useState<'script' | 'render' | 'ready' | 'error'>('script');
  const [error, setError] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string>('');

  const revokeUrl = () => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = '';
    }
  };

  const load = async (regenerate = false) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    revokeUrl();
    setVideoUrl('');
    setError('');
    if (regenerate) setScene(null); // don't show the old title, narration and steps while the new one is made
    setStage('script');
    try {
      const generated = await db.getLessonExplainer(planId, lessonId, regenerate);
      if (ctrl.signal.aborted) return;
      setScene(generated);
      setStage('render');
      const blob = await db.getLessonExplainerVideo(planId, lessonId, generated.version, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const nextUrl = URL.createObjectURL(blob);
      urlRef.current = nextUrl;
      setVideoUrl(nextUrl);
      setStage('ready');
    } catch (e: any) {
      if (ctrl.signal.aborted) return;
      setError(e?.message || 'Could not generate or render this explainer animation.');
      setStage('error');
    }
  };

  useEffect(() => {
    load(false);
    return () => {
      abortRef.current?.abort();
      revokeUrl();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, lessonId]);

  return (
    <Modal label="Animated concept explainer" onClose={onClose} className="flex max-h-[92vh] max-w-4xl flex-col overflow-hidden" outside={false} escape={false}>
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-brand-border px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">
              Animated explainer
            </p>
            <h2 className="truncate text-lg font-semibold">{scene?.title || lessonTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            {scene && (stage === 'ready' || stage === 'error') && (
              <Tooltip><TooltipTrigger asChild><Button variant="outline" className="px-3 py-1 text-xs"
                type="button"
                onClick={() => load(true)}
               
              >
                Regenerate
              </Button></TooltipTrigger><TooltipContent>Make a new animation for this lesson</TooltipContent></Tooltip>
            )}
            <Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={onClose} aria-label="Close explainer">
              <XIcon className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Video area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {stage === 'script' || stage === 'render' ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border border-brand-border bg-brand-well text-center p-6">
              <LoadingSpinner />
              <p className="text-sm font-medium text-brand-text">
                {stage === 'script' ? <span className="shimmer">Planning the animation…</span> : <span className="shimmer">Drawing the animation and narration…</span>}
              </p>
              <p className="max-w-md text-xs text-brand-text-muted">
                {stage === 'script'
                  ? 'Designing visual beats and voiceover for this lesson.'
                  : 'The first time takes a few seconds; after that it opens straight away.'}
              </p>
            </div>
          ) : stage === 'error' ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border border-brand-border bg-brand-well p-6 text-center">
              <p className="max-w-lg text-sm text-brand-text-muted">{error}</p>
              <Button className="px-4 py-2 text-sm" type="button" onClick={() => load(true)}>
                Try generating a new scene
              </Button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-brand-border bg-black">
              <video
                src={videoUrl}
                controls
                autoPlay
                playsInline
                className="aspect-video w-full"
              />
            </div>
          )}

          {scene?.narration && (
            <div className="rounded-xl border border-brand-border bg-brand-surface p-4">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">
                Narration
              </p>
              <p className="text-sm leading-relaxed text-brand-text">{scene.narration}</p>
            </div>
          )}

          {scene?.outline?.length ? (
            <div className="rounded-xl border border-brand-border bg-brand-surface">
              <button
                type="button"
                onClick={() => setShowSteps(v => !v)}
                aria-expanded={showSteps}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-brand-text-muted hover:text-brand-text"
              >
                <span>{showSteps ? 'Hide the scene steps' : `Show the scene steps (${scene.outline.length})`}</span>
                <span aria-hidden="true">{showSteps ? '▲' : '▼'}</span>
              </button>
              {showSteps && (
                <ol className="max-h-64 space-y-1 overflow-auto border-t border-brand-border p-4 text-xs leading-relaxed text-brand-text">
                  {scene.outline.map((line, i) => (
                    <li key={i} className="tabular-nums">{line}</li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}
        </div>
      </Modal>
  );
};
