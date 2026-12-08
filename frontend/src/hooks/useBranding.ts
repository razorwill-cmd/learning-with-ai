import { useSyncExternalStore } from 'react';
import * as db from '../services/db';
import { setAppName } from './usePageTitle';

// The site's branding, fetched once and shared by every screen. The Branding panel announces a save with the
// lwa:branding-changed event (detail = the saved config). Each change also updates the tab's name and icon and
// the name an iPhone gives the home screen icon, so a new logo shows without a reload.
let current: db.BrandingConfig = db.DEFAULT_BRANDING;
let started = false;
const listeners = new Set<() => void>();

// All five images of an upload share one version, so the favicon's versioned address follows the logo's.
const VERSIONED_LOGO = /^\/api\/branding\/logo\.png\?v=(\d+)$/;
export const faviconHref = (logoUrl: string): string => {
  const m = VERSIONED_LOGO.exec(logoUrl);
  return m ? `/api/branding/favicon.png?v=${m[1]}` : '/api/branding/favicon';
};

const apply = (next: db.BrandingConfig) => {
  current = next;
  setAppName(next.appName);
  const icon = document.querySelector<HTMLLinkElement>('link[rel=icon]');
  const href = faviconHref(next.logoUrl);
  if (icon && icon.getAttribute('href') !== href) icon.setAttribute('href', href);
  document.querySelector('meta[name=apple-mobile-web-app-title]')?.setAttribute('content', next.appName);
  listeners.forEach(l => l());
};

const refetch = () => db.getBranding().then(apply).catch(() => undefined);

const start = () => {
  if (started) return;
  started = true;
  refetch();
  window.addEventListener('lwa:branding-changed', e => {
    const detail = (e as CustomEvent<db.BrandingConfig | undefined>).detail;
    if (detail) apply(detail);
    else refetch();
  });
};

const subscribe = (listener: () => void) => {
  start();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useBranding = (): db.BrandingConfig => useSyncExternalStore(subscribe, () => current);
