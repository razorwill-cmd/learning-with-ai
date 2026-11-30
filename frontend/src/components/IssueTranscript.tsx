import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { PageHeader, Panel } from './Page';
import { LoadingSpinner } from './LoadingSpinner';

// Choose which courses go on a new transcript; all of them are ticked to start with.
export const IssueTranscript: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const navigate = useNavigate();
  const [courses, setCourses] = useState<{ id: string; title: string; percent: number }[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    db.transcriptCourses().then(c => { setCourses(c); setChosen(new Set(c.map(x => x.id))); }).catch((e: any) => setError(e?.message || 'Could not load your courses.'));
  }, []);
  const toggle = (id: string) => setChosen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const issue = async () => {
    setBusy(true); setError('');
    try { const t = await db.issueTranscript(courses!.filter(c => chosen.has(c.id)).map(c => c.id)); navigate(paths.transcript(t.code)); }
    catch (e: any) { setError(e?.message || 'That did not work.'); setBusy(false); }
  };

  return (
    <div className="page">
      <PageHeader title="Issue a transcript" intro="It records your scores as they are today. Later progress needs a new transcript." onBack={onBack} />
      <Panel className="max-w-2xl">
        {error && <p className="notice-bad mb-3">{error}</p>}
        {courses === null ? (!error && <LoadingSpinner />) : courses.length === 0 ? (
          <p className="text-brand-text-muted">Finish a lesson or take a quiz first — then there is something to put on a transcript.</p>
        ) : (
          <>
            <p className="mb-3 text-sm text-brand-text-muted">Courses to include. Anyone with the link sees your name, these courses and your scores — never your email.</p>
            <ul className="space-y-2">
              {courses.map(c => (
                <li key={c.id}>
                  <label className="row cursor-pointer gap-3">
                    <span className="flex min-w-0 items-center gap-3"><input type="checkbox" checked={chosen.has(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 flex-shrink-0" /><span className="truncate">{c.title}</span></span>
                    <span className="flex-shrink-0 text-sm text-brand-text-muted">{c.percent}% complete</span>
                  </label>
                </li>
              ))}
            </ul>
            <button onClick={issue} disabled={busy || chosen.size === 0} className="btn-primary mt-5">{busy ? 'Issuing…' : 'Issue'}</button>
          </>
        )}
      </Panel>
    </div>
  );
};
