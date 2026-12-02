import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as db from '../services/db';
import { holdInert } from '../lib/inert';
import { Avatar } from './Avatar';
import { XIcon } from './icons/XIcon';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Row = { kind: 'person'; person: db.Person } | { kind: 'email'; email: string };
const LABEL: Record<db.Person['status'], string> = { invite: 'Invite', invited: 'Invited', member: 'In this course' };

// Invite someone to a course: type part of a name, or a whole email. Results follow each person's privacy choices;
// picking one sends the same in-app invite as before, which they accept from their Invitations.
export const InviteDialog: React.FC<{ planId: string; onClose: () => void }> = ({ planId, onClose }) => {
  const id = useId();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<db.Person[]>([]);
  const [searched, setSearched] = useState('');
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(''); // the row being invited
  const [searchError, setSearchError] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);

  // (onClose must be stable — the course page passes a useCallback — or focus would jump back on every render.)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null; // read before the page behind is made inert
    const release = root.current ? holdInert(root.current) : () => {};
    input.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { release(); document.removeEventListener('keydown', key); back?.focus?.(); };
  }, [onClose]);

  // A short pause after typing, and only the latest answer counts.
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setPeople([]); setSearched(''); setSearchError(''); return; }
    let live = true;
    const wait = setTimeout(() => db.searchPeople(planId, t)
      .then(r => { if (live) { setPeople(r); setSearched(t); setSearchError(''); setActive(0); } })
      .catch((e: any) => { if (live) { setPeople([]); setSearched(t); setSearchError(e?.status === 429 ? e.message : 'Search didn’t work. Check your connection and try again.'); } }), 250);
    return () => { live = false; clearTimeout(wait); };
  }, [q, planId]);

  const typed = q.trim();
  const rows: Row[] = [...people.map(person => ({ kind: 'person' as const, person })), ...(EMAIL.test(typed) && searched === typed && !people.length ? [{ kind: 'email' as const, email: typed }] : [])];
  const usable = (r: Row) => r.kind === 'email' || r.person.status === 'invite';
  const optionId = (i: number) => `${id}-opt-${i}`;
  const rowKey = (r: Row) => (r.kind === 'person' ? r.person.id : 'email');
  // Arrow keys move the highlight; keep it in view in the scrolling list.
  useEffect(() => { document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, id]);

  const invite = async (r: Row) => {
    if (busy || !usable(r)) return;
    setBusy(rowKey(r)); setError(''); setNote('');
    try {
      const res = await db.invitePerson(planId, r.kind === 'person' ? { userId: r.person.id } : { inviteeEmail: r.email });
      if (r.kind === 'person') { setPeople(ps => ps.map(p => (p.id === r.person.id ? { ...p, status: 'invited' } : p))); setNote(`Invite sent to ${r.person.name}. They’ll see it in their Invitations.`); }
      else setNote(res.message);
    } catch (e: any) { setError(e?.message || 'The invite could not be sent. Try again.'); }
    finally { setBusy(''); }
  };
  const keys = (e: React.KeyboardEvent) => {
    if (!rows.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setActive(a => (a + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[active]) invite(rows[active]); }
  };

  return createPortal(
    <div ref={root} className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 backdrop-blur-md sm:items-start sm:p-4 sm:pt-[12vh]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Invite someone" className="appear w-full rounded-t-[14px] border border-brand-border bg-brand-surface p-5 text-brand-text shadow-float sm:max-w-md sm:rounded-[14px]">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Invite someone</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-full bg-brand-surface-light text-brand-text-muted hover:text-brand-text"><XIcon className="h-4 w-4" /></button>
        </div>
        <p className="mt-1 text-sm text-brand-text-muted">They’ll get an invite in the app, and can study this course with you, sharing progress.</p>
        <label htmlFor="invite-search" className="sr-only">Search by name, or type a whole email</label>
        <input ref={input} id="invite-search" type="search" value={q} onChange={e => { setQ(e.target.value); setNote(''); setError(''); }} onKeyDown={keys}
          role="combobox" aria-expanded={rows.length > 0} aria-controls={`${id}-list`} aria-activedescendant={rows[active] ? optionId(active) : undefined} aria-autocomplete="list"
          placeholder="Search by name, or type a whole email" autoComplete="off" spellCheck={false} className="field-sm mt-4" />
        <ul id={`${id}-list`} role="listbox" aria-label="People" className="mt-2 max-h-72 overflow-y-auto">
          {rows.map((r, i) => {
            const on = i === active, ok = usable(r);
            return (
              <li key={rowKey(r)} id={optionId(i)} role="option" aria-selected={on} aria-disabled={!ok || undefined}
                onClick={() => invite(r)} onMouseMove={() => setActive(i)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 ${ok ? 'cursor-pointer' : ''} ${on ? 'bg-brand-text/[.07]' : ''}`}>
                {r.kind === 'person'
                  ? <><Avatar avatar={r.person.avatar} className="h-8 w-8 flex-shrink-0" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.person.name}</span>{r.person.emailHint && <span className="block truncate text-xs text-brand-text-muted">{r.person.emailHint}</span>}</span>
                      <span className={`flex-shrink-0 text-sm ${ok ? 'text-brand-gold-text' : 'text-brand-text-muted'}`}>{busy === rowKey(r) ? 'Sending…' : LABEL[r.person.status]}</span></>
                  : <span className="min-w-0 flex-1 truncate text-sm">{busy === rowKey(r) ? 'Sending… ' : 'Invite '}<span className="font-medium">{r.email}</span></span>}
              </li>
            );
          })}
        </ul>
        <div role="status" aria-live="polite" className="text-sm">
          {searched && searched === typed && searchError && <p className="px-3 py-2 text-brand-bad">{searchError}</p>}
          {searched && searched === typed && !searchError && !rows.length && <p className="px-3 py-2 text-brand-text-muted">No one found. Try a different name, or type their whole email.</p>}
          {note && <p className="notice-good mt-2">{note}</p>}
        </div>
        {error && <p role="alert" className="notice-bad mt-2">{error}</p>}
        <p className="mt-3 text-xs text-brand-text-muted">People choose in Settings → Privacy whether they can be found by name or email.</p>
      </div>
    </div>,
    document.body,
  );
};
