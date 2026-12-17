import React from 'react';

// One measure, one bar each, with its number above and its name below. Nothing is hidden behind a hover.
export const Bars: React.FC<{ label: string; items: { key: string; name: string; full: string; value: number }[]; height?: number }> = ({ label, items, height = 96 }) => {
  const top = Math.max(1, ...items.map(i => i.value));
  return (
    <ul aria-label={label} className="flex items-end gap-1.5 sm:gap-2.5">
      {items.map(i => (
        <li key={i.key} aria-label={`${i.full}: ${i.value}`} title={`${i.full}: ${i.value}`} className="min-w-0 flex-1 text-center text-[11px] leading-none">
          <span aria-hidden="true" className={`tabular-nums ${i.value ? 'font-semibold text-brand-text' : 'text-brand-text-muted'}`}>{i.value}</span>
          <span aria-hidden="true" className="mt-1.5 flex items-end justify-center border-b border-brand-border" style={{ height }}>
            {i.value > 0 && <span data-bar className="block w-full max-w-9 rounded-t bg-brand-accent" style={{ height: Math.max(3, Math.round((i.value / top) * height)) }} />}
          </span>
          <span aria-hidden="true" className="mt-1.5 block whitespace-nowrap text-brand-text-muted">{i.name}</span>
        </li>
      ))}
    </ul>
  );
};
