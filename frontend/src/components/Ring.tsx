import React from 'react';

const R = 19.5;
const C = 2 * Math.PI * R;

// A course's progress as a crisp radial ring: full-circle track with rounded accent progress stroke and tabular percent.
// Uses pure SVG rather than Recharts so rendering dozens of course cards creates zero ResizeObservers or <style> tags.
export const Ring: React.FC<{ percent: number; size?: number }> = React.memo(({ percent, size = 48 }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={`${percent}% complete`}
      className="flex-shrink-0"
    >
      <circle cx="24" cy="24" r={R} fill="none" stroke="rgb(var(--border))" strokeWidth="4.5" />
      {clamped > 0 && (
        <circle
          cx="24"
          cy="24"
          r={R}
          fill="none"
          stroke="rgb(var(--accent))"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - clamped / 100)}
          transform="rotate(-90 24 24)"
        />
      )}
      <text
        x="24"
        y="24"
        textAnchor="middle"
        dominantBaseline="central"
        className="fill-foreground text-xs font-semibold tabular-nums"
      >
        {percent}
      </text>
    </svg>
  );
});
