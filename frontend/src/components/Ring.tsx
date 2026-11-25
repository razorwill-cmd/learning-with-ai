import React from 'react';

export const Ring: React.FC<{ percent: number; size?: number }> = ({ percent, size = 48 }) => {
  const r = 20, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${percent}% complete`} className="flex-shrink-0">
      <circle cx="24" cy="24" r={r} fill="none" stroke="rgb(var(--border))" strokeWidth="4" />
      <circle cx="24" cy="24" r={r} fill="none" stroke={percent >= 100 ? 'rgb(var(--violet))' : 'rgb(var(--accent))'} strokeWidth="4" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, percent) / 100)} transform="rotate(-90 24 24)" style={{ transition: 'stroke-dashoffset .6s', opacity: percent > 0 ? 1 : 0 }} />
      <text x="24" y="28" textAnchor="middle" fontSize="12" fontWeight="600" fill="rgb(var(--text))">{percent}</text>
    </svg>
  );
};
