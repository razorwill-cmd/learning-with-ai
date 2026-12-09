import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, useForm } from '@formisch/react';
import * as db from '../services/db';
import { FieldGroup } from '@/src/components/ui/field';
import { AuthLayout } from './AuthLayout';
import { TextField } from './FormFields';
import { LoadingSpinner } from './LoadingSpinner';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

const RESET_FORM_ID = 'reset-card-form';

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

  if (status === 'loading') {
    return (
      <AuthLayout title="Set a new password" intro="Checking your reset link…">
        <div className="py-6"><LoadingSpinner /></div>
      </AuthLayout>
    );
  }

  if (status !== 'valid') {
    const msg = status === 'used'
      ? 'This reset link has already been used.'
      : status === 'expired'
        ? 'This reset link has expired. Ask an admin for a fresh one.'
        : 'This reset link is not valid.';
    return (
      <AuthLayout
        title="Reset link unavailable"
        intro={msg}
        footer={<Button className="w-full" type="button" onClick={onDone}>Back to sign in</Button>}
      />
    );
  }

  return (
    <AuthLayout
      title="Set a new password"
      intro={name ? `Choosing a new password for ${name}.` : 'Enter a new password for your account.'}
      action={
        <Button type="button" variant="link" size="sm" className="h-auto px-0 py-0 text-sm" onClick={onDone}>
          Sign In
        </Button>
      }
      footer={
        <Button form={RESET_FORM_ID} className="w-full" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save new password'}
        </Button>
      }
    >
      <Form id={RESET_FORM_ID} of={form} onSubmit={submit} className="space-y-4">
        {error && (
          <Alert variant="destructive" role="alert">
            <CircleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <FieldGroup className="gap-4">
          <FormField of={form} path={['password']}>
            {field => (
              <TextField
                field={field}
                id="reset-password"
                label="New password"
                type="password"
                autoComplete="new-password"
                maxLength={72}
                autoFocus
                placeholder="At least 8 characters"
              />
            )}
          </FormField>
          <FormField of={form} path={['confirm']}>
            {field => (
              <TextField
                field={field}
                id="reset-confirm"
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                maxLength={72}
              />
            )}
          </FormField>
        </FieldGroup>
      </Form>
    </AuthLayout>
  );
};
