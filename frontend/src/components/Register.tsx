import React, { useEffect, useState } from 'react';
import * as db from '../services/db';
import { AuthLayout, Field } from './AuthLayout';

interface RegisterProps { invite: string; onSignIn: () => void; onRegister: (name: string, email: string, password: string, invite?: string, setupCode?: string) => Promise<{ success: boolean; message: string }> }

// Where the owner of a new site finds the setup code.
const WHERE = <>It’s printed in the server log when the app starts. On the server, run:<code className="mt-1.5 block break-all rounded-md bg-brand-well px-2 py-1.5 font-mono text-[13px] text-brand-text">docker compose logs backend | grep "Setup code" | tail -n 1</code><span className="mt-1.5 block">If nothing shows yet, wait a few seconds and run it again.</span></>;

const PROBLEM = { used: 'This invite link has already been used.', expired: 'This invite link has expired.', unknown: 'This invite link is not valid.' } as const;

export const Register: React.FC<RegisterProps> = ({ invite, onSignIn, onRegister }) => {
  const [status, setStatus] = useState<db.SignupStatus | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [setupCode, setSetupCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { db.getSignupStatus(invite || undefined).then(setStatus).catch(() => setStatus({ inviteOnly: false, invite: 'none', setup: false })); }, [invite]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (password !== confirm) return setError('The two passwords are different.');
    setError(''); setBusy(true);
    const r = await onRegister(name.trim(), email, password, invite || undefined, setupCode.trim() || undefined);
    if (!r.success) { setError(r.message); setBusy(false); }
  };

  if (!status) return <AuthLayout title="Create your account" intro="Checking your invite…"><div className="h-40" /></AuthLayout>;
  // A site with no admin yet: its owner signs up with the setup code. On an invite-only site that is the only way in.
  const ownerOnly = status.setup && status.inviteOnly && status.invite !== 'valid';
  if (status.inviteOnly && status.invite !== 'valid' && !status.setup) {
    const problem = status.invite === 'none' ? null : PROBLEM[status.invite];
    return (
      <AuthLayout title={problem ? 'Invite link not working' : 'Sign-up is by invitation'} intro={problem ? `${problem} Ask the person who invited you for a new link.` : 'New accounts need an invite link from the person who runs this site. If you were sent one, open that link.'}>
        <p className="text-brand-text-muted">Already have an account?</p>
        <button type="button" onClick={onSignIn} className="btn-primary mt-3 w-full py-3">Sign in</button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={ownerOnly ? 'Set up this site' : 'Create your account'} intro={ownerOnly ? 'This site has no admin yet. Make the admin account with the setup code from the server log.' : 'Then name a topic and start your first plan.'}>
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="notice-bad" role="alert">{error}</p>}
        {status.setup && <Field id="setup-code" label={ownerOnly ? 'Setup code' : 'Setup code (only if you run this site)'} hint={WHERE} autoComplete="off" autoCapitalize="characters" spellCheck={false} required={ownerOnly} maxLength={40} placeholder="ABCD-EFGH-JKLM" className="field font-mono" value={setupCode} onChange={e => setSetupCode(e.target.value)} />}
        <Field id="name" label="Name" autoComplete="name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <Field id="email-register" label="Email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <Field id="password-register" label="Password" hint="At least 8 characters." type="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} />
        <Field id="confirm-register" label="Password again" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
        <button type="submit" className="btn-primary w-full py-3" disabled={!name.trim() || !email || !password || !confirm || (ownerOnly && !setupCode.trim()) || busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthLayout>
  );
};
