import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, useForm } from '@formisch/react';
import * as db from '../services/db';
import { FieldGroup } from '@/src/components/ui/field';
import { AuthLayout } from './AuthLayout';
import { TextField } from './FormFields';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { Skeleton } from '@/src/components/ui/skeleton';
import { CircleAlert } from 'lucide-react';

interface RegisterProps {
  invite: string;
  onSignIn: () => void;
  onRegister: (name: string, email: string, password: string, invite?: string, setupCode?: string, username?: string) => Promise<{ success: boolean; message: string }>;
}

const REGISTER_FORM_ID = 'register-card-form';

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

const SignUpCard: React.FC<{
  setup: boolean;
  ownerOnly: boolean;
  invite: string;
  onSignIn: () => void;
  onRegister: RegisterProps['onRegister'];
}> = ({ setup, ownerOnly, invite, onSignIn, onRegister }) => {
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
    <AuthLayout
      maxWidth="md"
      title={ownerOnly ? 'Set up this site' : 'Create an account'}
      intro={ownerOnly ? 'Make the admin account with the setup code from the server log.' : 'Enter your details below to create your account'}
      action={
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto px-0 py-0 text-sm"
          onClick={onSignIn}
        >
          Sign In
        </Button>
      }
      footer={
        <Button form={REGISTER_FORM_ID} className="w-full" type="submit" disabled={busy}>
          {busy ? <span className="shimmer">Creating account…</span> : 'Create account'}
        </Button>
      }
    >
      <Form id={REGISTER_FORM_ID} of={form} onSubmit={submit} className="space-y-4">
        {error && (
          <Alert variant="destructive" role="alert">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-4">
          {setup && (
            <FormField of={form} path={['setupCode']}>
              {field => (
                <TextField
                  field={field}
                  id="setup-code"
                  label={ownerOnly ? 'Setup code' : 'Setup code (only if you run this site)'}
                  hint={WHERE}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={40}
                  placeholder="ABCD-EFGH-JKLM"
                  className="font-mono"
                />
              )}
            </FormField>
          )}
          <FormField of={form} path={['username']}>
            {field => (
              <TextField
                field={field}
                id="username-register"
                label="Username"
                hint="Shown in the app, forum, and chat (letters, numbers, ., _, -)."
                autoComplete="username"
                spellCheck={false}
                maxLength={32}
                placeholder="e.g. alex_dev"
              />
            )}
          </FormField>
          <FormField of={form} path={['name']}>
            {field => (
              <TextField
                field={field}
                id="name"
                label="Full name"
                hint="Used on your official transcripts and certificates."
                autoComplete="name"
                maxLength={100}
              />
            )}
          </FormField>
          <FormField of={form} path={['email']}>
            {field => (
              <TextField
                field={field}
                id="email-register"
                label="Email"
                type="email"
                placeholder="m@example.com"
                autoComplete="email"
              />
            )}
          </FormField>
          <FormField of={form} path={['password']}>
            {field => (
              <TextField
                field={field}
                id="password-register"
                label="Password"
                hint="At least 8 characters."
                type="password"
                autoComplete="new-password"
              />
            )}
          </FormField>
          <FormField of={form} path={['confirm']}>
            {field => (
              <TextField
                field={field}
                id="confirm-register"
                label="Confirm password"
                type="password"
                autoComplete="new-password"
              />
            )}
          </FormField>
        </FieldGroup>
      </Form>
    </AuthLayout>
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
    <AuthLayout
      title="Can’t check sign-up right now"
      intro="The site didn’t answer. Check your connection, then try again."
      action={
        <Button type="button" variant="link" size="sm" className="h-auto px-0 py-0 text-sm" onClick={onSignIn}>
          Sign In
        </Button>
      }
      footer={
        <Button className="w-full" type="button" onClick={() => { setFailed(false); setStatus(null); setTries(t => t + 1); }}>
          Try again
        </Button>
      }
    />
  );

  if (!status) return (
    <AuthLayout
      maxWidth="md"
      title="Create an account"
      intro="Checking your invite…"
      action={
        <Button type="button" variant="link" size="sm" className="h-auto px-0 py-0 text-sm" onClick={onSignIn}>
          Sign In
        </Button>
      }
    >
      <div className="space-y-4 py-2">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    </AuthLayout>
  );

  // A site with no admin yet: its owner signs up with the setup code. On an invite-only site that is the only way in.
  const ownerOnly = status.setup && status.inviteOnly && status.invite !== 'valid';
  const problem = status.invite === 'none' || status.invite === 'valid' ? null : PROBLEM[status.invite];
  if (status.inviteOnly && status.invite !== 'valid' && (!status.setup || (problem && !setupInstead))) {
    return (
      <AuthLayout
        title={problem ? 'Invite link not working' : 'Sign-up is by invitation'}
        intro={problem ? `${problem} Ask the person who invited you for a new link.` : 'New accounts need an invite link from the person who runs this site.'}
        footer={
          <>
            <Button className="w-full" type="button" onClick={onSignIn}>Sign in</Button>
            {status.setup && (
              <Button variant="outline" className="w-full" type="button" onClick={() => setSetupInstead(true)}>
                Set up this site instead
              </Button>
            )}
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Already have an account? Sign in below to continue.
        </p>
      </AuthLayout>
    );
  }

  return (
    <SignUpCard
      key={String(ownerOnly)}
      setup={status.setup}
      ownerOnly={ownerOnly}
      invite={invite}
      onSignIn={onSignIn}
      onRegister={onRegister}
    />
  );
};
