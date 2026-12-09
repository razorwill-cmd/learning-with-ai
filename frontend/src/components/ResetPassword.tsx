import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, useForm } from '@formisch/react';
import * as db from '../services/db';
import { FieldGroup } from '@/src/components/ui/field';
import { TextField } from './FormFields';
import { LoadingSpinner } from './LoadingSpinner';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

const NewPassword = v.pipe(
  v.object({
    password: v.pipe(v.string(), v.minLength(8, 'Use at least 8 characters.'), v.maxLength(72, 'Use 72 characters or fewer.')),
    confirm: v.string(),
  }),
  v.forward(v.partialCheck([['password'], ['confirm']], i => i.password === i.confirm, 'Those passwords do not match.'), ['confirm']),
);

export const ResetPassword: React.FC<{ code: string; onDone: () => void }> = ({ code, onDone }) => {
  const [status, setStatus] = useState<'loading' | 'valid' | 'used' | 'expired' | 'unknown'>('loading');
  const [name, setName] = useState('');
  const form = useForm({ schema: NewPassword, initialInput: { password: '', confirm: '' } });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    db.getResetStatus(code)
      .then(r => { if (live) { setStatus(r.status); setName(r.name || ''); } })
      .catch(() => { if (live) setStatus('unknown'); });
    return () => { live = false; };
  }, [code]);

  const submit = async ({ password }: v.InferOutput<typeof NewPassword>) => {
    setError('');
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
            <Button className="w-full" onClick={onDone}>Back to sign in</Button>
          </div>
        )}
        {status === 'valid' && (
          <Form of={form} onSubmit={submit} className="mt-4 space-y-4">
            {name && <p className="text-sm text-brand-text-muted">Choosing a new password for <span className="font-medium text-brand-text">{name}</span>.</p>}
            {error && <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
            <FieldGroup className="gap-4">
              <FormField of={form} path={['password']}>{field => <TextField field={field} id="reset-password" label="New password" type="password" autoComplete="new-password" maxLength={72} autoFocus placeholder="At least 8 characters" />}</FormField>
              <FormField of={form} path={['confirm']}>{field => <TextField field={field} id="reset-confirm" label="Confirm new password" type="password" autoComplete="new-password" maxLength={72} />}</FormField>
            </FieldGroup>
            <Button className="w-full" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save new password'}</Button>
          </Form>
        )}
      </div>
    </div>
  );
};
