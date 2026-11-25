import React, { useId } from 'react';

const polar = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; };
const arc = (from: number, to: number, r: number) => {
  const [x1, y1] = polar(from, r), [x2, y2] = polar(to, r);
  return `M${x1} ${y1}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
};
const angle = (v: number) => -135 + (v / 100) * 270;

export const ScoreGauge: React.FC<{ value: number | null }> = ({ value }) => (
  <svg viewBox="0 0 200 190" className="mx-auto w-full max-w-[220px]" role="img" aria-label={value === null ? 'No quiz passed yet' : `Quiz average ${value} percent. The pass mark is 70.`}>
    <path d={arc(-135, 135, 82)} fill="none" stroke="rgb(var(--text) / .1)" strokeWidth="10" strokeLinecap="round" />
    {value !== null && value > 0 && <path d={arc(-135, angle(value), 82)} fill="none" stroke="rgb(var(--accent))" strokeWidth="10" strokeLinecap="round" />}
    {Array.from({ length: 41 }, (_, i) => {
      const big = i % 8 === 0, d = -135 + i * 6.75, [x1, y1] = polar(d, 70), [x2, y2] = polar(d, big ? 62 : 66);
      return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgb(var(--muted))" strokeWidth={big ? 1.6 : 0.8} opacity={big ? 0.9 : 0.5} />;
    })}
    {[0, 20, 40, 60, 80, 100].map(n => { const [x, y] = polar(angle(n), 51); return <text key={n} x={x} y={y + 3.5} textAnchor="middle" fontSize="10" fill="rgb(var(--muted))">{n}</text>; })}
    {(() => { const [x1, y1] = polar(angle(70), 75), [x2, y2] = polar(angle(70), 92); return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgb(var(--text))" strokeWidth="2.5"><title>Pass mark: 70</title></line>; })()}
    {value !== null && <g transform={`rotate(${angle(value)} 100 100)`} style={{ transition: 'transform .6s' }}><path d="M100 58l4.5 42h-9z" fill="rgb(var(--accent))" /></g>}
    <circle cx="100" cy="100" r="6" fill="rgb(var(--text))" />
    <text x="100" y="176" textAnchor="middle" fontSize="22" fontWeight="500" fill="rgb(var(--text))">{value === null ? '–' : `${value}%`}</text>
  </svg>
);

export const FillGauge: React.FC<{ percent: number; caption: string }> = ({ percent, caption }) => {
  const id = useId().replace(/:/g, '');
  const y = 180 - (160 * Math.min(100, percent)) / 100;
  const wave = (dy: number, amp: number) => `M20 ${y + dy}C60 ${y + dy - amp} 80 ${y + dy + amp} 110 ${y + dy}S160 ${y + dy - amp} 180 ${y + dy}V190H20Z`;
  return (
    <svg viewBox="0 0 200 190" className="mx-auto w-full max-w-[220px]" role="img" aria-label={`${percent} percent complete, ${caption}`}>
      <clipPath id={id}><circle cx="100" cy="100" r="78" /></clipPath>
      <circle cx="100" cy="100" r="78" fill="rgb(var(--text) / .06)" />
      {percent > 0 && <g clipPath={`url(#${id})`}><path d={wave(-6, 10)} fill="rgb(var(--amber) / .35)" /><path d={wave(0, -10)} fill="rgb(var(--amber))" /></g>}
      <circle cx="100" cy="100" r="85" fill="none" stroke="rgb(var(--muted))" strokeOpacity=".6" strokeWidth="4" strokeDasharray="1 6" />
      <g><rect x="52" y="76" width="96" height="50" rx="16" fill="rgb(var(--surface) / .88)" /><text x="100" y="101" textAnchor="middle" fontSize="22" fontWeight="500" fill="rgb(var(--text))">{percent}%</text><text x="100" y="117" textAnchor="middle" fontSize="11" fill="rgb(var(--muted))">{caption}</text></g>
    </svg>
  );
};

// Passed quizzes only: one hue, pass line marked, value on hover or focus, names in the table below.
export const ScoreBars: React.FC<{ scores: { label: string; score: number }[] }> = ({ scores }) => (
  <div>
    <div className="relative flex h-40 items-end gap-[2px] border-b border-brand-border pl-8">
      {[0, 25, 50, 75, 100].map(n => <span key={n} className="absolute left-0 translate-y-1/2 text-[11px] text-brand-text-muted" style={{ bottom: `${n}%` }}>{n}</span>)}
      <span className="pointer-events-none absolute left-8 right-0 border-t border-dashed border-brand-text-muted/60" style={{ bottom: '70%' }}><span className="absolute -top-4 right-0 text-[11px] text-brand-text-muted">Pass 70</span></span>
      {scores.map((s, i) => (
        <button key={i} type="button" className="group relative flex h-full max-w-[26px] flex-1 items-end" aria-label={`${s.label}: ${s.score}%`}>
          <span className="block w-full rounded-t bg-brand-violet transition group-hover:brightness-125" style={{ height: `${Math.max(2, s.score)}%` }} />
          <span className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden w-max max-w-[200px] rounded-xl bg-brand-text px-3 py-2 text-left text-xs text-brand-bg group-hover:block group-focus-visible:block">{s.label}<br /><b>{s.score}%</b></span>
        </button>
      ))}
    </div>
    <details className="mt-3 text-sm"><summary className="cursor-pointer text-brand-text-muted">Show as a table</summary>
      <table className="mt-2 w-full"><tbody>{scores.map((s, i) => <tr key={i} className="border-t border-brand-border"><td className="py-1.5">{s.label}</td><td className="py-1.5 text-right tabular-nums">{s.score}%</td></tr>)}</tbody></table>
    </details>
  </div>
);
