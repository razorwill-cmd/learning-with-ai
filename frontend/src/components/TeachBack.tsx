import React, { useId, useState } from 'react';
import * as db from '../services/db';
import { CheckIcon } from './icons/CheckIcon';
import { LightBulbIcon } from './icons/LightBulbIcon';
import { VoiceInputButton } from './VoiceInputButton';
import { Button } from '@/src/components/ui/button';
import { Textarea } from '@/src/components/ui/textarea';

const MIN_WORDS = 15;
const VERDICT: Record<db.TeachBackResult['verdict'], string> = { 'spot-on': 'Spot on', mostly: 'Mostly there', 'not-yet': 'Not yet' };
// Words in any language (Chinese and Japanese don't put spaces between them), counted as the server counts them.
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
const words = (t: string) => (segmenter ? [...segmenter.segment(t)].filter(s => s.isWordLike).length : t.split(/\s+/).filter(Boolean).length);

// After a written lesson: explain its main idea in your own words, and Claude checks it against the lesson.
// Optional, never needed to finish; one Claude call per check; nothing is saved.
export const TeachBack: React.FC<{ planId: string; lessonId: string }> = ({ planId, lessonId }) => {
  const id = useId();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<db.TeachBackResult | null>(null);
  const check = async () => {
    if (busy) return;
    if (words(text) < MIN_WORDS) return setError(`Write at least ${MIN_WORDS} words, so there’s enough to check.`);
    setBusy(true); setError(''); setResult(null);
    try { setResult(await db.teachBack(planId, lessonId, text)); }
    catch (e: any) { setError(e?.message || 'That didn’t work. Try again in a moment.'); }
    finally { setBusy(false); }
  };
  return (
    <section className="card mt-4 p-6 sm:px-10" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-lg font-semibold">Teach it back</h2>
      <p className="mt-1 max-w-[65ch] text-sm text-brand-text-muted">Explaining an idea is the surest way to find out whether you’ve got it. Explain the main idea of this lesson in your own words, as if to a friend.</p>
      <label htmlFor="teach-back" className="sr-only">Your explanation</label>
      <Textarea className="mt-4 resize-y text-[15px] leading-relaxed" id="teach-back" value={text} onChange={e => { setText(e.target.value); if (error) setError(''); }} rows={5} maxLength={3000}
        placeholder="The main idea is…" />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="outline" type="button" onClick={check} disabled={busy}>{busy ? <span className="shimmer">Checking…</span> : 'Check my explanation'}</Button>
        <VoiceInputButton
          compact={false}
          label="Speak explanation"
          disabled={busy}
          onTranscript={spoken => {
            setText(prev => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
            if (error) setError('');
          }}
        />
        <span className="text-xs text-brand-text-muted">{words(text)} words · uses one Claude call</span>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-brand-bad">{error}</p>}
      <div role="status" aria-live="polite">
        {result && (
          <div className="mt-5 rounded-xl border border-brand-border bg-brand-well p-5">
            <p className="text-base font-semibold">{VERDICT[result.verdict]}</p>
            {result.right.length > 0 && <>
              <h3 className="mt-3 text-sm text-brand-text-muted">What you got right</h3>
              <ul className="mt-1.5 space-y-1.5">{result.right.map((r, i) => <li key={i} className="flex gap-2 text-[15px]"><CheckIcon className="mt-1 h-4 w-4 flex-shrink-0 text-brand-good" />{r}</li>)}</ul>
            </>}
            {result.missing.length > 0 && <>
              <h3 className="mt-4 text-sm text-brand-text-muted">What’s missing or off</h3>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-6 text-[15px]">{result.missing.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </>}
            {result.tip && <p className="mt-4 flex gap-2 text-[15px]"><LightBulbIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand-gold-text" />{result.tip}</p>}
            <Button variant="outline" className="mt-4 px-4 py-2" type="button" onClick={() => setResult(null)}>Try again</Button>
          </div>
        )}
      </div>
    </section>
  );
};
