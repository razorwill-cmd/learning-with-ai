import React from 'react';

// A clipboard with a check mark: for knowledge checks.
export const ClipboardCheckIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 4.5H7.5A2.25 2.25 0 005.25 6.75v12A2.25 2.25 0 007.5 21h9a2.25 2.25 0 002.25-2.25v-12A2.25 2.25 0 0016.5 4.5H15" />
    <path d="M9 4.5A1.5 1.5 0 0110.5 3h3A1.5 1.5 0 0115 4.5v.75a.75.75 0 01-.75.75h-4.5A.75.75 0 019 5.25V4.5z" />
    <path d="M9 13.5l2.25 2.25L15.75 11" />
  </svg>
);
