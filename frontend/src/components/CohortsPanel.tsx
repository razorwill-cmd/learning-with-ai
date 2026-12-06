import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan } from '../types';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { notify } from './Toast';
import { paths } from '../lib/paths';
import * as db from '../services/db';

interface CohortsPanelProps {
  users: AppUser[];
  plans: LearningPlan[];
}

const STATUS_BADGE: Record<db.CohortMemberProgress['status'], { label: string; cls: string }> = {
  completed: { label: 'Completed', cls: 'bg-brand-good/15 text-brand-good' },
  in_progress: { label: 'In progress', cls: 'bg-brand-gold/15 text-brand-gold-text' },
  overdue: { label: 'Overdue', cls: 'bg-brand-bad/15 text-brand-bad' },
  not_started: { label: 'Not started', cls: 'bg-brand-surface-light text-brand-text-muted' },
};

const csvEscape = (v: unknown): string => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const toDateInput = (ts: number | null): string => {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const gradeLetter = (score: number | null, given?: string | null): string | null => {
  if (given) return given;
  if (score === null || !Number.isFinite(score)) return null;
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
};

const gradeBadgeClass = (grade: string): string => {
  if (grade === 'A' || grade === 'B') return 'bg-brand-good/15 text-brand-good';
  if (grade === 'C') return 'bg-brand-gold/20 text-brand-gold-text';
  return 'bg-brand-bad/15 text-brand-bad';
};

const downloadCheatSheet = (
  title: string,
  subtitle: string,
  questions: db.GeneratedQuizQuestion[],
) => {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const lines: string[] = [
    `# ADMIN CHEAT SHEET / ANSWER KEY`,
    `## ${title}`,
    subtitle ? `${subtitle}` : '',
    `Generated: ${new Date().toLocaleString()}`,
    `Total Questions: ${questions.length}`,
    '',
    '---',
    '',
  ];
  questions.forEach((q, idx) => {
    const ansLetter = letters[q.correctOptionIndex] || String(q.correctOptionIndex + 1);
    const ansText = q.options[q.correctOptionIndex] || '';
    lines.push(`### Q${idx + 1}. ${q.question}`);
    q.options.forEach((opt, oi) => {
      const mark = oi === q.correctOptionIndex ? ' ✅ [CORRECT]' : '';
      lines.push(`- **${letters[oi] || oi + 1}.** ${opt}${mark}`);
    });
    lines.push(`**Answer:** ${ansLetter} — ${ansText}`);
    if (q.explanation) lines.push(`**Explanation:** ${q.explanation}`);
    lines.push('');
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'quiz';
  a.download = `${slug}-answer-key.md`;
  a.click();
  URL.revokeObjectURL(url);
};

export const CohortsPanel: React.FC<CohortsPanelProps> = ({ users, plans }) => {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [cohorts, setCohorts] = useState<db.CohortSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [planId, setPlanId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Custom Lesson -> Assign Cohort form state
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [clCohortName, setClCohortName] = useState('');
  const [clTitle, setClTitle] = useState('');
  const [clSummary, setClSummary] = useState('');
  const [clBody, setClBody] = useState('');
  const [clDueDate, setClDueDate] = useState('');
  const [clSelectedIds, setClSelectedIds] = useState<string[]>([]);
  const [clQuiz, setClQuiz] = useState<{ question: string; options: string[]; correctAnswer: number; explanation: string }[]>([]);
  const [clCreating, setClCreating] = useState(false);

  // AI Quiz Cohort + Admin Cheat Sheet state
  const [showQuizForm, setShowQuizForm] = useState(false);
  const [qzTopic, setQzTopic] = useState('');
  const [qzCount, setQzCount] = useState(10);
  const [qzDifficulty, setQzDifficulty] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [qzNotes, setQzNotes] = useState('');
  const [qzGenerating, setQzGenerating] = useState(false);
  const [qzGenerated, setQzGenerated] = useState<db.GeneratedCohortQuiz | null>(null);
  const [qzCohortName, setQzCohortName] = useState('');
  const [qzDueDate, setQzDueDate] = useState('');
  const [qzSelectedIds, setQzSelectedIds] = useState<string[]>([]);
  const [qzSending, setQzSending] = useState(false);

  // Saved Cheat Sheet Modal (re-open anytime from any cohort card)
  const [cheatSheetModal, setCheatSheetModal] = useState<db.CohortAnswerKey | null>(null);
  const [loadingCheatId, setLoadingCheatId] = useState<string | null>(null);

  // Per-cohort inline drawer states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [addingId, setAddingId] = useState<string | null>(null);
  const [addIds, setAddIds] = useState<string[]>([]);
  const [savingAdd, setSavingAdd] = useState(false);

  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [nudgeText, setNudgeText] = useState('');
  const [sendingNudge, setSendingNudge] = useState(false);

  const [startingMeetId, setStartingMeetId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<Record<string, string>>({});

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

  const stats = useMemo(() => {
    const allMembers = cohorts.flatMap(c => c.members);
    const totalEnrollments = allMembers.length;
    const completed = allMembers.filter(m => m.status === 'completed').length;
    const overdue = allMembers.filter(m => m.status === 'overdue').length;
    const avgPct = totalEnrollments
      ? Math.round(allMembers.reduce((sum, m) => sum + m.percent, 0) / totalEnrollments)
      : 0;
    return { totalEnrollments, completed, overdue, avgPct };
  }, [cohorts]);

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
      notify('Cohort created and learners notified.');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not create cohort.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateCustomLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clCohortName.trim() || !clTitle.trim() || !clBody.trim() || clSelectedIds.length === 0) {
      notify('Enter a cohort name, lesson title, lesson content, and select at least one learner.');
      return;
    }
    setClCreating(true);
    try {
      const dueAt = clDueDate ? new Date(`${clDueDate}T23:59:59`).getTime() : null;
      const cleanQuiz = clQuiz
        .map(q => ({
          question: q.question.trim(),
          options: q.options.map(o => o.trim()).filter(Boolean),
          correctAnswer: q.correctAnswer,
          ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {}),
        }))
        .filter(q => q.question && q.options.length >= 2);
      await db.createCustomLessonCohort({
        cohortName: clCohortName.trim(),
        lessonTitle: clTitle.trim(),
        lessonSummary: clSummary.trim() || undefined,
        lessonBody: clBody.trim(),
        dueAt,
        memberIds: clSelectedIds,
        quizQuestions: cleanQuiz.length ? cleanQuiz : undefined,
      });
      setClCohortName('');
      setClTitle('');
      setClSummary('');
      setClBody('');
      setClDueDate('');
      setClSelectedIds([]);
      setClQuiz([]);
      setShowCustomForm(false);
      notify('Custom lesson created and assigned to cohort!');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not create custom lesson cohort.', 'error');
    } finally {
      setClCreating(false);
    }
  };

  const handleGenerateAiQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qzTopic.trim()) {
      notify('Enter what the quiz is about.');
      return;
    }
    setQzGenerating(true);
    try {
      const res = await db.generateCohortQuiz({
        topic: qzTopic.trim(),
        questionCount: qzCount,
        difficulty: qzDifficulty,
        notes: qzNotes.trim() || undefined,
      });
      setQzGenerated(res);
      if (!qzCohortName.trim()) setQzCohortName(res.title);
      notify(`Generated ${res.questions.length}-question quiz & admin cheat sheet!`);
    } catch (err: any) {
      notify(err?.message || 'Could not generate quiz.', 'error');
    } finally {
      setQzGenerating(false);
    }
  };

  const handleSendQuizCohort = async () => {
    if (!qzGenerated) return;
    if (!qzCohortName.trim() || qzSelectedIds.length === 0) {
      notify('Enter a cohort name and select at least one learner.');
      return;
    }
    setQzSending(true);
    try {
      const dueAt = qzDueDate ? new Date(`${qzDueDate}T23:59:59`).getTime() : null;
      await db.createQuizCohort({
        cohortName: qzCohortName.trim(),
        quizTitle: qzGenerated.title,
        quizSummary: qzGenerated.summary,
        dueAt,
        memberIds: qzSelectedIds,
        questions: qzGenerated.questions,
      });
      setQzTopic('');
      setQzNotes('');
      setQzGenerated(null);
      setQzCohortName('');
      setQzDueDate('');
      setQzSelectedIds([]);
      setShowQuizForm(false);
      notify('Cohort quiz sent to learners!');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not send quiz cohort.', 'error');
    } finally {
      setQzSending(false);
    }
  };

  const openCheatSheet = async (c: db.CohortSummary) => {
    setLoadingCheatId(c.id);
    try {
      const key = await db.getCohortAnswerKey(c.id);
      if (!key.modules.length) {
        notify('This cohort course does not have any quiz questions yet.');
      } else {
        setCheatSheetModal(key);
      }
    } catch (err: any) {
      notify(err?.message || 'Could not load answer key.', 'error');
    } finally {
      setLoadingCheatId(null);
    }
  };

  const openEdit = (c: db.CohortSummary) => {
    setAddingId(null);
    setNudgingId(null);
    if (editingId === c.id) {
      setEditingId(null);
      return;
    }
    setEditingId(c.id);
    setEditName(c.name);
    setEditDueDate(toDateInput(c.dueAt));
  };

  const saveEdit = async (c: db.CohortSummary) => {
    if (!editName.trim()) {
      notify('Cohort name cannot be empty.');
      return;
    }
    setSavingEdit(true);
    try {
      const dueAt = editDueDate ? new Date(`${editDueDate}T23:59:59`).getTime() : null;
      await db.updateCohort(c.id, { name: editName.trim(), dueAt });
      setEditingId(null);
      notify('Cohort updated.');
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not update cohort.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const openAddMembers = (c: db.CohortSummary) => {
    setEditingId(null);
    setNudgingId(null);
    if (addingId === c.id) {
      setAddingId(null);
      return;
    }
    setAddingId(c.id);
    setAddIds([]);
  };

  const saveAddMembers = async (c: db.CohortSummary) => {
    if (!addIds.length) return;
    setSavingAdd(true);
    try {
      const res = await db.addCohortMembers(c.id, addIds);
      setAddingId(null);
      setAddIds([]);
      notify(`Added ${res.added} ${res.added === 1 ? 'learner' : 'learners'} to ${c.name}.`);
      await load();
    } catch (err: any) {
      notify(err?.message || 'Could not add learners.', 'error');
    } finally {
      setSavingAdd(false);
    }
  };

  const handleRemoveMember = async (c: db.CohortSummary, m: db.CohortMemberProgress) => {
    if (
      await confirm({
        title: `Remove ${m.name} from “${c.name}”?`,
        body: 'They will be removed from this cohort roster (their existing course progress is kept).',
        action: 'Remove learner',
        danger: true,
      })
    ) {
      try {
        await db.removeCohortMember(c.id, m.userId);
        notify(`Removed ${m.name} from ${c.name}.`);
        await load();
      } catch (err: any) {
        notify(err?.message || 'Could not remove learner.', 'error');
      }
    }
  };

  const openNudge = (c: db.CohortSummary) => {
    setEditingId(null);
    setAddingId(null);
    if (nudgingId === c.id) {
      setNudgingId(null);
      return;
    }
    setNudgingId(c.id);
    setNudgeText('');
  };

  const sendCohortNudge = async (c: db.CohortSummary, singleUser?: db.CohortMemberProgress) => {
    setSendingNudge(true);
    try {
      const res = await db.nudgeCohort(c.id, {
        ...(singleUser ? { userId: singleUser.userId } : {}),
        ...(nudgeText.trim() && !singleUser ? { message: nudgeText.trim() } : {}),
      });
      if (!singleUser) {
        setNudgingId(null);
        setNudgeText('');
      }
      notify(
        res.sent > 0
          ? singleUser
            ? `Sent reminder to ${singleUser.name}.`
            : `Sent reminder to ${res.sent} ${res.sent === 1 ? 'learner' : 'learners'}.`
          : 'Everyone in this cohort is already completed!',
      );
    } catch (err: any) {
      notify(err?.message || 'Could not send reminder.', 'error');
    } finally {
      setSendingNudge(false);
    }
  };

  const startCohortLiveMeet = async (c: db.CohortSummary) => {
    const memberIds = c.members.map(m => m.userId);
    if (!memberIds.length) {
      notify('Add at least one learner to start a cohort Live Meet.');
      return;
    }
    setStartingMeetId(c.id);
    try {
      await db.createLiveMeeting({
        title: `${c.name} — Live Session`,
        description: `Cohort check-in for "${c.planTitle}".`,
        scheduledAt: Date.now(),
        durationMin: 60,
        startNow: true,
        announceInChat: false,
        isPrivate: true,
        invitedUserIds: memberIds,
      });
      window.dispatchEvent(new Event('lwa:features-changed'));
      notify(`Started private Live Meet for ${c.name}!`);
      navigate(paths.liveChat);
    } catch (err: any) {
      notify(err?.message || 'Could not start cohort Live Meet.', 'error');
    } finally {
      setStartingMeetId(null);
    }
  };

  const handleDelete = async (c: db.CohortSummary) => {
    if (
      await confirm({
        title: `Delete cohort “${c.name}”?`,
        body: 'Removes this cohort group. Learners keep their courses and progress.',
        action: 'Delete cohort',
        danger: true,
      })
    ) {
      try {
        await db.deleteCohort(c.id);
        notify('Cohort deleted.');
        await load();
      } catch (err: any) {
        notify(err?.message || 'Could not delete cohort.', 'error');
      }
    }
  };

  const exportCsv = (c: db.CohortSummary) => {
    const header = ['Cohort', 'Course', 'Due Date', 'Learner', 'Email', 'Lessons Done', 'Lessons Total', 'Completion %', 'Quizzes Passed', 'Modules Total', 'Avg Quiz Score', 'Grade', 'Status'];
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
      gradeLetter(m.avgScore, m.grade) || '',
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
    <div className="space-y-4">
      {/* 4-Stat Cohort Overview Strip */}
      {cohorts.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Active cohorts</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-brand-text">{cohorts.length}</dd>
          </div>
          <div className="card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Enrolled seats</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-brand-text">{stats.totalEnrollments}</dd>
          </div>
          <div className="card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Avg completion</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-brand-gold-text">{stats.avgPct}%</dd>
          </div>
          <div className="card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Overdue</dt>
            <dd className={`mt-1 text-2xl font-semibold tabular-nums ${stats.overdue > 0 ? 'text-brand-bad' : 'text-brand-good'}`}>
              {stats.overdue}
            </dd>
          </div>
        </dl>
      )}

      <Panel title={`Team & classroom cohorts (${cohorts.length})`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-brand-text-muted">
            Assign courses with deadlines, manage learners, send instant reminders, launch cohort Live Meets, and export compliance reports.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setShowQuizForm(s => !s); setShowCustomForm(false); setShowForm(false); }}
              className={showQuizForm ? 'btn-quiet text-xs' : 'btn-quiet border-brand-gold/50 text-xs text-brand-gold-text'}
            >
              {showQuizForm ? 'Cancel' : '✨ AI Quiz Cohort'}
            </button>
            <button
              type="button"
              onClick={() => { setShowCustomForm(s => !s); setShowQuizForm(false); setShowForm(false); }}
              className="btn-quiet text-xs"
            >
              {showCustomForm ? 'Cancel' : '+ Custom lesson'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(s => !s); setShowCustomForm(false); setShowQuizForm(false); }}
              className="btn-primary text-xs"
            >
              {showForm ? 'Cancel' : '+ New cohort'}
            </button>
          </div>
        </div>

        {/* AI Quiz Generator + Admin Cheat Sheet + Send to Cohort */}
        {showQuizForm && (
          <div className="mb-5 space-y-4 rounded-xl border border-brand-gold/45 bg-brand-well/60 p-4">
            <div>
              <h4 className="text-sm font-semibold text-brand-text">✨ Generate AI Quiz, Admin Cheat Sheet &amp; Send to Cohort</h4>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                Tell the AI what the quiz is about and how many questions you want. Review the instant Admin Cheat Sheet / Answer Key, then send it to learners and track their grades.
              </p>
            </div>

            <form onSubmit={handleGenerateAiQuiz} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-brand-text-muted">What is the quiz about?</label>
                  <input
                    type="text"
                    value={qzTopic}
                    onChange={e => setQzTopic(e.target.value)}
                    placeholder="e.g. Phishing Awareness & Password Security"
                    className="field"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand-text-muted">Number of questions (3–25)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={3}
                      max={25}
                      value={qzCount}
                      onChange={e => setQzCount(Math.min(25, Math.max(3, Number(e.target.value) || 5)))}
                      className="field w-20"
                    />
                    <div className="flex gap-1">
                      {[5, 10, 15].map(n => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setQzCount(n)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                            qzCount === n
                              ? 'border-brand-gold bg-brand-gold text-brand-ink'
                              : 'border-brand-border bg-brand-surface text-brand-text-muted hover:text-brand-text'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand-text-muted">Difficulty</label>
                  <select
                    value={qzDifficulty}
                    onChange={e => setQzDifficulty(e.target.value as 'beginner' | 'intermediate' | 'advanced')}
                    className="field"
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Focus areas / extra instructions (optional)</label>
                <input
                  type="text"
                  value={qzNotes}
                  onChange={e => setQzNotes(e.target.value)}
                  placeholder="e.g. Focus on real-world scenarios, chapter 3 concepts, or common mistakes"
                  className="field"
                />
              </div>

              <div className="flex justify-end">
                <button type="submit" disabled={qzGenerating} className="btn-primary text-xs">
                  {qzGenerating ? 'Generating quiz & cheat sheet…' : qzGenerated ? 'Regenerate quiz' : '✨ Generate Quiz & Cheat Sheet'}
                </button>
              </div>
            </form>

            {qzGenerated && (
              <div className="space-y-4 border-t border-brand-border pt-4">
                {/* Admin Cheat Sheet Preview */}
                <div className="rounded-xl border border-brand-good/35 bg-brand-surface p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center rounded-full bg-brand-good/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-good">
                        Admin Cheat Sheet / Answer Key
                      </span>
                      <h5 className="mt-1 text-sm font-semibold text-brand-text">{qzGenerated.title}</h5>
                      <p className="text-xs text-brand-text-muted">{qzGenerated.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadCheatSheet(qzGenerated.title, qzGenerated.summary, qzGenerated.questions)}
                      className="btn-quiet px-3 py-1.5 text-xs"
                    >
                      ⬇ Download Cheat Sheet
                    </button>
                  </div>

                  <ol className="max-h-72 space-y-2.5 overflow-y-auto pr-1 text-xs">
                    {qzGenerated.questions.map((q, idx) => {
                      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
                      return (
                        <li key={idx} className="rounded-lg border border-brand-border/70 bg-brand-well/40 p-3">
                          <p className="font-semibold text-brand-text">
                            {idx + 1}. {q.question}
                          </p>
                          <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
                            {q.options.map((opt, oi) => {
                              const right = oi === q.correctOptionIndex;
                              return (
                                <li
                                  key={oi}
                                  className={`rounded-md px-2 py-1 ${
                                    right
                                      ? 'border border-brand-good/40 bg-brand-good/15 font-semibold text-brand-good'
                                      : 'text-brand-text-muted'
                                  }`}
                                >
                                  <span className="mr-1 font-bold">{letters[oi]}.</span>
                                  {opt}
                                  {right && ' ✓'}
                                </li>
                              );
                            })}
                          </ul>
                          {q.explanation && (
                            <p className="mt-1.5 text-[11px] text-brand-text-muted">
                              <strong className="text-brand-text">Key note:</strong> {q.explanation}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Assign Generated Quiz to Cohort */}
                <div className="space-y-3 rounded-xl border border-brand-border bg-brand-surface p-4">
                  <p className="text-xs font-semibold text-brand-text">Send this quiz out to a cohort</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-brand-text-muted">Cohort name</label>
                      <input
                        type="text"
                        value={qzCohortName}
                        onChange={e => setQzCohortName(e.target.value)}
                        placeholder="e.g. Week 2 Quiz — Readers Club"
                        className="field"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-brand-text-muted">Due date (optional)</label>
                      <input type="date" value={qzDueDate} onChange={e => setQzDueDate(e.target.value)} className="field" />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-medium text-brand-text-muted">Select learners ({qzSelectedIds.length} selected)</span>
                      <button
                        type="button"
                        onClick={() => setQzSelectedIds(qzSelectedIds.length === users.length ? [] : users.map(u => u.id))}
                        className="text-xs font-medium text-brand-gold-text hover:underline"
                      >
                        {qzSelectedIds.length === users.length ? 'Clear all' : 'Select all'}
                      </button>
                    </div>
                    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-brand-border bg-brand-well/40 p-2">
                      {users.map(u => {
                        const checked = qzSelectedIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                              checked
                                ? 'border-brand-gold bg-brand-gold/15 font-medium text-brand-text'
                                : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setQzSelectedIds(prev => (prev.includes(u.id) ? prev.filter(x => x !== u.id) : [...prev, u.id]))
                              }
                              className="sr-only"
                            />
                            <span>{u.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={qzSending}
                      onClick={() => void handleSendQuizCohort()}
                      className="btn-primary text-xs"
                    >
                      {qzSending ? 'Sending quiz…' : 'Send Quiz to Cohort'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {showCustomForm && (
          <form onSubmit={handleCreateCustomLesson} className="mb-5 space-y-4 rounded-xl border border-brand-gold/40 bg-brand-well/60 p-4">
            <div>
              <h4 className="text-sm font-semibold text-brand-text">Create custom lesson &amp; assign as cohort</h4>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                Write your own lesson in Markdown (zero AI cost), optionally add quick quiz questions, and assign it directly to learners.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Cohort name</label>
                <input
                  type="text"
                  value={clCohortName}
                  onChange={e => setClCohortName(e.target.value)}
                  placeholder="e.g. Week 1 Orientation"
                  className="field"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Lesson title</label>
                <input
                  type="text"
                  value={clTitle}
                  onChange={e => setClTitle(e.target.value)}
                  placeholder="e.g. Team Handbook & Standards"
                  className="field"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Due date (optional)</label>
                <input type="date" value={clDueDate} onChange={e => setClDueDate(e.target.value)} className="field" />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-brand-text-muted">Short summary (optional)</label>
              <input
                type="text"
                value={clSummary}
                onChange={e => setClSummary(e.target.value)}
                placeholder="One-line overview shown on the learner's course page"
                className="field"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-brand-text-muted">
                Lesson content <span className="font-normal">(supports Markdown headings, lists, bold, links &amp; code blocks)</span>
              </label>
              <textarea
                rows={7}
                value={clBody}
                onChange={e => setClBody(e.target.value)}
                placeholder={'## Overview\nWrite your lesson here...\n\n- Key takeaway 1\n- Key takeaway 2'}
                className="field font-mono text-xs leading-relaxed"
                required
              />
            </div>

            {/* Optional Quick Quiz Builder */}
            <div className="space-y-2.5 rounded-lg border border-brand-border bg-brand-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-brand-text">Quick quiz questions ({clQuiz.length}, optional)</span>
                <button
                  type="button"
                  onClick={() =>
                    setClQuiz(prev => [...prev, { question: '', options: ['', '', '', ''], correctAnswer: 0, explanation: '' }])
                  }
                  className="btn-quiet px-2.5 py-1 text-xs"
                >
                  + Add question
                </button>
              </div>
              {clQuiz.map((q, qi) => (
                <div key={qi} className="space-y-2 rounded-lg border border-brand-border/70 bg-brand-well/40 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-brand-text-muted">Question {qi + 1}</span>
                    <button
                      type="button"
                      onClick={() => setClQuiz(prev => prev.filter((_, idx) => idx !== qi))}
                      className="text-[11px] text-brand-text-muted hover:text-brand-bad"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    type="text"
                    value={q.question}
                    onChange={e =>
                      setClQuiz(prev => prev.map((item, idx) => (idx === qi ? { ...item, question: e.target.value } : item)))
                    }
                    placeholder="Enter question prompt…"
                    className="field-sm w-full"
                  />
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((opt, oi) => (
                      <label key={oi} className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name={`cl-quiz-${qi}`}
                          checked={q.correctAnswer === oi}
                          onChange={() =>
                            setClQuiz(prev => prev.map((item, idx) => (idx === qi ? { ...item, correctAnswer: oi } : item)))
                          }
                          title="Mark as correct answer"
                        />
                        <input
                          type="text"
                          value={opt}
                          onChange={e =>
                            setClQuiz(prev =>
                              prev.map((item, idx) =>
                                idx === qi
                                  ? { ...item, options: item.options.map((o, k) => (k === oi ? e.target.value : o)) }
                                  : item,
                              ),
                            )
                          }
                          placeholder={`Option ${oi + 1}${oi < 2 ? '' : ' (optional)'}`}
                          className="field-sm flex-1"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-brand-text-muted">Assign to learners ({clSelectedIds.length} selected)</span>
                <button
                  type="button"
                  onClick={() => setClSelectedIds(clSelectedIds.length === users.length ? [] : users.map(u => u.id))}
                  className="text-xs font-medium text-brand-gold-text hover:underline"
                >
                  {clSelectedIds.length === users.length ? 'Clear all' : 'Select all'}
                </button>
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-brand-border bg-brand-surface p-2">
                {users.map(u => {
                  const checked = clSelectedIds.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                        checked
                          ? 'border-brand-gold bg-brand-gold/15 font-medium text-brand-text'
                          : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setClSelectedIds(prev => (prev.includes(u.id) ? prev.filter(x => x !== u.id) : [...prev, u.id]))
                        }
                        className="sr-only"
                      />
                      <span>{u.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={clCreating} className="btn-primary text-xs">
                {clCreating ? 'Creating & assigning…' : 'Create lesson & assign cohort'}
              </button>
            </div>
          </form>
        )}

        {showForm && (
          <form onSubmit={handleCreate} className="mb-5 space-y-3 rounded-xl border border-brand-border bg-brand-well/60 p-4">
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
                  className="text-xs font-medium text-brand-gold-text hover:underline"
                >
                  {selectedIds.length === users.length ? 'Clear all' : 'Select all'}
                </button>
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-brand-border bg-brand-surface p-2">
                {users.map(u => {
                  const checked = selectedIds.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                        checked
                          ? 'border-brand-gold bg-brand-gold/15 font-medium text-brand-text'
                          : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                      }`}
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
              const overdueCount = c.members.filter(m => m.status === 'overdue').length;
              const existingIds = new Set(c.members.map(m => m.userId));
              const availableToAdd = users.filter(u => !existingIds.has(u.id));
              const activeFilter = statusFilter[c.id] || 'all';
              const shownMembers = activeFilter === 'all' ? c.members : c.members.filter(m => m.status === activeFilter);

              const now = Date.now();
              const daysLeft = c.dueAt ? Math.ceil((c.dueAt - now) / 86_400_000) : null;
              const isPastDue = Boolean(c.dueAt && now > c.dueAt);

              return (
                <div key={c.id} className="overflow-hidden rounded-xl border border-brand-border bg-brand-surface shadow-sm">
                  {/* Cohort Header */}
                  <div className="border-b border-brand-border/70 bg-brand-well/40 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-semibold text-brand-text">{c.name}</h4>
                          {c.dueAt ? (
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                isPastDue && completedCount < c.members.length
                                  ? 'bg-brand-bad/15 text-brand-bad'
                                  : 'border border-brand-border bg-brand-surface text-brand-text-muted'
                              }`}
                            >
                              Due {new Date(c.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                              {daysLeft !== null && !isPastDue && ` · ${daysLeft <= 0 ? 'today' : `${daysLeft}d left`}`}
                            </span>
                          ) : (
                            <span className="rounded-full border border-brand-border bg-brand-surface px-2.5 py-0.5 text-[11px] text-brand-text-muted">
                              Self-paced
                            </span>
                          )}
                          {overdueCount > 0 && (
                            <span className="rounded-full bg-brand-bad/15 px-2 py-0.5 text-[11px] font-semibold text-brand-bad">
                              {overdueCount} overdue
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-brand-text-muted">
                          Course: <span className="font-medium text-brand-text">{c.planTitle}</span>
                          {' · '}
                          {completedCount}/{c.members.length} completed ({avgPct}% avg)
                        </p>
                      </div>

                      {/* Premium Action Bar */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={startingMeetId === c.id}
                          onClick={() => void startCohortLiveMeet(c)}
                          className="btn-primary px-2.5 py-1.5 text-xs"
                          title="Start a private Live Meet with everyone in this cohort"
                        >
                          {startingMeetId === c.id ? 'Starting…' : '📹 Live Meet'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openNudge(c)}
                          className={`btn-quiet px-2.5 py-1.5 text-xs ${nudgingId === c.id ? '!border-brand-gold text-brand-gold-text' : ''}`}
                          title="Send a reminder or announcement to cohort learners"
                        >
                          🔔 Nudge
                        </button>
                        <button
                          type="button"
                          onClick={() => openAddMembers(c)}
                          className={`btn-quiet px-2.5 py-1.5 text-xs ${addingId === c.id ? '!border-brand-gold text-brand-gold-text' : ''}`}
                        >
                          + Add learners
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className={`btn-quiet px-2.5 py-1.5 text-xs ${editingId === c.id ? '!border-brand-gold text-brand-gold-text' : ''}`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={loadingCheatId === c.id}
                          onClick={() => void openCheatSheet(c)}
                          className="btn-quiet px-2.5 py-1.5 text-xs"
                          title="View or download the Admin Answer Key / Cheat Sheet"
                        >
                          {loadingCheatId === c.id ? 'Loading…' : '📋 Cheat sheet'}
                        </button>
                        <button type="button" onClick={() => exportCsv(c)} className="btn-quiet px-2.5 py-1.5 text-xs">
                          CSV
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="icon-btn hover:text-brand-bad"
                          aria-label={`Delete cohort ${c.name}`}
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Visual Cohort Progress Bar */}
                    <div className="mt-3 flex items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-brand-border/70">
                        <div
                          className="h-full rounded-full bg-brand-gold transition-all duration-300"
                          style={{ width: `${avgPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-semibold tabular-nums text-brand-text-muted">{avgPct}%</span>
                    </div>
                  </div>

                  {/* Inline Drawer: Edit Name & Due Date */}
                  {editingId === c.id && (
                    <div className="flex flex-wrap items-end gap-3 border-b border-brand-border bg-brand-well/60 px-4 py-3 text-xs">
                      <label className="min-w-[200px] flex-1 space-y-1">
                        <span className="font-medium text-brand-text-muted">Cohort name</span>
                        <input
                          type="text"
                          value={editName}
                          onChange={e => setEditName(e.target.value)}
                          className="field-sm w-full"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="font-medium text-brand-text-muted">Due date</span>
                        <input
                          type="date"
                          value={editDueDate}
                          onChange={e => setEditDueDate(e.target.value)}
                          className="field-sm"
                        />
                      </label>
                      <div className="flex items-center gap-1.5">
                        {editDueDate && (
                          <button type="button" onClick={() => setEditDueDate('')} className="btn-quiet px-2.5 py-1.5 text-xs">
                            Clear date
                          </button>
                        )}
                        <button type="button" onClick={() => setEditingId(null)} className="btn-quiet px-2.5 py-1.5 text-xs">
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void saveEdit(c)}
                          className="btn-primary px-3 py-1.5 text-xs"
                        >
                          {savingEdit ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Drawer: Add Learners */}
                  {addingId === c.id && (
                    <div className="space-y-2.5 border-b border-brand-border bg-brand-well/60 px-4 py-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-brand-text">Add learners to {c.name}</span>
                        <button type="button" onClick={() => setAddingId(null)} className="text-brand-text-muted hover:text-brand-text">
                          Close
                        </button>
                      </div>
                      {availableToAdd.length === 0 ? (
                        <p className="text-brand-text-muted">All registered users are already in this cohort.</p>
                      ) : (
                        <>
                          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-brand-border bg-brand-surface p-2">
                            {availableToAdd.map(u => {
                              const checked = addIds.includes(u.id);
                              return (
                                <label
                                  key={u.id}
                                  className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
                                    checked
                                      ? 'border-brand-gold bg-brand-gold/15 font-medium text-brand-text'
                                      : 'border-brand-border text-brand-text-muted hover:text-brand-text'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setAddIds(prev => (prev.includes(u.id) ? prev.filter(x => x !== u.id) : [...prev, u.id]))
                                    }
                                    className="sr-only"
                                  />
                                  <span>{u.name}</span>
                                </label>
                              );
                            })}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={savingAdd || addIds.length === 0}
                              onClick={() => void saveAddMembers(c)}
                              className="btn-primary px-3.5 py-1.5 text-xs"
                            >
                              {savingAdd ? 'Adding…' : `Add ${addIds.length} selected`}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Inline Drawer: Nudge / Announcement */}
                  {nudgingId === c.id && (
                    <div className="space-y-2.5 border-b border-brand-border bg-brand-well/60 px-4 py-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-brand-text">
                          Send reminder / announcement to incomplete learners ({c.members.filter(m => m.status !== 'completed').length})
                        </span>
                        <button type="button" onClick={() => setNudgingId(null)} className="text-brand-text-muted hover:text-brand-text">
                          Close
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={nudgeText}
                          onChange={e => setNudgeText(e.target.value)}
                          placeholder="Leave blank for default deadline reminder, or type a custom note…"
                          className="field-sm min-w-[240px] flex-1"
                        />
                        <button
                          type="button"
                          disabled={sendingNudge}
                          onClick={() => void sendCohortNudge(c)}
                          className="btn-primary px-3.5 py-1.5 text-xs"
                        >
                          {sendingNudge ? 'Sending…' : 'Send reminder'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Status Filter Pills (when 2+ members) */}
                  {c.members.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-brand-border/50 px-4 py-2 text-[11px]">
                      {(['all', 'completed', 'in_progress', 'overdue', 'not_started'] as const).map(key => {
                        const count = key === 'all' ? c.members.length : c.members.filter(m => m.status === key).length;
                        if (key !== 'all' && count === 0) return null;
                        const active = activeFilter === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setStatusFilter(prev => ({ ...prev, [c.id]: key }))}
                            className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                              active
                                ? 'bg-brand-gold text-brand-ink'
                                : 'bg-brand-well text-brand-text-muted hover:text-brand-text'
                            }`}
                          >
                            {key === 'all' ? 'All' : STATUS_BADGE[key].label} ({count})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Learner Roster Table */}
                  <div className="overflow-x-auto px-4 py-2">
                    <table className="w-full text-left text-xs">
                      <thead className="text-brand-text-muted">
                        <tr className="border-b border-brand-border">
                          <th className="py-2 pr-3 font-medium">Learner</th>
                          <th className="py-2 pr-3 font-medium">Progress</th>
                          <th className="py-2 pr-3 font-medium">Quizzes</th>
                          <th className="py-2 pr-3 font-medium">Grade</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownMembers.map(m => {
                          const badge = STATUS_BADGE[m.status];
                          return (
                            <tr key={m.userId} className="border-b border-brand-border/50 last:border-0">
                              <td className="py-2.5 pr-3">
                                <span className="font-medium text-brand-text">{m.name}</span>
                                <span className="ml-1.5 text-brand-text-muted">{m.email}</span>
                              </td>
                              <td className="py-2.5 pr-3 tabular-nums">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-brand-well">
                                    <div
                                      className="h-full rounded-full bg-brand-gold"
                                      style={{ width: `${m.percent}%` }}
                                    />
                                  </div>
                                  <span>
                                    {m.percent}% <span className="text-brand-text-muted">({m.lessonsDone}/{m.lessonsTotal})</span>
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 tabular-nums">
                                {m.quizzesPassed}/{m.modulesTotal}
                              </td>
                              <td className="py-2.5 pr-3 tabular-nums">
                                {(() => {
                                  const letter = gradeLetter(m.avgScore, m.grade);
                                  if (m.avgScore === null || !letter) return <span className="text-brand-text-muted">—</span>;
                                  return (
                                    <span className="inline-flex items-center gap-1.5">
                                      <span className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${gradeBadgeClass(letter)}`}>
                                        {letter}
                                      </span>
                                      <span className="font-medium text-brand-text">{m.avgScore}%</span>
                                    </span>
                                  );
                                })()}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-2.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {m.status !== 'completed' && (
                                    <button
                                      type="button"
                                      disabled={sendingNudge}
                                      onClick={() => void sendCohortNudge(c, m)}
                                      className="rounded-md border border-brand-border px-2 py-0.5 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-gold hover:text-brand-text"
                                      title={`Send reminder to ${m.name}`}
                                    >
                                      Nudge
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveMember(c, m)}
                                    className="rounded-md border border-brand-border px-2 py-0.5 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-bad hover:text-brand-bad"
                                    title={`Remove ${m.name} from ${c.name}`}
                                  >
                                    Remove
                                  </button>
                                </div>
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

      {/* Admin Answer Key / Cheat Sheet Modal */}
      {cheatSheetModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setCheatSheetModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <span className="inline-flex rounded-full bg-brand-good/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-good">
                  Admin Cheat Sheet / Answer Key
                </span>
                <h3 className="mt-1 text-base font-semibold text-brand-text">{cheatSheetModal.cohortName}</h3>
                <p className="text-xs text-brand-text-muted">{cheatSheetModal.planTitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadCheatSheet(
                      cheatSheetModal.cohortName,
                      cheatSheetModal.planTitle,
                      cheatSheetModal.modules.flatMap(m => m.questions),
                    )
                  }
                  className="btn-primary px-3 py-1.5 text-xs"
                >
                  ⬇ Download
                </button>
                <button
                  type="button"
                  onClick={() => setCheatSheetModal(null)}
                  className="btn-quiet px-2.5 py-1.5 text-xs"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {cheatSheetModal.modules.map((mod, mi) => {
                const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
                return (
                  <div key={mi} className="space-y-2.5">
                    {cheatSheetModal.modules.length > 1 && (
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-text-muted">
                        {mod.moduleTitle}
                      </h4>
                    )}
                    <ol className="space-y-2.5">
                      {mod.questions.map((q, qi) => (
                        <li key={qi} className="rounded-xl border border-brand-border bg-brand-well/40 p-3.5">
                          <p className="font-semibold text-brand-text">
                            {qi + 1}. {q.question}
                          </p>
                          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                            {q.options.map((opt, oi) => {
                              const right = oi === q.correctOptionIndex;
                              return (
                                <li
                                  key={oi}
                                  className={`rounded-md px-2.5 py-1.5 ${
                                    right
                                      ? 'border border-brand-good/40 bg-brand-good/15 font-semibold text-brand-good'
                                      : 'text-brand-text-muted'
                                  }`}
                                >
                                  <span className="mr-1 font-bold">{letters[oi]}.</span>
                                  {opt}
                                  {right && ' ✓'}
                                </li>
                              );
                            })}
                          </ul>
                          {q.explanation && (
                            <p className="mt-2 text-[11px] leading-relaxed text-brand-text-muted">
                              <strong className="text-brand-text">Explanation:</strong> {q.explanation}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
