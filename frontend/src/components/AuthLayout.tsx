import React from 'react';
import { useBranding } from '../hooks/useBranding';
import { BrandLogo } from './BrandLogo';
import { Input } from '@/src/components/ui/input';

export const AuthLayout: React.FC<{ title: string; intro: string; children: React.ReactNode }> = ({ title, intro, children }) => {
  const branding = useBranding();

  return (
    <div className="h-full overflow-y-auto px-4 pb-10 pt-24">
      <div className="card rise mx-auto w-full max-w-md p-7 sm:p-9">
        {(branding.logoUrl || branding.appName !== 'Learning with AI' || branding.tagline) && (
          <div className="mb-5 flex items-center gap-2.5">
            {branding.logoUrl && <BrandLogo branding={branding} className="h-8 w-8 rounded-md" />}
            <div>
              <p className="text-sm font-semibold">{branding.appName}</p>
              {branding.tagline && <p className="text-xs text-brand-text-muted">{branding.tagline}</p>}
            </div>
          </div>
        )}
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-brand-text-muted">{intro}</p>
        <div className="mt-7">{children}</div>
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
