import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, useForm } from '@formisch/react';
import { FieldGroup } from '@/src/components/ui/field';
import { AuthLayout } from './AuthLayout';
import { TextField } from './FormFields';

// Formisch checks the form against this Valibot schema before it is sent.
const SignIn = v.object({
  email: v.pipe(v.string(), v.trim(), v.nonEmpty('Enter your email.'), v.email('Enter an email address like name@example.com.')),
  password: v.pipe(v.string(), v.nonEmpty('Enter your password.')),
});

interface LoginProps { onLogin: (email: string, password: string) => Promise<{ success: boolean; message: string }>; successMessage?: string }

export const Login: React.FC<LoginProps> = ({ onLogin, successMessage }) => {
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
    <AuthLayout title="Welcome back" intro="Sign in to pick up where you left off.">
      <Form of={form} onSubmit={submit} className="space-y-5">
        {demoEnabled && (
          <div className="rounded-xl border border-brand-accent/40 bg-brand-accent/10 p-4">
            <p className="text-sm font-medium">Just exploring?</p>
            <p className="mt-1 text-xs text-brand-text-muted">Jump straight into a pre-loaded demo account — no sign-up or API key required.</p>
            <button type="button" onClick={enterDemo} disabled={demoBusy} className="btn-primary mt-3 w-full py-2.5">
              {demoBusy ? 'Opening demo…' : 'Try live demo →'}
            </button>
          </div>
        )}
        {successMessage && !error && <p className="notice-good" role="status">{successMessage}</p>}
        {error && <p className="notice-bad" role="alert">{error}</p>}
        <FieldGroup>
          <FormField of={form} path={['email']}>{field => <TextField field={field} id="email" label="Email" type="email" autoComplete="email" />}</FormField>
          <FormField of={form} path={['password']}>{field => <TextField field={field} id="password" label="Password" type="password" autoComplete="current-password" />}</FormField>
        </FieldGroup>
        <button type="submit" className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {oidc.enabled && (
          <>
            <div className="relative py-1 text-center text-xs text-brand-text-muted">
              <span className="relative z-10 bg-brand-surface px-3">or</span>
              <span className="absolute inset-x-0 top-1/2 h-px bg-brand-border" aria-hidden="true" />
            </div>
            <a href="/api/auth/oidc/login" className="btn-quiet flex w-full items-center justify-center gap-2 py-3 text-center">
              Continue with {oidc.name}
            </a>
          </>
        )}
      </Form>
    </AuthLayout>
  );
};
