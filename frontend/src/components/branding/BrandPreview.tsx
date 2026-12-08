import React from 'react';
import { SiteLogoIcon } from '../icons/SiteLogoIcon';

// Small copies of the places the logo appears, drawn from the current crop before anything is saved.
interface Props { appName: string; logo: string | null; logoDark: string | null; favicon: string | null; phoneIcon: string | null }

const Tile: React.FC<{ id: string; label: string; children: React.ReactNode }> = ({ id, label, children }) => (
  <figure data-preview={id} className="min-w-0">
    {children}
    <figcaption className="mt-1.5 text-xs text-brand-text-muted">{label}</figcaption>
  </figure>
);

const Mark: React.FC<{ src: string | null; className: string }> = ({ src, className }) =>
  src ? <img src={src} alt="" className={`${className} object-contain`} /> : <SiteLogoIcon className={`${className} text-brand-gold`} />;

const ROW = 'flex h-20 items-center gap-2.5 rounded-md border border-brand-border px-3';

export const BrandPreview: React.FC<Props> = ({ appName, logo, logoDark, favicon, phoneIcon }) => (
  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
    <Tile id="sidebar" label="Sidebar (dark)">
      <div data-dark-preview className={`${ROW} bg-brand-sidebar`}>
        <Mark src={logoDark || logo} className="h-8 w-8 flex-shrink-0 rounded-lg" />
        <span className="truncate text-sm font-semibold">{appName}</span>
      </div>
    </Tile>
    <Tile id="sign-in" label="Sign-in card">
      <div className={`${ROW} bg-brand-surface`}>
        <Mark src={logo} className="h-8 w-8 flex-shrink-0 rounded-md" />
        <span className="truncate text-sm font-semibold">{appName}</span>
      </div>
    </Tile>
    <Tile id="landing" label="Landing header">
      <div className={`${ROW} bg-brand-bg`}>
        <Mark src={logo} className="h-8 w-8 flex-shrink-0 rounded-lg" />
        <span className="truncate font-display text-base font-semibold">{appName}</span>
      </div>
    </Tile>
    <Tile id="tab" label="Browser tab">
      <div className="flex h-20 items-end rounded-md border border-brand-border bg-brand-text/[.06] px-2 pt-5">
        <div className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-t-md bg-brand-surface px-2.5">
          <img src={favicon || '/icon.svg'} alt="" className="h-4 w-4 flex-shrink-0" />
          <span className="truncate text-xs">{appName}</span>
        </div>
      </div>
    </Tile>
    <Tile id="phone" label="Phone icon">
      <div className="flex h-20 items-center justify-center rounded-md border border-brand-border bg-brand-text/[.06]">
        <img src={phoneIcon || '/icon.svg'} alt="" className="h-[60px] w-[60px] rounded-[14px] shadow-card" />
      </div>
    </Tile>
  </div>
);
