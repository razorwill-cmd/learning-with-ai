import React from 'react';
import { CheckIcon } from './icons/CheckIcon';

// A progress rail: dots on a line, shared by the lesson's contents (sidebar and phone sheet) and the lessons drawer.
export type Mark = 'done' | 'current' | 'todo';

// `on` is what the rail sits on, so a hollow dot hides the line behind it.
export const RailDot: React.FC<{ mark: Mark; on: 'page' | 'panel'; dim?: boolean }> = ({ mark, on, dim }) => {
  const fill = on === 'page' ? 'bg-brand-bg' : 'bg-brand-surface';
  const look = mark === 'done' ? 'bg-brand-gold text-brand-ink'
    : mark === 'current' ? `border-4 border-brand-gold ${fill}`
    : `border-[1.5px] ${fill} ${dim ? 'border-brand-text-muted/30' : 'border-brand-text-muted/50'}`;
  return (
    <span aria-hidden="true" data-mark={mark} className={`relative mt-[2px] grid h-[15px] w-[15px] flex-shrink-0 place-items-center rounded-full ${look}`}>
      {mark === 'done' && <CheckIcon className="h-2.5 w-2.5" />}
    </span>
  );
};

// The line from this item's dot to the next one. `left` puts it through the dot's centre; `size` matches the item's
// top padding (sm: py-1.5, md: py-2.5) so the first and last pieces stop at their dots.
const STOP = { sm: ['top-[14px]', 'h-[14px]'], md: ['top-[18px]', 'h-[18px]'] } as const;
export const RailLine: React.FC<{ first: boolean; last: boolean; left: string; size: 'sm' | 'md' }> = ({ first, last, left, size }) => (
  <span aria-hidden="true" data-rail-line className={`absolute w-px bg-brand-border ${left} ${first ? STOP[size][0] : 'top-0'} ${last ? STOP[size][1] : 'bottom-0'} ${first && last ? 'hidden' : ''}`} />
);
