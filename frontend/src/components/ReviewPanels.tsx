import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, ChevronDown, Clock, Layers, ListChecks, RotateCcw, Sparkles, Target } from 'lucide-react';
import { paths } from '../lib/paths';
import { shortTitle } from '../lib/progress';
import { plural, reviewMinutes } from '../lib/studyCalendar';
import { selectItems, sourceOf, type Item, type Round } from '../lib/reviewRound';
import { InlineCode } from './InlineCode';
import { Button } from './ui/button';
import './review.css';

export const QUICK = 10;

export function ReviewArtwork() {
  const id = useId();
  return <svg className="review-art" aria-hidden="true" viewBox="0 0 216 156" fill="none">
    <defs>
      <linearGradient id={id} x2=".7" y2="1">
        <stop stopColor="currentColor" stopOpacity=".6" /><stop offset=".48" stopColor="currentColor" stopOpacity=".16" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".35" />
      </linearGradient>
    </defs>
    <ellipse cx="107" cy="79" rx="100" ry="39" transform="rotate(-18 107 79)" stroke="currentColor" strokeDasharray="2 6" opacity=".55" />
    {[-18, -4, 10].map((angle, i) => <g key={angle} transform={`translate(${34 + i * 20} ${20 + i * 5}) rotate(${angle} 48 54)`}>
      <rect width="92" height="110" rx="14" fill="rgb(var(--surface))" fillOpacity=".82" />
      <rect width="92" height="110" rx="14" fill={`url(#${id})`} stroke="currentColor" opacity={.45 + .25 * i} />
      <path d="M6 39V15Q6 6 15 6H65" stroke="white" strokeOpacity=".5" strokeLinecap="round" />
      {i === 2 && <g stroke="currentColor" strokeLinecap="round">
        <circle cx="46" cy="43" r="20" strokeWidth="2" /><path d="m37 43 7 7 12-14" strokeWidth="4" strokeLinejoin="round" />
        <path d="M20 80h52M29 91h34" strokeWidth="4" opacity=".72" />
      </g>}
    </g>)}
    <path d="m182 32 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="currentColor" />
    <circle cx="24" cy="116" r="3" fill="currentColor" />
  </svg>;
}

type StartProps = {
  ready: Item[]; source: string; choose: (source: string) => void;
  start: (items: Item[], limit: number, source: string) => void; adaptive: boolean; overflow: number;
};

export function RoundPicker({ ready, source, choose, start, adaptive, overflow }: StartProps) {
  const sources = new Map<string, { name: string; count: number }>();
  for (const item of ready) {
    const key = sourceOf(item);
    const name = item.kind === 'flashcard' ? 'Flashcards' : shortTitle(item.card.planTitle);
    sources.set(key, { name, count: (sources.get(key)?.count ?? 0) + 1 });
  }
  const current = sources.has(source) ? source : '';
  const selected = selectItems(ready, current);
  const weak = selected.filter(x => x.kind === 'quiz' && x.card.weak).length;
  const flashcards = selected.filter(x => x.kind === 'flashcard').length;
  const size = selected.length;
  const filters = [['', { name: 'All items', count: ready.length }] as const, ...sources];
  return <section aria-label="Ready to review" className="review-picker">
    <div className="review-hero card">
      <div className="review-intro">
        <div>
          <p className="review-kicker"><Clock />About {reviewMinutes(size)} min in all</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">{plural(size, 'item')} ready</h2>
          <p className="mt-2 text-sm text-brand-text-muted">{plural(size - flashcards, 'question')} · {plural(flashcards, 'flashcard')}</p>
        </div>
        <ReviewArtwork />
      </div>
      <p className="review-guide">
        {adaptive ? <Sparkles /> : <Target />}
        {adaptive ? 'Adaptive practice changes the order based on your answers.' : weak
          ? weak === 1 ? 'One weak spot comes first.' : `${weak} are weak spots, so they come first.`
          : 'Take a short round or work through everything that’s ready.'}
      </p>
      <div className="review-start">
        {size > QUICK && <Button onClick={() => start(selected, QUICK, current)}>Quick round: 10 · about {reviewMinutes(QUICK)} min<ArrowRight /></Button>}
        {size > 5 && <Button variant={size > QUICK ? 'outline' : 'default'} onClick={() => start(selected, 5, current)}>Mini round: 5 · about {reviewMinutes(5)} min</Button>}
        <Button variant={size > 5 ? 'outline' : 'default'} onClick={() => start(selected, 0, current)}>Review all {size}</Button>
      </div>
      {overflow > 0 && <p className="mt-3 text-xs text-brand-text-muted">{plural(overflow, 'question')} beyond this batch. Finish a round to load more.</p>}
    </div>
    <div className="card min-w-0 rounded-2xl p-5">
      <h3 className="font-semibold">Choose what to review</h3>
      <ul className="review-sources" aria-label="From">
        {filters.map(([key, { name, count }]) => {
          const Icon = key === 'flashcards' ? Layers : key ? BookOpen : ListChecks;
          return <li key={key}><button aria-pressed={current === key} onClick={() => choose(key)}>
            <Icon /><span>{name}</span><strong>{count}</strong>{current === key && <Check />}
          </button></li>;
        })}
      </ul>
    </div>
  </section>;
}

export function RoundRecap({ round }: { round: Round }) {
  const guesses = [...round.recall.values()].filter(r => r.guessed).length;
  return <>
    <dl className="review-stats">
      <div><dt>Answered</dt><dd>{round.size}</dd></div>
      <div><dt>Missed</dt><dd>{round.missed.size}</dd></div>
      <div><dt>Guessed</dt><dd>{guesses}</dd></div>
      <div><dt>Skipped</dt><dd>{round.skipped}</dd></div>
    </dl>
    {!!round.recall.size && <section aria-label="Worth revisiting" className="review-recap">
      <h3 className="mb-3 flex items-center gap-2 font-semibold"><RotateCcw size={16} />Worth revisiting</h3>
      {[...round.recall].map(([key, { item, guessed, answer, explanation }]) => <details key={key}>
        <summary><span>{guessed ? 'Guessed' : 'Missed'}</span>
          <span><InlineCode text={item.kind === 'quiz' ? item.card.question : item.card.front} /></span><ChevronDown size={16} />
        </summary>
        <div>
          <p className="whitespace-pre-wrap font-semibold"><InlineCode text={answer} /></p>
          {explanation && <p className="mt-2 text-brand-text-muted"><InlineCode text={explanation} /></p>}
          {item.kind === 'quiz' && <Link className="mt-3 inline-block text-brand-gold-text hover:underline" to={paths.moduleOutline(item.card.planId, item.card.moduleId)}>Review module · {item.card.moduleTitle} →</Link>}
        </div>
      </details>)}
    </section>}
  </>;
}
