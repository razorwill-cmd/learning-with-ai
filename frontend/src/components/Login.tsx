import React, { useState } from 'react';
import { AuthLayout, Field } from './AuthLayout';

interface LoginProps { onLogin: (email: string, password: string) => Promise<{ success: boolean; message: string }>; successMessage?: string }

export const Login: React.FC<LoginProps> = ({ onLogin, successMessage }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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
      </form>
    </AuthLayout>
  );
};
