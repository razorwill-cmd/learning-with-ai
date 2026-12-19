import React from 'react';

// Share the glass staircase with the installed app, inheriting the current accent.
export const SiteLogoIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
    <use href="/icon.svg#steps" />
  </svg>
);
