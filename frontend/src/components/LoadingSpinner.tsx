import React from 'react';

export const LoadingSpinner: React.FC = () => (
  <div className="flex items-center gap-1.5 py-1.5" role="status" aria-label="Working">
    {[0, 1, 2].map(i => <span key={i} className="h-2 w-2 animate-pulse rounded-full bg-brand-gold" style={{ animationDelay: `${i * 0.2}s` }} />)}
  </div>
);
