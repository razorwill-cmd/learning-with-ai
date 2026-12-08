import React, { useRef, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Panel } from './Page';
import { AppUser, Privacy } from '../types';

const DEFAULTS: Privacy = { nameSearch: 'everyone', emailSearch: 'everyone', invites: 'everyone', emailHint: true };
type Choice = { id: string; key: keyof Privacy; label: string; hint: string; options: [string, string][] };
const CHOICES: Choice[] = [
  { id: 'privacy-name', key: 'nameSearch', label: 'Who can find you by name', hint: 'When someone looks for people to invite to a course.', options: [['everyone', 'Everyone on this site'], ['nobody', 'No one']] },
  { id: 'privacy-email', key: 'emailSearch', label: 'Who can find you by your email', hint: 'Only when they type the whole address.', options: [['everyone', 'Anyone'], ['nobody', 'No one']] },
  { id: 'privacy-invites', key: 'invites', label: 'Who can invite you to a course', hint: 'With No one, you don’t show up in search at all.', options: [['everyone', 'Anyone'], ['nobody', 'No one']] },
  { id: 'privacy-hint', key: 'emailHint', label: 'Part of your email in search results', hint: 'Like a•••@example.com, so people can tell who’s who.', options: [['show', 'Show'], ['hide', 'Hide']] },
];

// Settings → Privacy: who can find you, and who can invite you. Each choice saves as soon as it changes, and only
// itself (the server merges it in), so quick changes can't overwrite each other; a failed save puts back only that one.
export const PrivacyPanel: React.FC<{ user: AppUser; onSave: (updates: Partial<AppUser>) => Promise<{ success: boolean; message: string }> }> = ({ user, onSave }) => {
  const [p, setP] = useState<Privacy>({ ...DEFAULTS, ...user.privacy });
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null);
  const saved = useRef<Privacy>({ ...DEFAULTS, ...user.privacy }); // what the account has
  const latest = useRef<Partial<Record<keyof Privacy, number>>>({}), count = useRef(0);
  const queue = useRef<Partial<Record<keyof Privacy, Promise<void>>>>({}); // saves of one choice go one after another
  const value = (c: Choice) => (c.key === 'emailHint' ? (p.emailHint ? 'show' : 'hide') : String(p[c.key]));
  const change = (c: Choice, v: string) => {
    const val = c.key === 'emailHint' ? v === 'show' : v;
    const n = ++count.current;
    latest.current[c.key] = n;
    setP(x => ({ ...x, [c.key]: val })); setNote(null);
    const save = async () => {
      const r = await onSave({ privacy: { [c.key]: val } as unknown as Privacy }); // a partial choice
      if (r.success) saved.current = { ...saved.current, [c.key]: val };
      if (latest.current[c.key] !== n) return; // a newer change to this choice decides what it shows
      if (r.success) setNote({ good: true, text: 'Saved.' });
      else { setP(x => ({ ...x, [c.key]: saved.current[c.key] })); setNote({ good: false, text: r.message || 'That didn’t save. Try again.' }); }
    };
    queue.current[c.key] = (queue.current[c.key] || Promise.resolve()).then(save, save);
  };
  return (
    <Panel title="Privacy" intro="Who can find you when they invite people to a course.">
      <div className="space-y-4">
        {CHOICES.map(c => (
          <div key={c.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <label htmlFor={c.id} className="min-w-0 text-sm">{c.label}<span className="block text-brand-text-muted">{c.hint}</span></label>
            <Dropdown id={c.id} value={value(c)} onChange={e => change(c, e.target.value)} className="field-sm sm:w-48 sm:flex-shrink-0">
              {c.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Dropdown>
          </div>
        ))}
      </div>
      <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm">{note && <span className={note.good ? 'text-brand-text-muted' : 'text-brand-bad'}>{note.text}</span>}</p>
    </Panel>
  );
};
