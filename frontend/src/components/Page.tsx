import React from 'react';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';

export const PageHeader: React.FC<{ title: string; intro?: string; onBack?: () => void; children?: React.ReactNode }> = ({ title, intro, onBack, children }) => (
  <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
    <div className="flex items-center gap-4">
      {onBack && <button onClick={onBack} className="icon-btn flex-shrink-0" aria-label="Back" title="Back"><ArrowLeftIcon className="h-5 w-5" /></button>}
      <div><h1 className="text-3xl font-semibold tracking-tight">{title}</h1>{intro && <p className="mt-0.5 text-brand-text-muted">{intro}</p>}</div>
    </div>
    {children}
  </header>
);

export const Panel: React.FC<{ title?: string; intro?: string; className?: string; children: React.ReactNode }> = ({ title, intro, className = '', children }) => (
  <section className={`card p-5 ${className}`}>
    {title && <h2 className="text-lg font-semibold">{title}</h2>}
    {intro && <p className="mt-0.5 text-sm text-brand-text-muted">{intro}</p>}
    <div className={title || intro ? 'mt-4' : ''}>{children}</div>
  </section>
);
