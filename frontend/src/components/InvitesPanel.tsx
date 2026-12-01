import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import * as db from '../services/db';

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
  const remove = async (i: db.Invite) => {
    if (!i.usedAt && i.expiresAt > Date.now() && !(await confirm({ title: 'Revoke this invite?', body: 'The link stops working, so nobody can sign up with it.', action: 'Revoke invite', danger: true }))) return;
    try { await db.deleteInvite(i.code); await load(); } catch (err: any) { setMessage({ ok: false, text: err?.message || 'That could not be removed.' }); }
  };

  return (
    <Panel title="Invites" intro={data && !data.inviteOnly ? 'Sign-up is open to anyone right now (SIGNUP=open on the server), so invites are not needed.' : 'New accounts need an invite link. Each link works once.'}>
      <form onSubmit={create} className="flex flex-wrap gap-2">
        <label htmlFor="invite-note" className="sr-only">Who it is for</label>
        <input id="invite-note" maxLength={120} placeholder="Who it is for (only you see this)" value={note} onChange={e => setNote(e.target.value)} className="field-sm min-w-[12rem] flex-1" />
        <label htmlFor="invite-days" className="sr-only">Link works for</label>
        <select id="invite-days" value={days} onChange={e => setDays(Number(e.target.value))} className="field-sm w-auto">
          <option value={1}>1 day</option><option value={7}>7 days</option><option value={30}>30 days</option>
        </select>
        <button type="submit" disabled={busy} className="btn-quiet">{busy ? 'Making…' : 'Make invite link'}</button>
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
                {open && <button type="button" onClick={() => copy(i.code)} className="btn-quiet">{copied === i.code ? 'Copied' : 'Copy link'}</button>}
                <button type="button" onClick={() => remove(i)} className="icon-btn hover:text-brand-bad" aria-label={open ? 'Cancel invite' : 'Remove from list'}><TrashIcon className="h-4 w-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
};
