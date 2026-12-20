import { useState } from 'react';
import { Brain, Trash2 } from 'lucide-react';
import { getTutorMemory, deleteTutorMemory, saveTutorMemory, type TutorProfile } from '../services/db';
import { messageOf } from '../lib/attempt';
import { Modal } from './Modal';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Switch } from './ui/switch';
import { notify } from './Toast';

export function TutorMemory({ draft }: { draft: string }) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<TutorProfile>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(false);
  const load = async () => {
    setOpen(true); setRemoving(false); setBusy(true); setError(''); setProfile(undefined);
    try {
      const prefs = await getTutorMemory();
      setProfile(prefs);
    } catch (e) { setError(messageOf(e, 'Could not load memory.')); }
    finally { setBusy(false); }
  };
  const save = async (remove: boolean) => {
    if (busy || !profile) return;
    setBusy(true); setError('');
    try {
      if (remove) await deleteTutorMemory();
      else await saveTutorMemory(profile);
      notify(remove ? 'Tutor memory deleted.' : profile.enabled ? 'Tutor memory enabled.' : 'Saved with memory off.');
      setOpen(false);
    } catch (e) { setError(messageOf(e, 'Could not update memory.')); }
    finally { setBusy(false); }
  };
  return <>
    <Button type="button" variant="ghost" size="sm" aria-label="Tutor memory" title="Tutor memory" className="size-8 rounded-full px-0 text-muted-foreground sm:w-auto sm:px-2"
      onClick={() => void load()}><Brain /><span className="hidden sm:inline">Memory</span></Button>
    {open && <Modal label="Tutor memory" outside={false} onClose={() => { if (!busy || !profile) setOpen(false); }} className="max-w-lg p-5">
      <div className="space-y-4 text-sm" onKeyDown={e => e.stopPropagation()}>
        <h2 className="flex items-center gap-2 text-xl font-semibold"><Brain className="size-5 text-brand-gold-text" />Tutor memory</h2>
        <p className="text-brand-text-muted">Save learning preferences to your account across chats and devices. When enabled, the app sends them to your configured AI provider with each tutor or interview message. Leave out sensitive information.</p>
        {error && <p role="alert" className="text-brand-bad">{error}</p>}
        {profile ? <>
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 font-medium">
              Use my memory<Switch aria-label="Use my memory" checked={profile.enabled} onCheckedChange={enabled => setProfile({ ...profile, enabled })} />
            </label>
            {([['goal', 'Learning goal', 'Learn enough Python to analyze a spreadsheet.', 300],
              ['preferences', 'Teaching preferences', 'Show a worked example before the theory.', 500],
              ['notes', 'Remember for next time', 'I understand loops. I need practice with dictionaries.', 1500]] as const).map(([key, label, hint, max]) =>
              <label className="block space-y-1" key={key}>
                <span className="flex justify-between gap-2 font-medium">{label}<span className="text-xs text-brand-text-muted">{profile[key].length}/{max}</span></span>
                <Textarea aria-label={label} placeholder={hint} rows={2} maxLength={max} value={profile[key]}
                  onChange={e => setProfile({ ...profile, [key]: e.target.value })} />
              </label>)}
            {draft.trim() && <Button type="button" size="sm" variant="outline" disabled={profile.notes.length + draft.trim().length + Number(!!profile.notes) > 1500}
              onClick={() => setProfile({ ...profile, notes: [profile.notes, draft.trim()].filter(Boolean).join('\n') })}>Add message draft to notes</Button>}
            <label className="flex items-center justify-between gap-3">
              Use current course progress<Switch aria-label="Use current course progress" disabled={!profile.enabled} checked={profile.useProgress}
                onCheckedChange={useProgress => setProfile({ ...profile, useProgress })} />
            </label>
            <p className="text-xs leading-relaxed text-brand-text-muted">Include up to six module names with quiz pass status and weak spot counts. New chat keeps these settings. Turning memory off keeps your notes without using them.</p>
          </fieldset>
          {removing ? <div className="space-y-2 rounded-xl border border-destructive/50 p-3">
            <p>Delete your saved preferences and memory notes? Your courses and progress will stay intact.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void save(true)}>Delete memory</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setRemoving(false)}>Keep memory</Button>
            </div>
          </div> : <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} className="mr-auto" onClick={() => setRemoving(true)}><Trash2 />Forget</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" disabled={busy} onClick={() => void save(false)}>Save memory</Button>
          </div>}
        </> : <div className="flex items-center gap-2">{busy ? <span role="status">Loading memory…</span> : <Button type="button" onClick={() => void load()}>Retry</Button>}
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Close</Button></div>}
      </div>
    </Modal>}
  </>;
}
