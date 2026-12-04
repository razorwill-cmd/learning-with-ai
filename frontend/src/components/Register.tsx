import React, { useEffect, useState } from 'react';
import * as db from '../services/db';
import { AuthLayout, Field } from './AuthLayout';

interface RegisterProps { invite: string; onSignIn: () => void; onRegister: (name: string, email: string, password: string, invite?: string, setupCode?: string, username?: string) => Promise<{ success: boolean; message: string }> }

// Where the owner of a new site finds the setup code.
const WHERE = <>It’s printed in the server log when the app starts. On the server, run:<code className="mt-1.5 block break-all rounded-md bg-brand-well px-2 py-1.5 font-mono text-[13px] text-brand-text">docker compose logs backend | grep "Setup code" | tail -n 1</code><span className="mt-1.5 block">If nothing shows yet, wait a few seconds and run it again.</span></>;

const PROBLEM = { used: 'This invite link has already been used.', expired: 'This invite link has expired.', unknown: 'This invite link is not valid.' } as const;

export const Register: React.FC<RegisterProps> = ({ invite, onSignIn, onRegister }) => {
  const [status, setStatus] = useState<db.SignupStatus | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false); // the check didn't answer: say so, never guess
  const [tries, setTries] = useState(0);
  const [setupInstead, setSetupInstead] = useState(false); // a broken invite link, on a site that still needs setting up

  useEffect(() => {
    let live = true;
    db.getSignupStatus(invite || undefined).then(s => { if (live) setStatus(s); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [invite, tries]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (password !== confirm) return setError('The two passwords are different.');
    setError(''); setBusy(true);
    const r = await onRegister(name.trim(), email, password, invite || undefined, setupCode.trim() || undefined, username.trim() || undefined);
    if (!r.success) { setError(r.message); setBusy(false); }
  };

  if (failed) return (
    <AuthLayout title="Can’t check sign-up right now" intro="The site didn’t answer. Check your connection, then try again.">
      <button type="button" onClick={() => { setFailed(false); setStatus(null); setTries(t => t + 1); }} className="btn-primary w-full py-3">Try again</button>
    </AuthLayout>
  );
  if (!status) return <AuthLayout title="Create your account" intro="Checking your invite…"><div className="h-40" /></AuthLayout>;
  // A site with no admin yet: its owner signs up with the setup code. On an invite-only site that is the only way in.
  const ownerOnly = status.setup && status.inviteOnly && status.invite !== 'valid';
  const problem = status.invite === 'none' || status.invite === 'valid' ? null : PROBLEM[status.invite];
  if (status.inviteOnly && status.invite !== 'valid' && (!status.setup || (problem && !setupInstead))) {
    return (
      <AuthLayout title={problem ? 'Invite link not working' : 'Sign-up is by invitation'} intro={problem ? `${problem} Ask the person who invited you for a new link.` : 'New accounts need an invite link from the person who runs this site. If you were sent one, open that link.'}>
        <p className="text-brand-text-muted">Already have an account?</p>
        <button type="button" onClick={onSignIn} className="btn-primary mt-3 w-full py-3">Sign in</button>
        {status.setup && <button type="button" onClick={() => setSetupInstead(true)} className="btn-quiet mt-3 w-full py-3">Set up this site instead</button>}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={ownerOnly ? 'Set up this site' : 'Create your account'} intro={ownerOnly ? 'This site has no admin yet. Make the admin account with the setup code from the server log.' : 'Then name a topic and start your first plan.'}>
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="notice-bad" role="alert">{error}</p>}
        {status.setup && <Field id="setup-code" label={ownerOnly ? 'Setup code' : 'Setup code (only if you run this site)'} hint={WHERE} autoComplete="off" autoCapitalize="characters" spellCheck={false} required={ownerOnly} maxLength={40} placeholder="ABCD-EFGH-JKLM" className="field font-mono" value={setupCode} onChange={e => setSetupCode(e.target.value)} />}
        <Field id="username-register" label="Username" hint="Shown in the app, forum, and chat (letters, numbers, ., _, -)." autoComplete="username" spellCheck={false} maxLength={32} placeholder="e.g. alex_dev" value={username} onChange={e => setUsername(e.target.value)} />
        <Field id="name" label="Full name" hint="Used on your official transcripts and certificates." autoComplete="name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <Field id="email-register" label="Email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <Field id="password-register" label="Password" hint="At least 8 characters." type="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} />
        <Field id="confirm-register" label="Password again" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
        <button type="submit" className="btn-primary w-full py-3" disabled={!name.trim() || !email || !password || !confirm || (ownerOnly && !setupCode.trim()) || busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthLayout>
  );
};
