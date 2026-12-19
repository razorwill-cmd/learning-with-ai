import React from 'react';
import { AppearanceButton } from './Appearance';
import { BrandLogo } from './BrandLogo';
import { useBranding } from '../hooks/useBranding';
import { Button } from '@/src/components/ui/button';

type AuthView = 'LANDING' | 'LOGIN' | 'REGISTER';
interface Props { currentView: AuthView | 'RESET'; onNavigate: (view: AuthView) => void }

export const PublicHeader: React.FC<Props> = ({ currentView, onNavigate }) => {
  const branding = useBranding();
  return (
  <header data-shell="public" className="fixed inset-x-0 top-0 z-20 border-b border-brand-border bg-brand-bg/95">
    <div className="mx-auto flex h-16 max-w-[1264px] items-center justify-between px-5 sm:px-10">
      <button onClick={() => onNavigate('LANDING')} className="flex min-w-0 items-center gap-2 sm:gap-3">
        <BrandLogo branding={branding} className="size-9 shrink-0 rounded-lg" /><span className="truncate font-display text-base font-semibold sm:text-lg">{branding.appName}</span>
      </button>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <AppearanceButton variant="icon" />
        {currentView !== 'LOGIN' && <Button variant="ghost" className="px-3 text-brand-text-muted hover:text-brand-text" onClick={() => onNavigate('LOGIN')}>Sign in</Button>}
        {currentView !== 'REGISTER' && <Button variant="outline" className="hidden sm:inline-flex" onClick={() => onNavigate('REGISTER')}>Create account</Button>}
      </div>
    </div>
  </header>
  );
};
