import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, useForm } from '@formisch/react';
import { FieldGroup } from '@/src/components/ui/field';
import { AuthLayout } from './AuthLayout';
import { TextField } from './FormFields';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert, CircleCheck } from 'lucide-react';

// Formisch checks the form against this Valibot schema before it is sent.
const SignIn = v.object({
  email: v.pipe(v.string(), v.trim(), v.nonEmpty('Enter your email.'), v.email('Enter an email address like name@example.com.')),
  password: v.pipe(v.string(), v.nonEmpty('Enter your password.')),
});

const LOGIN_FORM_ID = 'login-card-form';

interface LoginProps {
  onLogin: (email: string, password: string) => Promise<{ success: boolean; message: string }>;
  onRegister?: () => void;
  successMessage?: string;
}

export const Login: React.FC<LoginProps> = ({ onLogin, onRegister, successMessage }) => {
  const form = useForm({ schema: SignIn, initialInput: { email: '', password: '' } });
  const [error, setError] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('oidcError') || ''; } catch { return ''; }
  });
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [oidc, setOidc] = useState<{ enabled: boolean; name: string }>({ enabled: false, name: 'SSO' });

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/oidc/config')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d?.enabled) setOidc({ enabled: true, name: String(d.name || 'SSO') }); })
      .catch(() => undefined);
    fetch('/api/auth/demo/config')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d?.enabled) setDemoEnabled(true); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const enterDemo = async () => {
    if (demoBusy) return;
    setError(''); setDemoBusy(true);
    try {
      const res = await fetch('/api/auth/demo', { method: 'POST', credentials: 'include' });
      if (!res.ok) throw new Error('Could not start demo session.');
      window.location.assign('/');
    } catch (e: any) {
      setError(e?.message || 'Could not start demo session.');
      setDemoBusy(false);
    }
  };

  const submit = async ({ email, password }: v.InferOutput<typeof SignIn>) => {
    if (busy) return;
    setError(''); setBusy(true);
    const r = await onLogin(email, password);
    if (!r.success) { setError(r.message); setBusy(false); }
  };

  return (
    <AuthLayout
      title="Login to your account"
      intro="Enter your email below to login to your account"
      action={
        onRegister ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto px-0 py-0 text-sm"
            onClick={onRegister}
          >
            Sign Up
          </Button>
        ) : undefined
      }
      footer={
        <>
          <Button form={LOGIN_FORM_ID} className="w-full" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Login'}
          </Button>
          {oidc.enabled && (
            <Button asChild variant="outline" className="w-full">
              <a href="/api/auth/oidc/login">Continue with {oidc.name}</a>
            </Button>
          )}
          {demoEnabled && (
            <Button variant="outline" className="w-full" type="button" onClick={enterDemo} disabled={demoBusy}>
              {demoBusy ? 'Opening demo…' : 'Try live demo'}
            </Button>
          )}
        </>
      }
    >
      <Form id={LOGIN_FORM_ID} of={form} onSubmit={submit} className="space-y-4">
        {successMessage && !error && (
          <Alert variant="success" role="status">
            <CircleCheck />
            <AlertDescription>{successMessage}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive" role="alert">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-4">
          <FormField of={form} path={['email']}>
            {field => (
              <TextField
                field={field}
                id="email"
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
                id="password"
                label="Password"
                type="password"
                autoComplete="current-password"
              />
            )}
          </FormField>
        </FieldGroup>
      </Form>
    </AuthLayout>
  );
};
