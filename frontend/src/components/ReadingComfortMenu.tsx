import React, { useState } from 'react';
import { Switch } from '@/src/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import {
  DEFAULT_READING_COMFORT,
  loadReadingComfort,
  ReadingComfortPrefs,
  saveReadingComfort,
} from '../lib/readingComfort';
import { Button } from '@/src/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

export const ReadingComfortMenu: React.FC = React.memo(() => {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<ReadingComfortPrefs>(() => loadReadingComfort());

  const update = (patch: Partial<ReadingComfortPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveReadingComfort(next);
  };

  const activeCount =
    (prefs.dyslexia ? 1 : 0) +
    (prefs.highContrast ? 1 : 0) +
    (prefs.fontSize !== 'md' ? 1 : 0) +
    (prefs.width !== 'normal' ? 1 : 0);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip><TooltipTrigger asChild><PopoverTrigger asChild>
      <Button variant="outline" className={`px-3 py-1.5 ${activeCount > 0 ? 'border-brand-accent/60 text-brand-gold-text' : ''}`}
        type="button"
       
      >
        <span className="font-serif text-sm font-semibold">Aa</span>
        <span>Reading</span>
      </Button>
      </PopoverTrigger></TooltipTrigger><TooltipContent>Accessibility & reading comfort</TooltipContent></Tooltip>

        <PopoverContent align="end" className="w-72 space-y-4 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
              Reading comfort
            </span>
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => update(DEFAULT_READING_COMFORT)}
                className="text-xs text-brand-gold-text hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          {/* Font size */}
          <div>
            <p className="mb-1.5 text-xs text-brand-text-muted">Text size</p>
            <ToggleGroup type="single" value={String(prefs.fontSize)} variant="segmented" size="auto" className="grid grid-cols-4 gap-1 rounded-lg bg-brand-text/[.06] p-0.5 text-xs">
              {([['sm', 'S'], ['md', 'M'], ['lg', 'L'], ['xl', 'XL']] as const).map(([k, lbl]) => (
                <ToggleGroupItem value={String(k)}
                 
                  key={k}
                 
                  onClick={() => update({ fontSize: k })}
                  className="rounded-md py-1 font-medium"
                >
                  {lbl}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {/* Column width */}
          <div>
            <p className="mb-1.5 text-xs text-brand-text-muted">Line width</p>
            <ToggleGroup type="single" value={String(prefs.width)} variant="segmented" size="auto" className="grid grid-cols-3 gap-1 rounded-lg bg-brand-text/[.06] p-0.5 text-xs">
              {([['narrow', 'Narrow'], ['normal', 'Default'], ['wide', 'Wide']] as const).map(([k, lbl]) => (
                <ToggleGroupItem value={String(k)}
                 
                  key={k}
                 
                  onClick={() => update({ width: k })}
                  className="rounded-md py-1 font-medium"
                >
                  {lbl}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {/* Toggles */}
          <div className="space-y-2 border-t border-brand-border pt-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <div>
                <span className="font-medium text-brand-text">Dyslexia-friendly spacing</span>
                <p className="text-[11px] text-brand-text-muted">Wider letters, words &amp; line height</p>
              </div>
              <Switch checked={prefs.dyslexia} onCheckedChange={v => update({ dyslexia: v })} />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <div>
                <span className="font-medium text-brand-text">High-contrast mode</span>
                <p className="text-[11px] text-brand-text-muted">Crisper borders and brighter text</p>
              </div>
              <Switch checked={prefs.highContrast} onCheckedChange={v => update({ highContrast: v })} />
            </label>
          </div>
        </PopoverContent>
    </Popover>
  );
});
