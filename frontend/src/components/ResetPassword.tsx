import React, { useEffect, useState } from 'react';
import * as db from '../services/db';
import { LoadingSpinner } from './LoadingSpinner';

export const ResetPassword: React.FC<{ code: string; onDone: () => void }> = ({ code, onDone }) => {
  const [status, setStatus] = useState<'loading' | 'valid' | 'used' | 'expired' | 'unknown'>('loading');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    db.getResetStatus(code)
      .then(r => { if (live) { setStatus(r.status); setName(r.name || ''); } })
      .catch(() => { if (live) setStatus('unknown'); });
    return () => { live = false; };
  }, [code]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) { setError('Use at least 8 characters.'); return; }
    if (password !== confirm) { setError('Those passwords do not match.'); return; }
    setSaving(true);
    try {
      await db.completeReset(code, password);
      onDone();
    } catch (err: any) {
      setError(err?.message || 'Could not reset password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center px-6 py-24">
      <div className="sheen w-full max-w-sm rounded-2xl border border-brand-border bg-brand-surface p-7 shadow-xl">
        <h1 className="text-xl font-semibold">Set a new password</h1>
        {status === 'loading' && <div className="py-8"><LoadingSpinner /></div>}
        {status !== 'loading' && status !== 'valid' && (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-brand-text-muted">
              {status === 'used' ? 'This reset link has already been used.'
                : status === 'expired' ? 'This reset link has expired. Ask an admin for a fresh one.'
                : 'This reset link is not valid.'}
            </p>
            <button onClick={onDone} className="btn-primary w-full">Back to sign in</button>
          </div>
        )}
        {status === 'valid' && (
          <form onSubmit={submit} className="mt-4 space-y-4">
            {name && <p className="text-sm text-brand-text-muted">Choosing a new password for <span className="font-medium text-brand-text">{name}</span>.</p>}
            {error && <p className="notice-bad text-sm">{error}</p>}
            <div>
              <label className="mb-1 block text-xs text-brand-text-muted">New password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} maxLength={72} required autoFocus className="field" placeholder="At least 8 characters" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-brand-text-muted">Confirm new password</label>
              <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} minLength={8} maxLength={72} required className="field" />
            </div>
            <button type="submit" disabled={saving} className="btn-primary w-full">{saving ? 'Saving…' : 'Save new password'}</button>
          </form>
        )}
      </div>
    </div>
  );
};
