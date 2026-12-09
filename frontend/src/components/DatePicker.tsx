import React, { useId, useState } from 'react';
import { CalendarIcon } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Calendar } from '@/src/components/ui/calendar';
import { Input } from '@/src/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import { cn } from '@/src/lib/utils';

// The app keeps dates as 'YYYY-MM-DD' strings (what <input type="date"> gave). These turn them into local
// Dates and back without the UTC shift that new Date('2026-12-08') would bring.
const toDate = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
};
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const show = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  placeholder?: string;
  small?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

// shadcn/ui Date Picker: an outline button that opens a Calendar in a Popover. Named by a label's id, the button
// reads as the label followed by the chosen date. A required picker keeps a hidden
// input in the form, so the browser still stops a submit while no date is chosen.
export const DatePicker: React.FC<DatePickerProps> = ({ id, value, onChange, min, max, required, placeholder = 'Pick a date', small, className, 'aria-label': ariaLabel, 'aria-labelledby': labelledBy }) => {
  const [open, setOpen] = useState(false);
  const autoId = useId();
  const buttonId = id ?? autoId;
  const date = toDate(value);
  const from = min ? toDate(min) : undefined;
  const to = max ? toDate(max) : undefined;
  return (
    <div className={cn('relative', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={buttonId} type="button" variant="outline" aria-label={ariaLabel}
            aria-labelledby={labelledBy ? `${labelledBy} ${buttonId}` : undefined}
            className={cn('w-full justify-start px-3 text-left font-normal', small && 'h-8 text-xs', !date && 'text-muted-foreground')}>
            <CalendarIcon className="size-4 opacity-60" aria-hidden="true" />
            {date ? show(date) : placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto overflow-hidden p-0" align="start">
          <Calendar
            mode="single"
            selected={date}
            defaultMonth={date ?? from}
            captionLayout="dropdown"
            startMonth={from}
            endMonth={to ?? new Date(new Date().getFullYear() + 5, 11)}
            disabled={[...(from ? [{ before: from }] : []), ...(to ? [{ after: to }] : [])]}
            onSelect={d => { onChange(d ? toIso(d) : ''); setOpen(false); }}
          />
        </PopoverContent>
      </Popover>
      {required && (
        <input tabIndex={-1} aria-hidden="true" required value={value} onChange={() => {}}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0" />
      )}
    </div>
  );
};

// shadcn's "date and time" pattern: a Date Picker beside a time box. Value is 'YYYY-MM-DDTHH:mm', as
// <input type="datetime-local"> gave.
export const DateTimePicker: React.FC<Omit<DatePickerProps, 'min' | 'max'> & { timeLabel?: string }> = ({ id, value, onChange, required, small, className, timeLabel = 'Time', ...aria }) => {
  const [d = '', t = ''] = value.split('T');
  const set = (nd: string, nt: string) => onChange(nd ? `${nd}T${nt || '09:00'}` : '');
  return (
    <div className={cn('flex gap-2', className)}>
      <DatePicker id={id} value={d} onChange={nd => set(nd, t)} required={required} small={small} className="min-w-0 flex-1" {...aria} />
      <Input type="time" aria-label={timeLabel} value={t.slice(0, 5)} required={required} onChange={e => set(d || toIso(new Date()), e.target.value)}
        className={cn('w-28 bg-background [&::-webkit-calendar-picker-indicator]:hidden', small && 'h-8 text-xs')} />
    </div>
  );
};
