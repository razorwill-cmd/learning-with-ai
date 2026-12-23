import { useLayoutEffect, useState, type ReactNode } from 'react';
import {
  GripVertical, GripHorizontal, ArrowDown, ArrowUp, Check, Eye, EyeOff, SlidersHorizontal, CalendarCheck, Target, LibraryBig, Sparkles,
  ChartNoAxesColumn, Network, Expand, Trophy, CalendarDays, MessagesSquare, RotateCcw, Monitor, Smartphone, type LucideIcon,
} from 'lucide-react';
import { availableLayout, defaults, labels, readLayout, reorderTiles, type Tile, type Widget } from '../lib/dashboard';
import { createPortal } from 'react-dom';
import { useDashboardDrag } from './useDashboardDrag';
import { Button } from './ui/button';
import { Modal } from './Modal';
import { notify } from './Toast';
import './dashboard.css';

const sections: Record<Widget, { icon: LucideIcon; description: string }> = {
  today: { icon: CalendarCheck, description: 'Daily tasks and your next lesson' },
  week: { icon: Target, description: 'Activity goal and 7-day chart' },
  courses: { icon: LibraryBig, description: 'Course cards, progress and search' },
  coach: { icon: Sparkles, description: 'AI suggestions and due reviews' },
  mastery: { icon: Network, description: 'Course modules and lesson progress' },
  scores: { icon: ChartNoAxesColumn, description: 'Score chart and table by module' },
  achievements: { icon: Trophy, description: 'XP, badges and milestones' },
  activity: { icon: CalendarDays, description: 'Study history heatmap' },
  community: { icon: MessagesSquare, description: 'Discussions and featured plans' },
};

type Sort = ReturnType<typeof useDashboardDrag>;

function DragFeedback({ sort }: { sort: Sort }) {
  const { announcement, drag } = sort;
  return <>
    <span className="sr-only" role="status">{announcement}</span>
    {drag && createPortal(<div aria-hidden="true" className="dash-drag-label" style={{
      left: Math.max(8, Math.min(drag.x + 12, window.innerWidth - 228)),
      top: drag.y > 76 ? drag.y - 68 : drag.y + 12,
    }}><GripVertical size={18} />{labels[drag.id]}</div>, document.body)}
  </>;
}

function LayoutPreview({ items, active, dashboard, sort }: { items: Tile[]; active?: Widget; dashboard: HTMLDivElement; sort: Sort }) {
  const [width, setWidth] = useState(0);
  const [device, setDevice] = useState<'desktop' | 'phone'>();
  useLayoutEffect(() => {
    const measure = () => setWidth(dashboard.getBoundingClientRect().width / parseFloat(getComputedStyle(document.documentElement).fontSize));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dashboard);
    return () => observer.disconnect();
  }, [dashboard]);
  // At less than 44rem even the smallest pair of auto tiles stacks.
  const stacked = width < 44;
  const phone = device ? device === 'phone' : stacked;
  const desktopWidth = stacked ? 87.5 : width;
  return <aside className="layout-preview" aria-label="Layout preview">
    <h3 className="font-semibold">Layout preview</h3>
    <div className="layout-choice my-3" role="group" aria-label="Preview screen size">
      <Button size="sm" variant="ghost" aria-pressed={!phone} onClick={() => setDevice('desktop')}><Monitor />Desktop</Button>
      <Button size="sm" variant="ghost" aria-pressed={phone} onClick={() => setDevice('phone')}><Smartphone />Phone</Button>
    </div>
    <div className="layout-model" data-phone={phone}>
      <div data-sort-group className="dashboard-flow" style={{ fontSize: `calc(100cqi / ${desktopWidth})` }}>
        {items.map(({ id, wide }) => {
          const Icon = sections[id].icon;
          return <div key={id} data-widget={id} data-wide={wide} data-active={active === id} data-moving={sort.drag?.id === id}>
            <button type="button" className="model-grip" {...sort.handle(id)} aria-label={'Reorder preview for ' + labels[id]} />
            <span><Icon aria-hidden="true" />{labels[id]}</span>
          </div>;
        })}
      </div>
      {!items.length && <p className="p-3 text-center text-sm">No sections visible</p>}
    </div>
    <p className="mt-3 text-sm text-brand-text-muted">
      {phone ? 'On phones, sections stack in the order shown.' : 'Auto lets sections share a row when space allows. Full row gives a section its own row.'}
    </p>
  </aside>;
}

