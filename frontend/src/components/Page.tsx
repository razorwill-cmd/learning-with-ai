import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { cn } from '@/src/lib/utils';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { Button } from '@/src/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

export const PageHeader: React.FC<{ title: string; intro?: string; onBack?: () => void; children?: React.ReactNode }> = ({ title, intro, onBack, children }) => (
  <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
    <div className="flex items-center gap-4">
      {onBack && <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="text-muted-foreground flex-shrink-0" onClick={onBack} aria-label="Back"><ArrowLeftIcon className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent>Back</TooltipContent></Tooltip>}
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
