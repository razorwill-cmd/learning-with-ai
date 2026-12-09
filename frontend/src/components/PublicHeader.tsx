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
  <header data-shell="public" className="fixed inset-x-0 top-0 z-20 border-b border-brand-border bg-brand-bg/90 backdrop-blur">
    <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
      <button onClick={() => onNavigate('LANDING')} className="flex items-center gap-3">
        <BrandLogo branding={branding} className="h-8 w-8 rounded-lg" /><span className="font-display text-lg font-semibold">{branding.appName}</span>
      </button>
      <div className="flex items-center gap-1 sm:gap-2">
        <AppearanceButton variant="icon" />
        {currentView !== 'LOGIN' && <Button variant="ghost" className="px-3 text-brand-text-muted hover:text-brand-text" onClick={() => onNavigate('LOGIN')}>Sign in</Button>}
        {currentView !== 'REGISTER' && <Button variant="outline" className="hidden sm:inline-flex" onClick={() => onNavigate('REGISTER')}>Create account</Button>}
      </div>
    </div>
  </header>
  );
};
