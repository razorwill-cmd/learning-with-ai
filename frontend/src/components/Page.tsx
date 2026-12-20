import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { cn } from '@/src/lib/utils';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { Button } from '@/src/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

export const PageHeader: React.FC<{ title: string; intro?: string; onBack?: () => void; children?: React.ReactNode }> = ({ title, intro, onBack, children }) => (
  <header className="card page-banner page-heading mb-5 flex shrink-0 flex-wrap items-center justify-between gap-4 p-4 sm:px-6 sm:py-5">
    <div className="flex min-w-0 flex-[1_1_18rem] items-center gap-3 sm:gap-4">
      {onBack && <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="page-back shrink-0 rounded-xl" onClick={onBack} aria-label="Back"><ArrowLeftIcon className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent>Back</TooltipContent></Tooltip>}
      <div className="min-w-0 [overflow-wrap:anywhere]"><h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{title}</h1>{intro && <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-brand-text-muted">{intro}</p>}</div>
    </div>
    {children}
  </header>
);

export const Panel: React.FC<{ title?: string; intro?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ title, intro, action, className = '', children }) => (
  <Card asSection className={cn('min-w-0 [--card-spacing:1.25rem]', className)}>
    {(title || intro || action) && (
      <CardHeader className={action ? 'flex flex-row flex-wrap items-start justify-between gap-3 space-y-0' : undefined}>
        <div className="min-w-0 flex-1 space-y-1">
          {title && <CardTitle role="heading" aria-level={2} className="text-lg font-semibold">{title}</CardTitle>}
          {intro && <CardDescription>{intro}</CardDescription>}
        </div>
        {action && <div className="flex-shrink-0">{action}</div>}
      </CardHeader>
    )}
    <CardContent className="text-base">{children}</CardContent>
  </Card>
);
