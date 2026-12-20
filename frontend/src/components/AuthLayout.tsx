import React from 'react';
import { useBranding } from '../hooks/useBranding';
import { BrandLogo } from './BrandLogo';
import { Input } from '@/src/components/ui/input';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/card';
import { cn } from '@/src/lib/utils';

interface AuthLayoutProps {
  title: string;
  intro: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: 'sm' | 'md';
  children?: React.ReactNode;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  title,
  intro,
  action,
  footer,
  maxWidth = 'sm',
  children,
}) => {
  const branding = useBranding();
  const showBrandBar = Boolean(branding.logoUrl || branding.tagline);

  return (
    <div className="auth-canvas flex h-full flex-col items-center overflow-y-auto px-4 pb-8 pt-24">
      <div className="my-auto flex w-full shrink-0 flex-col items-center">
        {showBrandBar && (
          <div className="mb-5 flex flex-col items-center gap-1.5 text-center">
            {branding.logoUrl && <BrandLogo branding={branding} className="h-9 w-9 rounded-lg" />}
            {branding.tagline && <p className="max-w-sm text-sm text-muted-foreground">{branding.tagline}</p>}
          </div>
        )}
        <Card
          style={{ '--card-spacing': '1.5rem' } as React.CSSProperties}
          className={cn(
            'page-banner rise w-full',
            maxWidth === 'md' ? 'max-w-md' : 'max-w-sm',
          )}
        >
          <CardHeader>
            <CardTitle>
              <h1 className="text-2xl font-semibold leading-snug tracking-tight">{title}</h1>
            </CardTitle>
            <CardDescription>{intro}</CardDescription>
            {action && <CardAction>{action}</CardAction>}
          </CardHeader>
          {children !== undefined && <CardContent>{children}</CardContent>}
          {footer && <CardFooter className="flex-col gap-2">{footer}</CardFooter>}
        </Card>
      </div>
    </div>
  );
};

export const Field: React.FC<{ id: string; label: string; hint?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>> = ({ id, label, hint, ...rest }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
    <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
    {hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-brand-text-muted">{hint}</p>}
  </div>
);
