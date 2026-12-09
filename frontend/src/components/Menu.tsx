import React, { useLayoutEffect, useRef, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import { cn } from '@/src/lib/utils';
import { Button, type ButtonProps } from '@/src/components/ui/button';

type Place = 'below-start' | 'below-end' | 'above-start';
const PLACE: Record<Place, { side: 'top' | 'bottom'; align: 'start' | 'end' }> = {
  'below-start': { side: 'bottom', align: 'start' }, 'below-end': { side: 'bottom', align: 'end' }, 'above-start': { side: 'top', align: 'start' },
};

// Shared look for a link or button inside a Menu: shadcn/ui's menu item.
export const menuItem = 'relative flex w-full cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0';

interface MenuProps {
  label: React.ReactNode;
  ariaLabel?: string;
  place?: Place;
  buttonClassName?: string;
  variant?: ButtonProps['variant'] | 'plain'; // 'plain': the caller styles the trigger itself
  size?: ButtonProps['size'];
  panelClassName?: string;
  children: React.ReactNode;
}

// A button that shows a small panel (shadcn/ui Popover) below or above it. Escape or a click outside closes it
// and puts focus back on the button; choosing a link or button inside closes it too. A menu that opens from the
// app's frame (sidebar, top bar) takes the frame's colours in Mixed, as the frame does.
export const Menu: React.FC<MenuProps> = React.memo(({ label, ariaLabel, place = 'below-end', buttonClassName, variant = 'outline', size, panelClassName = 'w-60', children }) => {
  const [open, setOpen] = useState(false);
  const [inShell, setInShell] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    setInShell(Boolean(button.current?.closest('[data-shell]')));
  }, []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {variant === 'plain'
          ? <button ref={button} type="button" className={buttonClassName} aria-label={ariaLabel}>{label}</button>
          : <Button ref={button} type="button" variant={variant} size={size} className={buttonClassName} aria-label={ariaLabel}>{label}</Button>}
      </PopoverTrigger>
      <PopoverContent
        data-shell={inShell ? 'menu' : undefined}
        side={PLACE[place].side}
        align={PLACE[place].align}
        className={cn('max-w-[calc(100vw-1rem)] p-1', panelClassName)}
        onClick={e => { const hit = (e.target as HTMLElement).closest('a, button'); if (hit && hit.getAttribute('role') !== 'switch') setOpen(false); }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
});
