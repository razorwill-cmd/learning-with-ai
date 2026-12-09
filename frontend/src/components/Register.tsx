import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, useForm } from '@formisch/react';
import * as db from '../services/db';
import { FieldGroup } from '@/src/components/ui/field';
import { AuthLayout } from './AuthLayout';
import { TextField } from './FormFields';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

interface RegisterProps { invite: string; onSignIn: () => void; onRegister: (name: string, email: string, password: string, invite?: string, setupCode?: string, username?: string) => Promise<{ success: boolean; message: string }> }

// Where the owner of a new site finds the setup code.
const WHERE = <>It’s printed in the server log when the app starts. On the server, run:<code className="mt-1.5 block break-all rounded-md bg-brand-well px-2 py-1.5 font-mono text-[13px] text-brand-text">docker compose logs backend | grep "Setup code" | tail -n 1</code><span className="mt-1.5 block">If nothing shows yet, wait a few seconds and run it again.</span></>;

// The sign-up form's Valibot schema. The setup code is required only when this is the site's first (owner) account.
const signUpSchema = (ownerOnly: boolean) => v.pipe(
  v.object({
    setupCode: v.pipe(v.string(), v.trim(), v.check(c => !ownerOnly || c.length > 0, 'Enter the setup code from the server log.')),
    username: v.pipe(v.string(), v.trim(), v.check(u => u === '' || /^@*[a-zA-Z0-9._-]{2,32}$/.test(u), 'Use 2 to 32 letters, numbers, ., _ or -.')),
    name: v.pipe(v.string(), v.trim(), v.nonEmpty('Enter your full name.'), v.maxLength(100, 'Keep your name under 100 characters.')),
    email: v.pipe(v.string(), v.trim(), v.nonEmpty('Enter your email.'), v.email('Enter an email address like name@example.com.')),
    password: v.pipe(v.string(), v.minLength(8, 'Use at least 8 characters for your password.')),
    confirm: v.string(),
  }),
  v.forward(v.partialCheck([['password'], ['confirm']], i => i.password === i.confirm, 'The two passwords are different.'), ['confirm']),
);
const EMPTY = { setupCode: '', username: '', name: '', email: '', password: '', confirm: '' };

const SignUpForm: React.FC<{ setup: boolean; ownerOnly: boolean; invite: string; onRegister: RegisterProps['onRegister'] }> = ({ setup, ownerOnly, invite, onRegister }) => {
  const [schema] = useState(() => signUpSchema(ownerOnly));
  const form = useForm({ schema, initialInput: EMPTY });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (out: v.InferOutput<typeof schema>) => {
    if (busy) return;
    setError(''); setBusy(true);
    const r = await onRegister(out.name, out.email, out.password, invite || undefined, out.setupCode || undefined, out.username || undefined);
    if (!r.success) { setError(r.message); setBusy(false); }
  };

  return (
    <Form of={form} onSubmit={submit} className="space-y-5">
      {error && <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
      <FieldGroup>
        {setup && <FormField of={form} path={['setupCode']}>{field => <TextField field={field} id="setup-code" label={ownerOnly ? 'Setup code' : 'Setup code (only if you run this site)'} hint={WHERE} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} placeholder="ABCD-EFGH-JKLM" className="font-mono" />}</FormField>}
        <FormField of={form} path={['username']}>{field => <TextField field={field} id="username-register" label="Username" hint="Shown in the app, forum, and chat (letters, numbers, ., _, -)." autoComplete="username" spellCheck={false} maxLength={32} placeholder="e.g. alex_dev" />}</FormField>
        <FormField of={form} path={['name']}>{field => <TextField field={field} id="name" label="Full name" hint="Used on your official transcripts and certificates." autoComplete="name" maxLength={100} />}</FormField>
        <FormField of={form} path={['email']}>{field => <TextField field={field} id="email-register" label="Email" type="email" autoComplete="email" />}</FormField>
        <FormField of={form} path={['password']}>{field => <TextField field={field} id="password-register" label="Password" hint="At least 8 characters." type="password" autoComplete="new-password" />}</FormField>
        <FormField of={form} path={['confirm']}>{field => <TextField field={field} id="confirm-register" label="Password again" type="password" autoComplete="new-password" />}</FormField>
      </FieldGroup>
      <Button className="w-full py-3" type="submit" disabled={busy}>{busy ? <span className="shimmer">Creating account…</span> : 'Create account'}</Button>
    </Form>
  );
};

const PROBLEM = { used: 'This invite link has already been used.', expired: 'This invite link has expired.', unknown: 'This invite link is not valid.' } as const;

export const Register: React.FC<RegisterProps> = ({ invite, onSignIn, onRegister }) => {
  const [status, setStatus] = useState<db.SignupStatus | null>(null);
  const [failed, setFailed] = useState(false); // the check didn't answer: say so, never guess
  const [tries, setTries] = useState(0);
  const [setupInstead, setSetupInstead] = useState(false); // a broken invite link, on a site that still needs setting up

  useEffect(() => {
    let live = true;
    db.getSignupStatus(invite || undefined).then(s => { if (live) setStatus(s); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [invite, tries]);

  if (failed) return (
    <AuthLayout title="Can’t check sign-up right now" intro="The site didn’t answer. Check your connection, then try again.">
      <Button className="w-full py-3" type="button" onClick={() => { setFailed(false); setStatus(null); setTries(t => t + 1); }}>Try again</Button>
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
        <Button className="mt-3 w-full py-3" type="button" onClick={onSignIn}>Sign in</Button>
        {status.setup && <Button variant="outline" className="mt-3 w-full py-3" type="button" onClick={() => setSetupInstead(true)}>Set up this site instead</Button>}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={ownerOnly ? 'Set up this site' : 'Create your account'} intro={ownerOnly ? 'This site has no admin yet. Make the admin account with the setup code from the server log.' : 'Then name a topic and start your first plan.'}>
      <SignUpForm key={String(ownerOnly)} setup={status.setup} ownerOnly={ownerOnly} invite={invite} onRegister={onRegister} />
    </AuthLayout>
  );
};
