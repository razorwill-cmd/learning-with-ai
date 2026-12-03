import React, { useEffect, useState } from 'react';
import { AuthLayout, Field } from './AuthLayout';

interface LoginProps { onLogin: (email: string, password: string) => Promise<{ success: boolean; message: string }>; successMessage?: string }

export const Login: React.FC<LoginProps> = ({ onLogin, successMessage }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('oidcError') || ''; } catch { return ''; }
  });
  const [busy, setBusy] = useState(false);
  const [oidc, setOidc] = useState<{ enabled: boolean; name: string }>({ enabled: false, name: 'SSO' });

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/oidc/config')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d?.enabled) setOidc({ enabled: true, name: String(d.name || 'SSO') }); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(''); setBusy(true);
    const r = await onLogin(email, password);
    if (!r.success) { setError(r.message); setBusy(false); }
  };

  return (
    <AuthLayout title="Welcome back" intro="Sign in to pick up where you left off.">
      <form onSubmit={submit} className="space-y-5">
        {successMessage && !error && <p className="notice-good" role="status">{successMessage}</p>}
        {error && <p className="notice-bad" role="alert">{error}</p>}
        <Field id="email" label="Email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <Field id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
        <button type="submit" className="btn-primary w-full py-3" disabled={!email || !password || busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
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
      </form>
    </AuthLayout>
  );
};
