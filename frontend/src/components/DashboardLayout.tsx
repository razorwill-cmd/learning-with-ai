import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Columns2, RectangleHorizontal, SlidersHorizontal } from 'lucide-react';
import { defaults, labels, readLayout, type Tile, type Widget } from '../lib/dashboard';
import { Button } from './ui/button';
import { Modal } from './Modal';
import { notify } from './Toast';
import './dashboard.css';

function EditLayout({ initial, save, cancel }: { initial: Tile[]; save: (items: Tile[]) => void; cancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const move = (from: number, to: number) => {
    const items = [...draft];
    items.splice(to, 0, ...items.splice(from, 1));
    setDraft(items);
  };
  const toggle = (index: number, key: 'hidden' | 'wide') => setDraft(draft.map((tile, i) =>
    index === i ? { ...tile, [key]: !tile[key] } : tile));
  return <Modal label="Customize dashboard" onClose={cancel} className="max-w-xl p-5">
    <h2 className="text-xl font-semibold">Customize dashboard</h2>
    <p className="my-3 text-sm text-brand-text-muted">Move sections, change their width or hide them. On phones, sections stack in order. Your layout stays in this browser.</p>
    <ol className="divide-y divide-brand-border">
      {draft.map(({ id, hidden, wide }, i) => <li className="flex flex-wrap items-center justify-between gap-1 py-2" key={id}>
        <span className={'min-w-24 flex-1 text-sm ' + (hidden ? 'text-brand-text-muted line-through' : 'font-medium')}>{labels[id]}</span>
        <div className="flex gap-0.5">
          <Button size="icon-sm" variant="ghost" aria-label={'Move ' + labels[id] + ' up'} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></Button>
          <Button size="icon-sm" variant="ghost" aria-label={'Move ' + labels[id] + ' down'} disabled={i === draft.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></Button>
          <Button size="icon-sm" variant={wide ? 'secondary' : 'ghost'} title="Full width" aria-label={'Full width for ' + labels[id]} aria-pressed={wide} disabled={hidden} onClick={() => toggle(i, 'wide')}>
            {wide ? <RectangleHorizontal /> : <Columns2 />}
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label={(hidden ? 'Show ' : 'Hide ') + labels[id]} onClick={() => toggle(i, 'hidden')}>{hidden ? <EyeOff /> : <Eye />}</Button>
        </div>
      </li>)}
    </ol>
    {draft.every(t => t.hidden) && <p role="alert" className="text-sm text-brand-bad">Keep at least one section visible.</p>}
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      <Button variant="ghost" size="sm" className="mr-auto" onClick={() => setDraft(defaults())}>Reset layout</Button>
      <Button variant="outline" size="sm" onClick={cancel}>Cancel</Button>
      <Button size="sm" disabled={draft.every(t => t.hidden)} onClick={() => save(draft)}>Save layout</Button>
    </div>
  </Modal>;
}

export function DashboardLayout({ userId, header, tiles }: {
  userId: string; header: (customize: ReactNode) => ReactNode; tiles: Record<Widget, ReactNode>;
}) {
  const key = 'lwa:dashboard:' + userId;
  const [layout, setLayout] = useState(() => {
    try { return readLayout(localStorage.getItem(key)); } catch { return defaults(); }
  });
  const [editing, setEditing] = useState(false);
  const save = (items: Tile[]) => {
    try { localStorage.setItem(key, JSON.stringify(items)); }
    catch { notify('Storage unavailable. Your layout will last until you leave this page.', 'error'); }
    setLayout(items);
    setEditing(false);
  };
  return <>
    {header(<Button variant="outline" className="h-8 rounded-full" onClick={() => setEditing(true)}><SlidersHorizontal />Customize</Button>)}
    {editing && <EditLayout initial={layout} save={save} cancel={() => setEditing(false)} />}
    <div className="dashboard-flow">
      {layout.filter(t => !t.hidden).map(({ id, wide }) => <div key={id} data-widget={id} data-wide={wide}>{tiles[id]}</div>)}
    </div>
  </>;
}
