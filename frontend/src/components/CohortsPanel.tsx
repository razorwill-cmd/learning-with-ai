import React, { useEffect, useState, useCallback } from 'react';
import { AppUser, LearningPlan } from '../types';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { notify } from './Toast';
import * as db from '../services/db';

interface CohortsPanelProps {
  users: AppUser[];
  plans: LearningPlan[];
}

const STATUS_BADGE: Record<db.CohortMemberProgress['status'], { label: string; cls: string }> = {
  completed: { label: 'Completed', cls: 'bg-brand-good/15 text-brand-good' },
  in_progress: { label: 'In progress', cls: 'bg-brand-accent/15 text-brand-accent' },
  overdue: { label: 'Overdue', cls: 'bg-brand-bad/15 text-brand-bad' },
  not_started: { label: 'Not started', cls: 'bg-brand-surface-light text-brand-text-muted' },
};

const csvEscape = (v: unknown): string => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const CohortsPanel: React.FC<CohortsPanelProps> = ({ users, plans }) => {
  const confirm = useConfirm();
  const [cohorts, setCohorts] = useState<db.CohortSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [planId, setPlanId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await db.getCohorts();
      setCohorts(list);
    } catch {
      /* read-only or unavailable */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleMember = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !planId || selectedIds.length === 0) {
      notify('Choose a cohort name, a course, and at least one member.');
      return;
    }
    setCreating(true);
    try {
      const dueAt = dueDate ? new Date(`${dueDate}T23:59:59`).getTime() : null;
      await db.createCohort({ name: name.trim(), planId, dueAt, memberIds: selectedIds });
      setName('');
      setPlanId('');
      setDueDate('');
      setSelectedIds([]);
      setShowForm(false);
      notify('Cohort created.');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not create cohort.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (c: db.CohortSummary) => {
    if (await confirm({
      title: `Delete cohort “${c.name}”?`,
      body: 'Removes this cohort group. Learners keep their courses and progress.',
      action: 'Delete cohort',
      danger: true,
    })) {
      try {
        await db.deleteCohort(c.id);
        notify('Cohort deleted.');
        await load();
      } catch (err: any) {
        notify(err?.message || 'Could not delete cohort.');
      }
    }
  };

  const exportCsv = (c: db.CohortSummary) => {
    const header = ['Cohort', 'Course', 'Due Date', 'Learner', 'Email', 'Lessons Done', 'Lessons Total', 'Completion %', 'Quizzes Passed', 'Modules Total', 'Avg Quiz Score', 'Status'];
    const dueStr = c.dueAt ? new Date(c.dueAt).toISOString().slice(0, 10) : '';
    const rows = c.members.map(m => [
      c.name,
      c.planTitle,
      dueStr,
      m.name,
      m.email,
      m.lessonsDone,
      m.lessonsTotal,
      `${m.percent}%`,
      m.quizzesPassed,
      m.modulesTotal,
      m.avgScore !== null ? `${m.avgScore}%` : '',
      STATUS_BADGE[m.status].label,
    ]);
    const csv = [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cohort';
    a.download = `${slug}-compliance.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Panel title={`Team & classroom cohorts (${cohorts.length})`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-brand-text-muted">
          Assign a course to a group of learners, track completion and quiz scores, and export CSV compliance reports.
        </p>
        <button type="button" onClick={() => setShowForm(s => !s)} className="btn-primary text-xs">
          {showForm ? 'Cancel' : 'New cohort'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="mb-5 space-y-3 rounded-lg border border-brand-border bg-brand-surface-light/50 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-brand-text-muted">Cohort name</label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Q1 Security Onboarding"
                className="field"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-brand-text-muted">Assigned course</label>
              <select value={planId} onChange={e => setPlanId(e.target.value)} className="field" required>
                <option value="">Select a course…</option>
                {plans.map(p => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-brand-text-muted">Due date (optional)</label>
              <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="field" />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-brand-text-muted">Members ({selectedIds.length} selected)</span>
              <button
                type="button"
                onClick={() => setSelectedIds(selectedIds.length === users.length ? [] : users.map(u => u.id))}
                className="text-xs text-brand-accent hover:underline"
              >
                {selectedIds.length === users.length ? 'Clear all' : 'Select all'}
              </button>
            </div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-brand-border bg-brand-surface p-2">
              {users.map(u => {
                const checked = selectedIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${checked ? 'border-brand-accent bg-brand-accent/15 text-brand-text' : 'border-brand-border text-brand-text-muted hover:text-brand-text'}`}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleMember(u.id)} className="sr-only" />
                    <span>{u.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={creating} className="btn-primary text-xs">
              {creating ? 'Creating…' : 'Create cohort'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-brand-text-muted">Loading cohorts…</p>
      ) : cohorts.length === 0 ? (
        <p className="text-sm text-brand-text-muted">No cohorts yet. Create one to track a classroom or team against a shared course.</p>
      ) : (
        <div className="space-y-4">
          {cohorts.map(c => {
            const avgPct = c.members.length ? Math.round(c.members.reduce((a, m) => a + m.percent, 0) / c.members.length) : 0;
            const completedCount = c.members.filter(m => m.status === 'completed').length;
            return (
              <div key={c.id} className="rounded-lg border border-brand-border bg-brand-surface p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-semibold">{c.name}</h4>
                    <p className="text-xs text-brand-text-muted">
                      Course: <span className="text-brand-text">{c.planTitle}</span>
                      {' · '}
                      {completedCount}/{c.members.length} completed ({avgPct}% avg)
                      {c.dueAt && ` · Due ${new Date(c.dueAt).toLocaleDateString()}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => exportCsv(c)} className="btn-quiet px-2.5 py-1 text-xs">
                      Export CSV
                    </button>
                    <button type="button" onClick={() => handleDelete(c)} className="icon-btn hover:text-brand-bad" aria-label={`Delete cohort ${c.name}`}>
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-brand-text-muted">
                      <tr className="border-b border-brand-border">
                        <th className="py-1.5 pr-3 font-normal">Learner</th>
                        <th className="py-1.5 pr-3 font-normal">Progress</th>
                        <th className="py-1.5 pr-3 font-normal">Quizzes</th>
                        <th className="py-1.5 pr-3 font-normal">Avg score</th>
                        <th className="py-1.5 font-normal">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.members.map(m => {
                        const badge = STATUS_BADGE[m.status];
                        return (
                          <tr key={m.userId} className="border-b border-brand-border/50 last:border-0">
                            <td className="py-2 pr-3">
                              <span className="font-medium text-brand-text">{m.name}</span>
                              <span className="ml-1.5 text-brand-text-muted">{m.email}</span>
                            </td>
                            <td className="py-2 pr-3 tabular-nums">
                              {m.percent}% <span className="text-brand-text-muted">({m.lessonsDone}/{m.lessonsTotal})</span>
                            </td>
                            <td className="py-2 pr-3 tabular-nums">
                              {m.quizzesPassed}/{m.modulesTotal}
                            </td>
                            <td className="py-2 pr-3 tabular-nums">
                              {m.avgScore !== null ? `${m.avgScore}%` : '—'}
                            </td>
                            <td className="py-2">
                              <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
};
