import { ArrowDown, ArrowUp, ListOrdered, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { Curriculum } from '../services/db';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';

export function OutlineEditor({ draft, change, preview, busy, disabled, topic, stale, error }: {
  draft?: Curriculum; change: (draft?: Curriculum) => void; preview: () => void;
  busy: boolean; disabled: boolean; topic: string; stale: boolean; error: string;
}) {
  const modules = draft?.modules || [];
  const update = (index: number, key: 'title' | 'description', value: string) => {
    if (draft) change({ ...draft, modules: modules.map((m, i) => i === index ? { ...m, [key]: value } : m) });
  };
  const move = (index: number, delta: number) => {
    if (!draft) return;
    const reordered = [...modules];
    reordered.splice(index + delta, 0, ...reordered.splice(index, 1));
    change({ ...draft, modules: reordered });
  };
  return <section aria-label="Curriculum editor" className="space-y-4 rounded-xl border border-primary/25 bg-gradient-to-br from-primary/10 to-transparent p-4 sm:p-5">
    <div>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><ListOrdered className="size-5 text-brand-gold-text" />Curriculum editor</h2>
      <p className="mt-1 text-sm text-brand-text-muted">{draft
        ? 'The course will use this order. The first module gets its lessons when you create the course.'
        : 'Preview the modules before you commit, write your own, or skip this step. A preview uses one AI outline request.'}</p>
    </div>
    {error && <p role="alert" className="text-sm text-brand-bad">{error}</p>}
    {!draft ? <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={preview} disabled={disabled || busy}><Sparkles />{busy ? 'Drafting outline…' : 'Preview with AI'}</Button>
      <Button type="button" variant="outline" disabled={disabled || busy}
        onClick={() => change({ title: topic.trim(), modules: [{ title: '', description: '' }] })}>Write my own outline</Button>
    </div> : <>
      {stale && <div role="alert" className="rounded-lg border border-brand-border bg-card p-3 text-sm">
        Your course settings changed. Keep this outline with the new settings or discard it and start again.
        <Button type="button" variant="link" onClick={() => change(draft)}>Keep outline</Button>
      </div>}
      <fieldset disabled={disabled || stale} className="min-w-0 space-y-3">
        <label className="block space-y-1 text-sm font-medium"><span>Course title</span>
          <Input value={draft.title} maxLength={300} required onChange={e => change({ ...draft, title: e.target.value })} />
        </label>
        {modules.map((m, i) => <div className="space-y-2 rounded-xl border border-brand-border bg-card p-3" key={i}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-xs font-semibold text-brand-text-muted">Module {i + 1} of {modules.length}</span>
            <div className="flex gap-1">
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move module ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move module ${i + 1} down`} disabled={i === modules.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove module ${i + 1}`} disabled={modules.length === 1}
                onClick={() => change({ ...draft, modules: modules.filter((_, n) => n !== i) })}><Trash2 /></Button>
            </div>
          </div>
          <Input aria-label={`Module ${i + 1} title`} value={m.title} maxLength={300} required placeholder="Module title" onChange={e => update(i, 'title', e.target.value)} />
          <Textarea aria-label={`Module ${i + 1} description`} rows={2} value={m.description} maxLength={2000} placeholder="What should this module teach?" onChange={e => update(i, 'description', e.target.value)} />
        </div>)}
        <Button type="button" variant="outline" disabled={modules.length >= 40} onClick={() => change({ ...draft, modules: [...modules, { title: '', description: '' }] })}><Plus />Add module</Button>
      </fieldset>
      <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => change()}>Discard outline</Button>
    </>}
  </section>;
}
