import React from 'react';

// A climbing path: each lesson is a step.
export const SiteLogoIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="currentColor" />
    <path d="M8 23h5v-5h5v-5h5V8" fill="none" stroke="rgb(var(--ink))" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
