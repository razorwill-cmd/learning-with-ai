import React, { useEffect, useState } from 'react';
import * as db from '../services/db';

type Target = 'userId' | 'cohortId' | 'planId';

export const InboxCompose: React.FC<{
  recipients: db.InboxRecipients;
  courses: [string, string][];
  onClose: () => void;
  onSent: (threadIds: string[]) => void;
}> = ({ recipients, courses, onClose, onSent }) => {
  const isAdmin = Boolean(recipients.learners);
  const [target, setTarget] = useState<Target>('userId');
  const [to, setTo] = useState('');
  const [planId, setPlanId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => { setTo(''); }, [target]);

  const options: { id: string; label: string }[] = recipients.learners
    ? target === 'userId' ? recipients.learners.map(l => ({ id: l.id, label: l.name }))
      : target === 'cohortId' ? recipients.cohorts.map(c => ({ id: c.id, label: c.name }))
        : recipients.courses.map(c => ({ id: c.id, label: c.title }))
    : (recipients.admins || []).map(a => ({ id: a.id, label: a.name }));

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to || !body.trim()) { setError(!to ? 'Choose who to send it to.' : 'Write a message first.'); return; }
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
    <div className="appear fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="compose-title" onSubmit={send}
        className="sheen flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-brand-border bg-brand-surface p-5 shadow-2xl">
        <h2 id="compose-title" className="text-lg font-semibold">New message</h2>
        {isAdmin && (
          <div className="flex gap-1" role="radiogroup" aria-label="Send to">
            {([['userId', 'A learner'], ['cohortId', 'A cohort'], ['planId', 'Everyone in a course']] as [Target, string][]).map(([t, label]) => (
              <button type="button" key={t} role="radio" aria-checked={target === t} onClick={() => setTarget(t)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${target === t ? 'bg-brand-gold text-brand-ink' : 'bg-brand-text/[.06] text-brand-text-muted hover:text-brand-text'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">To</span>
          <select className="field-sm" value={to} onChange={e => setTo(e.target.value)} required>
            <option value="">{isAdmin ? 'Choose…' : 'Choose a teacher…'}</option>
            {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          {isAdmin && target !== 'userId' && <span className="mt-1 block text-xs text-brand-text-muted">Each person gets their own private copy and replies only to you.</span>}
        </label>
        {target !== 'planId' && courses.length > 0 && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Course <span className="font-normal text-brand-text-muted">(optional)</span></span>
            <select className="field-sm" value={planId} onChange={e => setPlanId(e.target.value)}>
              <option value="">None</option>
              {courses.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
        )}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Subject</span>
          <input className="field-sm" maxLength={150} value={subject} onChange={e => setSubject(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Message</span>
          <textarea className="field-sm min-h-[140px] resize-y" maxLength={4000} value={body} onChange={e => setBody(e.target.value)} required />
        </label>
        {error && <p className="notice-bad" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-quiet px-4 py-2 text-sm" onClick={onClose}>Cancel</button>
          <button className="btn-primary px-5 py-2 text-sm" disabled={sending}>{sending ? 'Sending…' : 'Send'}</button>
        </div>
      </form>
    </div>
  );
};
