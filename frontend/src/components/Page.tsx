import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { cn } from '@/src/lib/utils';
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
  <Card asSection className={cn('min-w-0 [--card-spacing:1.25rem]', className)}>
    {(title || intro) && (
      <CardHeader>
        {title && <CardTitle role="heading" aria-level={2} className="text-lg font-semibold">{title}</CardTitle>}
        {intro && <CardDescription>{intro}</CardDescription>}
      </CardHeader>
    )}
    <CardContent className="text-base">{children}</CardContent>
  </Card>
);
