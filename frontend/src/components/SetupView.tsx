import React, { useEffect, useState } from 'react';
import * as db from '../services/db';
import { AiSetup } from '../hooks/useAiSetup';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';

const CONSOLE = 'https://console.anthropic.com/settings/keys';

const Step: React.FC<{ n: number; title: React.ReactNode; children: React.ReactNode }> = ({ n, title, children }) => (
  <li className="flex gap-3">
    <span className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-full bg-brand-well text-sm font-semibold" aria-hidden="true">{n}</span>
    <div className="min-w-0 flex-1 pt-0.5"><div className="font-semibold">{title}</div><div className="mt-1 text-sm text-brand-text-muted">{children}</div></div>
  </li>
);

// The last step of setting up a new site: the admin adds the Claude key every AI feature uses.
// It opens by itself while no key is set, until they save one or press "Do this later".
export const SetupView: React.FC<{ setup: AiSetup; onLater: () => void; onStart: () => void; onInvite: () => void }> = ({ setup, onLater, onStart, onInvite }) => {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [inviteOnly, setInviteOnly] = useState(false);
  useEffect(() => { db.getSignupStatus().then(r => setInviteOnly(r.inviteOnly)).catch(() => undefined); }, []);
  // The tab title follows the heading once the key is in.
  useEffect(() => { if (saved) document.title = 'You’re all set · Learning with AI'; }, [saved]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !key.trim()) return;
    setBusy(true); setError('');
    try { setup.saved(await db.saveAiKey(key)); setKey(''); setSaved(true); }
    catch (err: any) { setError(err?.message || 'The key could not be saved.'); }
    finally { setBusy(false); }
  };

  if (saved || setup.needsKey === false) return (
    <div className="page">
      <section className="card rise mx-auto mt-[6vh] w-full max-w-xl p-7 sm:p-9">
        <h1 className="text-3xl font-semibold tracking-tight">You’re all set</h1>
        <p className="mt-2 text-brand-text-muted">{saved ? 'Key checked with Anthropic and saved. Lessons, quizzes and the tutor are ready.' : 'This site already has a Claude key.'} You can change it any time on the Admin page.</p>
        <div className="mt-7 flex flex-wrap gap-2">
          <Button type="button" onClick={onStart}>Start your first plan</Button>
          {inviteOnly && <Button variant="outline" type="button" onClick={onInvite}>Make an invite link</Button>}
        </div>
      </section>
    </div>
  );

  return (
    <div className="page">
      <section className="card rise mx-auto mt-[6vh] w-full max-w-xl p-7 sm:p-9">
        <p className="text-sm font-semibold text-brand-text-muted">Last step</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Add your Claude key</h1>
        <p className="mt-2 text-brand-text-muted">Lessons, quizzes and the tutor are written by Claude, using a key from your Anthropic account. Usage is billed there: a full lesson costs a few cents.</p>
        <ol className="mt-7 space-y-5">
          <Step n={1} title="Open the Anthropic Console">Sign in, or make an account, at <a href={CONSOLE} target="_blank" rel="noreferrer" className="font-medium text-brand-gold-text underline underline-offset-2">console.anthropic.com</a>.</Step>
          <Step n={2} title="Create a key">Under <span className="font-medium text-brand-text">API keys</span>, press <span className="font-medium text-brand-text">Create key</span> and copy it. It starts with “sk-ant-”.</Step>
          <Step n={3} title={<label htmlFor="setup-key">Paste it here</label>}>
            <form onSubmit={save} className="flex flex-wrap gap-2">
              <Input className="h-8 min-w-0 flex-1 basis-48 font-mono" id="setup-key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={e => setKey(e.target.value)} aria-describedby="setup-key-note" />
              <Button type="submit" disabled={busy || !key.trim()}>{busy ? <span className="shimmer">Checking…</span> : 'Save key'}</Button>
            </form>
            {error && <p role="alert" className="mt-2 text-brand-bad">{error}</p>}
            <p id="setup-key-note" className="mt-2">The key is checked with Anthropic, then stored encrypted on this server.</p>
          </Step>
        </ol>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-5">
          <p className="text-sm text-brand-text-muted">You can also add or change it later on the Admin page.</p>
          <Button variant="outline" type="button" onClick={onLater}>Do this later</Button>
        </div>
      </section>
    </div>
  );
};

// On the dashboard, for admins, while no key is set.
export const FinishSetup: React.FC<{ onOpen: () => void }> = ({ onOpen }) => (
  <section className="card flex flex-wrap items-center justify-between gap-3 p-5" aria-label="Finish setting up">
    <div className="min-w-0">
      <h2 className="font-semibold">Finish setting up</h2>
      <p className="mt-0.5 text-sm text-brand-text-muted">Add your Claude key so lessons, quizzes and the tutor work.</p>
    </div>
    <Button variant="outline" type="button" onClick={onOpen}>Add the key</Button>
  </section>
);
