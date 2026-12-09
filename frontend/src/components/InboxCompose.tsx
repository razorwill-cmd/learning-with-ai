import React, { useEffect, useState } from 'react';
import * as v from 'valibot';
import { Field as FormField, Form, setInput, useForm } from '@formisch/react';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/src/components/ui/field';
import { Dropdown } from './Dropdown';
import { TextAreaField, TextField } from './FormFields';
import { Modal } from './Modal';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Alert, AlertDescription } from '@/src/components/ui/alert';
import { CircleAlert } from 'lucide-react';

type Target = 'userId' | 'cohortId' | 'planId';

const NewMessage = v.object({
  to: v.pipe(v.string(), v.nonEmpty('Choose who to send it to.')),
  planId: v.string(),
  subject: v.pipe(v.string(), v.trim(), v.maxLength(150, 'Keep the subject under 150 characters.')),
  body: v.pipe(v.string(), v.trim(), v.nonEmpty('Write a message first.'), v.maxLength(4000, 'Keep the message under 4,000 characters.')),
});

export const InboxCompose: React.FC<{
  recipients: db.InboxRecipients;
  courses: [string, string][];
  onClose: () => void;
  onSent: (threadIds: string[]) => void;
}> = ({ recipients, courses, onClose, onSent }) => {
  const isAdmin = Boolean(recipients.learners);
  const [target, setTarget] = useState<Target>('userId');
  const form = useForm({ schema: NewMessage, initialInput: { to: '', planId: '', subject: '', body: '' } });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => { setInput(form, { path: ['to'], input: '' }); }, [form, target]);

  const options: { id: string; label: string }[] = recipients.learners
    ? target === 'userId' ? recipients.learners.map(l => ({ id: l.id, label: l.name }))
      : target === 'cohortId' ? recipients.cohorts.map(c => ({ id: c.id, label: c.name }))
        : recipients.courses.map(c => ({ id: c.id, label: c.title }))
    : (recipients.admins || []).map(a => ({ id: a.id, label: a.name }));

  const send = async ({ to, planId, subject, body }: v.InferOutput<typeof NewMessage>) => {
    setSending(true);
    setError('');
    try {
      const { threadIds } = await db.startInboxConversation({ to: { [target]: to }, planId: planId || null, subject, body });
      onSent(threadIds);
    } catch (err: any) {
      setError(err?.message || 'Could not send your message.');
      setSending(false);
    }
  };

  return (
    <Modal label="New message" onClose={onClose} className="max-w-lg">
      <Form of={form} onSubmit={send} className="flex flex-col gap-4 p-5">
        <h2 id="compose-title" className="text-lg font-semibold">New message</h2>
        {isAdmin && (
          <div className="flex gap-1" role="radiogroup" aria-label="Send to">
            {([['userId', 'A learner'], ['cohortId', 'A cohort'], ['planId', 'Everyone in a course']] as [Target, string][]).map(([t, label]) => (
              <button type="button" key={t} role="radio" aria-checked={target === t} onClick={() => setTarget(t)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${target === t ? 'chip-on' : 'bg-brand-text/[.06] text-brand-text-muted hover:text-brand-text'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <FieldGroup className="gap-4">
          <FormField of={form} path={['to']}>{field => (
            <Field data-invalid={field.errors !== null || undefined}>
              <FieldLabel htmlFor="compose-to">To</FieldLabel>
              <Dropdown id="compose-to" className="field-sm" value={field.input ?? ''} onChange={e => field.onChange(e.target.value)}
                aria-invalid={field.errors !== null || undefined} aria-describedby={field.errors ? 'compose-to-error' : undefined}>
                <option value="">{isAdmin ? 'Choose…' : 'Choose a teacher…'}</option>
                {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </Dropdown>
              {isAdmin && target !== 'userId' && <FieldDescription className="text-xs">Each person gets their own private copy and replies only to you.</FieldDescription>}
              {field.errors && <FieldError id="compose-to-error">{field.errors[0]}</FieldError>}
            </Field>
          )}</FormField>
          {target !== 'planId' && courses.length > 0 && (
            <FormField of={form} path={['planId']}>{field => (
              <Field>
                <FieldLabel htmlFor="compose-course">Course <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                <Dropdown id="compose-course" className="field-sm" value={field.input ?? ''} onChange={e => field.onChange(e.target.value)}>
                  <option value="">None</option>
                  {courses.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </Dropdown>
              </Field>
            )}</FormField>
          )}
          <FormField of={form} path={['subject']}>{field => <TextField field={field} id="compose-subject" label="Subject" maxLength={150} className="h-8" />}</FormField>
          <FormField of={form} path={['body']}>{field => <TextAreaField field={field} id="compose-body" label="Message" maxLength={4000} className="min-h-[140px] resize-y" />}</FormField>
        </FieldGroup>
        {error && <Alert variant="destructive"  role="alert"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" className="px-4 py-2 text-sm" type="button" onClick={onClose}>Cancel</Button>
          <Button className="px-5 py-2 text-sm" disabled={sending}>{sending ? 'Sending…' : 'Send'}</Button>
        </div>
      </Form>
    </Modal>
  );
};
