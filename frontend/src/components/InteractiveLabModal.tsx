import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';
import { XIcon } from './icons/XIcon';
import { renderMarkdown } from '../lib/markdown';
import { isDark } from '../lib/theme';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

interface InteractiveLabModalProps {
  planId: string;
  lessonId: string;
  lessonTitle: string;
  onClose: () => void;
}

export const InteractiveLabModal: React.FC<InteractiveLabModalProps> = ({
  planId,
  lessonId,
  lessonTitle,
  onClose,
}) => {
  const [lab, setLab] = useState<db.InteractiveLab | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);

  const load = (regenerate = false) => {
    setLoading(true);
    setError('');
    db.getLessonInteractiveLab(planId, lessonId, regenerate)
      .then(res => {
        setLab(res);
        setVersion(v => v + 1);
      })
      .catch((e: any) => setError(e?.message || 'Could not generate interactive lab.'))
      .finally(() => setLoading(false));
  };

  // The lab follows the light or dark theme, and reloads when it changes.
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(isDark()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, lessonId]);

  return (
    <Modal label="Interactive simulation lab" onClose={onClose} className={`flex flex-col overflow-hidden transition-all ${expanded ? 'h-[94vh] w-[96vw] max-w-6xl' : 'max-h-[90vh] max-w-4xl'}`} outside={false} escape={false}>
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-brand-border px-5 py-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-accent">
              Interactive Simulation Lab
            </p>
            <h2 className="truncate text-lg font-semibold">{lab?.title || lessonTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            {lab && !loading && (
              <>
                <Tooltip><TooltipTrigger asChild><Button variant="outline" className="px-3 py-1 text-xs"
                  type="button"
                  onClick={() => load(true)}
                 
                >
                  Regenerate
                </Button></TooltipTrigger><TooltipContent>Generate a fresh interactive simulation</TooltipContent></Tooltip>
                <Button variant="outline" className="hidden px-3 py-1 text-xs sm:inline-flex"
                  type="button"
                  onClick={() => setExpanded(v => !v)}
                >
                  {expanded ? 'Compact' : 'Expand'}
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon" className="text-muted-foreground" type="button" onClick={onClose} aria-label="Close">
              <XIcon className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col overflow-hidden p-4 sm:p-5">
          {loading ? (
            <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
              <LoadingSpinner />
              <p className="mt-3 text-sm text-brand-text-muted">
                Building your interactive simulation for <strong>{lessonTitle}</strong>…
              </p>
            </div>
          ) : error ? (
            <div className="space-y-3 py-8 text-center">
              <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>
              <Button variant="outline" className="px-4 py-2 text-sm" type="button" onClick={() => load(false)}>
                Try again
              </Button>
            </div>
          ) : lab ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {lab.instructions && (
                <div
                  className="prose max-w-none rounded-xl border border-brand-border bg-brand-surface-light/40 px-4 py-2.5 text-xs [&_p]:my-1 [&_ul]:my-1"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(lab.instructions) }}
                />
              )}
              <div className={`relative min-h-[420px] flex-1 overflow-hidden rounded-xl border border-brand-border ${dark ? 'bg-[#141518]' : 'bg-[#ebeae7]'}`}>
                <iframe
                  title={lab.title}
                  src={`/api/plans/${encodeURIComponent(planId)}/lessons/${encodeURIComponent(lessonId)}/lab/frame?v=${version}&theme=${dark ? 'dark' : 'light'}`}
                  sandbox="allow-scripts"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full border-0"
                />
              </div>
            </div>
          ) : null}
        </div>
      </Modal>
  );
};
