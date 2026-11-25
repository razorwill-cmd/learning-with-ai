import React from 'react';
import { ProgressStep } from '../types';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';

interface Props { title: string; steps: ProgressStep[]; error?: string; onBack?: () => void }

export const LiveProgressView: React.FC<Props> = ({ title, steps, error, onBack }) => (
  <div className="page grid place-items-center">
    <div className="w-full max-w-md" aria-live="polite">
      <h2 className="text-3xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-2 text-brand-text-muted">{error ? 'It stopped before finishing.' : 'This usually takes 10 to 40 seconds. You can leave this page; it keeps going.'}</p>
      {!error && <div className="mt-6 h-1 overflow-hidden rounded-full bg-brand-border"><div className="sweep h-full w-1/3 rounded-full bg-brand-gold" /></div>}
      <ol className="mt-6 space-y-4">
        {steps.map((s, i) => (
          <li key={i} className={`flex items-center gap-3 ${s.status === 'pending' ? 'text-brand-text-muted' : ''}`}>
            <span className={`grid h-7 w-7 flex-shrink-0 place-items-center rounded-full border-2 ${s.status === 'complete' ? 'border-brand-good bg-brand-good/15 text-brand-good' : s.status === 'error' ? 'border-brand-bad text-brand-bad' : s.status === 'in-progress' ? 'animate-spin border-brand-gold border-t-transparent' : 'border-brand-border'}`}>
              {s.status === 'complete' && <CheckIcon className="h-4 w-4" />}
              {s.status === 'error' && <XMarkIcon className="h-4 w-4" />}
            </span>
            <span className="font-medium">{s.name}</span>
          </li>
        ))}
      </ol>
      {error && <div className="mt-6 space-y-4"><p className="notice-bad">{error}</p>{onBack && <button className="btn-quiet" onClick={onBack}>Continue</button>}</div>}
    </div>
  </div>
);
