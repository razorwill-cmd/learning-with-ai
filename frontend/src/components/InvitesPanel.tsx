import React, { useEffect, useState } from 'react';
import { Dropdown } from './Dropdown';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';

const link = (code: string) => `${window.location.origin}/register?invite=${code}`;
const date = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const stateOf = (i: db.Invite) => i.usedAt ? `Used by ${i.usedByName ?? 'a removed account'}, ${date(i.usedAt)}` : i.expiresAt < Date.now() ? `Expired ${date(i.expiresAt)}` : `Open until ${date(i.expiresAt)}`;

// Admin: single-use invite links. With invite-only sign-up, these are the only way to make a new account.
export const InvitesPanel: React.FC = () => {
  const confirm = useConfirm();
  const [data, setData] = useState<{ inviteOnly: boolean; invites: db.Invite[] } | null>(null);
  const [note, setNote] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState('');

  const load = () => db.getInvites().then(setData).catch(() => setMessage({ ok: false, text: 'Could not load the invites.' }));
  useEffect(() => { load(); }, []);

  const copy = async (code: string) => {
    try { await navigator.clipboard.writeText(link(code)); setCopied(code); setTimeout(() => setCopied(c => c === code ? '' : c), 2000); }
    catch { setMessage({ ok: false, text: 'Could not copy. Select the link and copy it yourself.' }); }
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMessage(null);
    try { const i = await db.createInvite(note, days); setNote(''); await load(); await copy(i.code); setMessage({ ok: true, text: 'Invite link made and copied. Send it to the person you are inviting.' }); }
    catch (err: any) { setMessage({ ok: false, text: err?.message || 'The invite could not be made.' }); }
    finally { setBusy(false); }
  };
  // Who can sign up. Opening it asks first: every new account can use the Claude key (within the daily limits).
  const [switching, setSwitching] = useState(false); // its own busy state, so the invite form isn't affected
  const setOpen = async (open: boolean): Promise<boolean> => {
    if (!data || switching || open === !data.inviteOnly) return false;
    if (open && !(await confirm({ title: 'Let anyone sign up?', body: 'Anyone who finds this site can make an account and use your Claude key, up to the daily limits. You can switch back any time.', action: 'Open sign-up' }))) return false;
    setSwitching(true); setMessage(null);
    try { const r = await db.setSignupMode(open ? 'open' : 'invite'); setData(d => d && { ...d, inviteOnly: r.inviteOnly }); setMessage({ ok: true, text: r.inviteOnly ? 'Sign-up is by invite only now.' : 'Anyone can sign up now.' }); return true; }
    catch (err: any) { setMessage({ ok: false, text: err?.message || 'That could not be changed.' }); return false; }
    finally { setSwitching(false); }
  };
  // A radio group: one tab stop (the chosen option), and the arrow keys move the choice and the focus.
  const radioKeys = (e: React.KeyboardEvent<HTMLButtonElement>, open: boolean) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const group = e.currentTarget.parentElement; // read now: React clears currentTarget after the handler
    setOpen(!open).then(ok => group?.querySelector<HTMLElement>(`[data-open="${ok ? !open : open}"]`)?.focus());
  };
  const remove = async (i: db.Invite) => {
    if (!i.usedAt && i.expiresAt > Date.now() && !(await confirm({ title: 'Revoke this invite?', body: 'The link stops working, so nobody can sign up with it.', action: 'Revoke invite', danger: true }))) return;
    try { await db.deleteInvite(i.code); await load(); } catch (err: any) { setMessage({ ok: false, text: err?.message || 'That could not be removed.' }); }
  };

  return (
    <Panel title="Sign-up and invites" intro={data && !data.inviteOnly ? 'Anyone can make an account. Invite links still work, but nobody needs one.' : 'New accounts need an invite link. Each link works once.'}>
      <p id="signup-mode" className="text-sm font-semibold">Who can sign up</p>
      <div role="radiogroup" aria-labelledby="signup-mode" className="mb-5 mt-2 inline-flex rounded-lg bg-brand-text/[.06] p-1">
        {([['Invite only', false], ['Anyone', true]] as const).map(([label, open]) => {
          const on = data ? open === !data.inviteOnly : !open;
          return <button key={label} type="button" role="radio" data-open={open} aria-checked={on} tabIndex={on ? 0 : -1} aria-disabled={!data || switching || undefined}
            onClick={() => setOpen(open)} onKeyDown={e => radioKeys(e, open)}
            className={`rounded-md px-3 py-1.5 text-sm transition ${on ? 'bg-brand-surface font-medium text-brand-text shadow-sm' : 'text-brand-text-muted hover:text-brand-text'}`}>{label}</button>;
        })}
      </div>
      <form onSubmit={create} className="flex flex-wrap gap-2">
        <label htmlFor="invite-note" className="sr-only">Who it is for</label>
        <Input className="h-8 min-w-[12rem] flex-1" id="invite-note" maxLength={120} placeholder="Who it is for (only you see this)" value={note} onChange={e => setNote(e.target.value)} />
        <label htmlFor="invite-days" className="sr-only">Link works for</label>
        <Dropdown id="invite-days" value={days} onChange={e => setDays(Number(e.target.value))} className="field-sm w-auto">
          <option value={1}>1 day</option><option value={7}>7 days</option><option value={30}>30 days</option>
        </Dropdown>
        <Button variant="outline" type="submit" disabled={busy}>{busy ? <span className="shimmer">Making…</span> : 'Make invite link'}</Button>
      </form>
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? 'text-brand-text-muted' : 'text-brand-bad'}`}>{message.text}</p>}
      {data && data.invites.length > 0 && (
        <ul className="mt-4 max-h-[40vh] divide-y divide-brand-border overflow-auto">
          {data.invites.map(i => {
            const open = !i.usedAt && i.expiresAt > Date.now();
            return (
              <li key={i.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{i.note || 'Invite'}</p>
                  <p className="text-brand-text-muted">{stateOf(i)}</p>
                </div>
                {open && <Button variant="outline" type="button" onClick={() => copy(i.code)}>{copied === i.code ? 'Copied' : 'Copy link'}</Button>}
                <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-brand-bad" type="button" onClick={() => remove(i)} aria-label={open ? 'Cancel invite' : 'Remove from list'}><TrashIcon className="h-4 w-4" /></Button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
};
