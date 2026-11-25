import React, { useState } from 'react';
import { AuthLayout, Field } from './AuthLayout';

interface RegisterProps { onRegister: (name: string, email: string, password: string) => Promise<{ success: boolean; message: string }> }

export const Register: React.FC<RegisterProps> = ({ onRegister }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) return setError('Use at least 8 characters for your password.');
    if (password !== confirm) return setError('The two passwords are different.');
    setError(''); setBusy(true);
    const r = await onRegister(name.trim(), email, password);
    if (!r.success) { setError(r.message); setBusy(false); }
  };

  return (
    <AuthLayout title="Create your account" intro="Then name a topic and start your first plan.">
      <form onSubmit={submit} className="space-y-5">
        {error && <p className="notice-bad" role="alert">{error}</p>}
        <Field id="name" label="Name" autoComplete="name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        <Field id="email-register" label="Email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <Field id="password-register" label="Password" hint="At least 8 characters." type="password" autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} />
        <Field id="confirm-register" label="Password again" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
        <button type="submit" className="btn-primary w-full py-3" disabled={!name.trim() || !email || !password || !confirm || busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthLayout>
  );
};
