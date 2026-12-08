import React from 'react';
import * as db from '../services/db';
import { SiteLogoIcon } from './icons/SiteLogoIcon';

// The site's logo: the uploaded one (its dark version, if any, on dark surfaces; see .brand-logo-dark in
// styles.css), or the built-in mark when there is none.
export const BrandLogo: React.FC<{ branding: db.BrandingConfig; className?: string }> = ({ branding, className = '' }) => {
  if (!branding.logoUrl) return <SiteLogoIcon className={`${className} text-brand-gold`} />;
  const dark = branding.logoDarkUrl;
  return (
    <>
      <img src={branding.logoUrl} alt="" className={`brand-logo-light${dark ? ' has-dark' : ''} ${className} object-contain`} />
      {dark && <img src={dark} alt="" className={`brand-logo-dark ${className} object-contain`} />}
    </>
  );
};
