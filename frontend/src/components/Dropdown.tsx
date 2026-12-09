import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { cn } from '@/src/lib/utils';

// shadcn's Select, used where the app had a native <select>. It takes the same props the app passed to those
// (value, onChange reading e.target.value, id, aria-label, disabled, required) and reads its <option> and <optgroup>
// children into Select items, so each call site only swaps the tag name.

type Option = { value: string; label: React.ReactNode; disabled?: boolean };
type Group = { label?: React.ReactNode; options: Option[] };

// Radix keeps "" to mean "nothing chosen", so an option whose value is "" gets this stand-in while it is in the Select.
const EMPTY = '__none__';
const inner = (v: string) => (v === '' ? EMPTY : v);
const outer = (v: string) => (v === EMPTY ? '' : v);

const read = (children: React.ReactNode, groups: Group[], into?: Group) => {
  React.Children.forEach(children, child => {
    if (!React.isValidElement(child)) return;
    const props = child.props as { value?: string | number; children?: React.ReactNode; disabled?: boolean; label?: React.ReactNode };
    if (child.type === React.Fragment) { read(props.children, groups, into); return; }
    if (child.type === 'optgroup') { const g: Group = { label: props.label, options: [] }; groups.push(g); read(props.children, groups, g); return; }
    if (child.type !== 'option') return;
    let group = into ?? groups[groups.length - 1];
    if (!group || group.label !== undefined) { group = { options: [] }; groups.push(group); } // loose options after a group start a new run
    const text = typeof props.children === 'string' ? props.children : '';
    group.options.push({ value: String(props.value ?? text), label: props.children, disabled: props.disabled });
  });
};

// The native selects carried field styling; the trigger brings its own, so only layout classes are kept.
const DROP = /^(field|field-sm|border(-\S+)?|bg-\S+|rounded(-\S+)?|p[xy]?-[\d.]+|shadow(-\S+)?|(focus|focus-visible|hover):\S+|outline(-\S+)?|ring(-\S+)?|appearance-none|cursor-pointer|transition(-\S+)?|text-brand\S*|text-sm|py-\S+|px-\S+)$/;
const layout = (className = '') => className.split(/\s+/).filter(c => c && !DROP.test(c)).join(' ');

interface DropdownProps {
  value: string | number;
  onChange?(e: { target: { value: string } }): void;
  id?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  title?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  onMouseDown?: React.MouseEventHandler<HTMLButtonElement>;
  children: React.ReactNode;
}

export const Dropdown: React.FC<DropdownProps> = React.memo(({ value, onChange, id, className, disabled, required, placeholder, title, onMouseDown, children, ...aria }) => {
  const groups = useMemo(() => {
    const out: Group[] = [];
    read(children, out);
    return out;
  }, [children]);
  const trigger = useRef<HTMLButtonElement>(null);
  const [shell, setShell] = useState(false); // inside the sidebar or top bar: the list takes their colours in Mixed
  useLayoutEffect(() => {
    setShell(Boolean(trigger.current?.closest('[data-shell]')));
  }, []);
  const small = /\bfield-sm\b|\btext-xs\b/.test(className || '');
  const full = /\bfield(-sm)?\b/.test(className || ''); // the app's field classes were full width; a bare select fits its text
  return (
    <Select value={inner(String(value))} onValueChange={v => onChange?.({ target: { value: outer(v) } })} disabled={disabled} required={required}>
      <SelectTrigger ref={trigger} id={id} title={title} onMouseDown={onMouseDown} {...aria}
        className={cn('gap-2 bg-background text-left aria-[invalid=true]:border-destructive', small ? 'h-8' : 'h-9', full ? 'w-full' : 'w-auto', layout(className))}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent data-shell={shell ? 'menu' : undefined} className="max-h-80">
        {groups.map((g, i) => (
          <SelectGroup key={i}>
            {g.label !== undefined && <SelectLabel>{g.label}</SelectLabel>}
            {g.options.map(o => <SelectItem key={o.value} value={inner(o.value)} disabled={o.disabled}>{o.label}</SelectItem>)}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
});
