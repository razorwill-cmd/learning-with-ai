import React from 'react';

// A short status line with shadcn's shimmer (see styles.css), in place of three pulsing dots.
export const LoadingSpinner: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <p role="status" className="shimmer py-1.5 text-sm text-muted-foreground">{label}</p>
);