function EditLayout({ initial, dashboard, save, cancel, previewLayout }: {
  initial: Tile[]; dashboard: HTMLDivElement; save: (items: Tile[]) => void; cancel: () => void; previewLayout: (items: Tile[]) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [preview, setPreview] = useState(false);
  const [active, setActive] = useState<Widget>();
  const sort = useDashboardDrag(draft, setDraft);
  const arranged = sort.drag?.items ?? draft;
  const visible = arranged.filter(t => !t.hidden);
  const move = (from: number, to: number) => {
    const id = draft[from].id;
    sort.move(id, reorderTiles(draft, id, draft[to].id, true), true);
  };
  const toggle = (index: number, key: 'hidden' | 'wide') => setDraft(draft.map((tile, i) =>
    index === i ? { ...tile, [key]: !tile[key] } : tile));
  return <Modal label="Customize dashboard" onClose={cancel} className="layout-editor flex max-w-[69rem] flex-col overflow-hidden sm:rounded-2xl">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border p-4 sm:px-6">
      <div>
        <h2 className="text-xl font-semibold">Customize dashboard</h2>
        <p className="mt-1 text-sm text-brand-text-muted">Drag a handle or a preview tile to rearrange sections.</p>
      </div>
      <span className="text-sm font-medium text-brand-gold-text" aria-live="polite">{visible.length} of {draft.length} visible</span>
      <Button className="lg:hidden" size="sm" variant="outline" aria-pressed={preview} onClick={() => setPreview(!preview)}>
        {preview ? <><SlidersHorizontal />Edit sections</> : <><Eye />Preview</>}
      </Button>
    </header>
    <DragFeedback sort={sort} />
    <div className="layout-body" data-preview={preview}>
      <div className="layout-list">
        <div className="layout-columns" aria-hidden="true">
          <span>Section</span><span>Move</span><span>Width</span><span>Visibility</span>
        </div>
        <ol data-sort-group className="grid gap-2">
          {arranged.map(({ id, hidden, wide }, i) => {
            const { icon: Icon, description } = sections[id];
            const name = labels[id];
            return <li key={id} className="layout-row" data-hidden={hidden} data-widget={id} data-moving={sort.drag?.id === id}
              onMouseEnter={() => setActive(id)} onMouseLeave={() => setActive(undefined)}
              onFocus={() => setActive(id)} onBlur={() => setActive(undefined)}>
              <div className="layout-name">
                <button type="button" className="list-grip" {...sort.handle(id, true)}><GripVertical size={18} /></button>
                <Icon aria-hidden="true" />
                <div><h3 className="text-sm font-semibold">{name}</h3>
                  <p className="text-xs text-brand-text-muted">{description}</p></div>
              </div>
              <div className="flex gap-1">
                <Button size="icon" variant="outline" title="Move up" aria-label={'Move ' + name + ' up'} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp /></Button>
                <Button size="icon" variant="outline" title="Move down" aria-label={'Move ' + name + ' down'} disabled={i === draft.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></Button>
              </div>
              <div className="layout-choice" role="group" aria-label={'Width for ' + name}>
                <Button size="sm" variant="ghost" aria-label={'Auto width for ' + name} aria-pressed={!wide} disabled={hidden} onClick={() => wide && toggle(i, 'wide')}>{!wide && <Check />}Auto</Button>
                <Button size="sm" variant="ghost" aria-label={'Full width for ' + name} aria-pressed={wide} disabled={hidden} onClick={() => !wide && toggle(i, 'wide')}>{wide && <Check />}Full row</Button>
              </div>
              <Button className="layout-visibility" variant="ghost" size="sm" aria-label={(hidden ? 'Show ' : 'Hide ') + name}
                title={(hidden ? 'Show ' : 'Hide ') + name} onClick={() => toggle(i, 'hidden')}>
                {hidden ? <><EyeOff />Hidden</> : <><Eye />Visible</>}
              </Button>
            </li>;
          })}
        </ol>
      </div>
      <LayoutPreview dashboard={dashboard} items={visible} active={sort.drag?.id ?? active} sort={sort} />
    </div>
    <footer className="border-t border-brand-border p-3 sm:px-6">
      {!visible.length && <p role="alert" className="mb-2 text-sm text-brand-bad">Keep at least one section visible.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className="mr-auto px-1" onClick={() => setDraft(availableLayout(defaults(), initial.some(t => t.id === 'scores')))}><RotateCcw className="hidden sm:block" />Reset layout</Button>
        <Button variant="outline" className="layout-full-size px-3" disabled={!visible.length} onClick={() => previewLayout(draft)}><Expand />Full-size preview</Button>
        <Button variant="outline" className="px-3" onClick={cancel}>Cancel</Button>
        <Button className="px-3" disabled={!visible.length} onClick={() => save(draft)}>Save layout</Button>
      </div>
    </footer>
  </Modal>;
}

export function DashboardLayout({ userId, header, tiles }: {
  userId: string; header: (customize: ReactNode) => ReactNode; tiles: Record<Widget, ReactNode>;
}) {
  const key = 'lwa:dashboard:' + userId;
  const [layout, setLayout] = useState(() => {
    try { return readLayout(localStorage.getItem(key)); } catch { return defaults(); }
  });
  const [dashboard, setDashboard] = useState<HTMLDivElement | null>(null);
  const [editor, setEditor] = useState<{ items: Tile[]; fullSize: boolean } | null>(null);
  const available = availableLayout(layout, !!tiles.scores);
  const preview = editor?.fullSize ? editor.items : null;
  const sort = useDashboardDrag(preview ?? available, items => setEditor({ items, fullSize: true }));
  const cancel = () => setEditor(null);
  const save = (items: Tile[]) => {
    const stored = [...items];
    const chart = layout.findIndex(t => t.id === 'scores');
    if (chart >= 0 && !items.some(t => t.id === 'scores')) stored.splice(chart, 0, layout[chart]);
    try { localStorage.setItem(key, JSON.stringify(stored)); }
    catch { notify('Storage unavailable. Your layout will last until you leave this page.', 'error'); }
    setLayout(stored);
    cancel();
  };
  return <>
    {header(<Button variant="outline" className="h-8 rounded-full" onClick={() => setEditor({ items: preview ?? available, fullSize: false })}><SlidersHorizontal />Customize</Button>)}
    {editor && !editor.fullSize && dashboard && <EditLayout initial={editor.items} dashboard={dashboard} save={save} cancel={cancel}
      previewLayout={items => setEditor({ items, fullSize: true })} />}
    <div ref={setDashboard} data-sort-group className="dashboard-flow dashboard-cards" data-arranging={!!preview || !!sort.drag}>
      {(sort.drag?.items ?? preview ?? available).filter(t => !t.hidden).map(({ id, wide }) =>
        <div key={id} data-widget={id} data-wide={wide} data-moving={sort.drag?.id === id}>
          <button type="button" className="card-grip" {...sort.handle(id)}><GripHorizontal size={18} /></button>
          <div className="contents" inert={!!preview || !!sort.drag}>{tiles[id]}</div>
        </div>)}
    </div>
    <DragFeedback sort={sort} />
    {preview && <section aria-label="Dashboard preview" className="card sticky bottom-2 z-10 flex flex-wrap items-center justify-end gap-2 p-3 shadow-lg">
      <strong className="mr-auto text-sm">Drag cards to rearrange · Not saved</strong>
      <Button variant="outline" size="sm" onClick={() => setEditor({ items: preview, fullSize: false })}><SlidersHorizontal />Edit sections</Button>
      <Button variant="ghost" size="sm" onClick={cancel}>Cancel</Button>
      <Button size="sm" onClick={() => save(preview)}>Save layout</Button>
    </section>}
  </>;
}
