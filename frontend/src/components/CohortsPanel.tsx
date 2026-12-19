import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { useNavigate } from 'react-router-dom';
import { AppUser, LearningPlan } from '../types';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { notify } from './Toast';
import { paths } from '../lib/paths';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/src/components/ui/table';
import { Progress } from '@/src/components/ui/progress';
import { DatePicker } from './DatePicker';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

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
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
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
  const [scormPkgs, setScormPkgs] = useState<db.ScormPackageSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [planId, setPlanId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // AI Quiz Cohort + Admin Cheat Sheet state (strictly grounded on installed courses)
  const [showHelp, setShowHelp] = useState(false);
  const [showQuizForm, setShowQuizForm] = useState(false);
  const [qzPlanId, setQzPlanId] = useState('');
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
      const [list, pkgs] = await Promise.all([db.getCohorts(), db.getScormPackages().catch(() => [])]);
      setCohorts(list);
      setScormPkgs(pkgs);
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
      const isScorm = planId.startsWith('scorm:');
      await db.createCohort({
        name: name.trim(),
        ...(isScorm ? { scormPackageId: planId.slice(6) } : { planId }),
        dueAt,
        memberIds: selectedIds,
      });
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

  const handleGenerateAiQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qzPlanId) {
      notify('Select an installed course to generate a quiz from.');
      return;
    }
    setQzGenerating(true);
    try {
      const res = await db.generateCohortQuiz({
        planId: qzPlanId,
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
      setQzPlanId('');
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
            <Tooltip><TooltipTrigger asChild><Button variant="outline" className="text-xs"
              type="button"
              onClick={() => setShowHelp(true)}
             
            >
              ? How it works
            </Button></TooltipTrigger><TooltipContent>Step-by-step guide for creating courses, cohorts, and AI quizzes</TooltipContent></Tooltip>
            <Tooltip><TooltipTrigger asChild><Button variant="outline" className="text-xs"
              type="button"
              onClick={() => navigate('/start')}
             
            >
              + Create course
            </Button></TooltipTrigger><TooltipContent>Create a new course using the full builder (PDF/file upload, topic & AI lessons)</TooltipContent></Tooltip>
            <Button variant="outline" className={showQuizForm ? 'text-xs' : 'border-brand-gold/50 text-xs text-brand-gold-text'}
              type="button"
              onClick={() => { setShowQuizForm(s => !s); setShowForm(false); }}
            >
              {showQuizForm ? 'Cancel' : '✨ AI Quiz Cohort'}
            </Button>
            <Button className="text-xs"
              type="button"
              onClick={() => { setShowForm(s => !s); setShowQuizForm(false); }}
            >
              {showForm ? 'Cancel' : '+ New cohort'}
            </Button>
          </div>
        </div>

        {/* AI Quiz Generator + Admin Cheat Sheet + Send to Cohort */}
        {showQuizForm && (
          <div className="mb-5 space-y-4 rounded-xl border border-brand-gold/45 bg-brand-well/60 p-4">
            <div>
              <h4 className="text-sm font-semibold text-brand-text">✨ Generate AI Quiz, Admin Cheat Sheet &amp; Send to Cohort</h4>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                Choose an installed course/lesson below and pick how many questions you want. The AI builds the quiz strictly from that course&apos;s lessons, creates your Admin Cheat Sheet / Answer Key, and lets you send it to learners to track grades.
              </p>
            </div>

            <form onSubmit={handleGenerateAiQuiz} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-brand-text-muted">Installed course / lesson</label>
                  <Dropdown
                    value={qzPlanId}
                    onChange={e => setQzPlanId(e.target.value)}
                    className="field"
                    required
                  >
                    <option value="">Select an installed course…</option>
                    {plans.map(p => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </Dropdown>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand-text-muted">Number of questions (3–25)</label>
                  <div className="flex items-center gap-1.5">
                    <Input className="w-20"
                      type="number"
                      min={3}
                      max={25}
                      value={qzCount}
                      onChange={e => setQzCount(Math.min(25, Math.max(3, Number(e.target.value) || 5)))}
                    />
                    <ToggleGroup type="single" value={String(qzCount)} variant="chip" size="auto" className="flex gap-1">
                      {[5, 10, 15].map(n => (
                        <ToggleGroupItem value={String(n)}
                          key={n}
                         
                          onClick={() => setQzCount(n)}
                         
                          className="rounded-md px-2 py-1 text-[11px] font-semibold"
                        >
                          {n}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-brand-text-muted">Difficulty</label>
                  <Dropdown
                    value={qzDifficulty}
                    onChange={e => setQzDifficulty(e.target.value as 'beginner' | 'intermediate' | 'advanced')}
                    className="field"
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </Dropdown>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Focus areas / extra instructions (optional)</label>
                <Input
                  type="text"
                  value={qzNotes}
                  onChange={e => setQzNotes(e.target.value)}
                  placeholder="e.g. Focus on real-world scenarios, chapter 3 concepts, or common mistakes"
                />
              </div>

              <div className="flex justify-end">
                <Button className="text-xs" type="submit" disabled={qzGenerating}>
                  {qzGenerating ? <span className="shimmer">Generating quiz & cheat sheet…</span> : qzGenerated ? 'Regenerate quiz' : '✨ Generate Quiz & Cheat Sheet'}
                </Button>
              </div>
            </form>

            {qzGenerated && (
              <div className="space-y-4 border-t border-brand-border pt-4">
                {/* Admin Cheat Sheet Preview */}
                <div className="sheen rounded-xl border border-brand-good/35 bg-brand-surface p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Badge variant="secondary" className="bg-brand-good/15 px-2.5 text-[10px] font-bold uppercase tracking-wider text-brand-good">
                        Admin Cheat Sheet / Answer Key
                      </Badge>
                      <h5 className="mt-1 text-sm font-semibold text-brand-text">{qzGenerated.title}</h5>
                      <p className="text-xs text-brand-text-muted">{qzGenerated.summary}</p>
                    </div>
                    <Button variant="outline" className="px-3 py-1.5 text-xs"
                      type="button"
                      onClick={() => downloadCheatSheet(qzGenerated.title, qzGenerated.summary, qzGenerated.questions)}
                    >
                      ⬇ Download Cheat Sheet
                    </Button>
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
                <div className="sheen space-y-3 rounded-xl border border-brand-border bg-brand-surface p-4">
                  <p className="text-xs font-semibold text-brand-text">Send this quiz out to a cohort</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-brand-text-muted">Cohort name</label>
                      <Input
                        type="text"
                        value={qzCohortName}
                        onChange={e => setQzCohortName(e.target.value)}
                        placeholder="e.g. Week 2 Quiz — Readers Club"
                      />
                    </div>
                    <div>
                      <span id="qz-due-label" className="mb-1 block text-xs font-medium text-brand-text-muted">Due date (optional)</span>
                      <DatePicker value={qzDueDate} onChange={setQzDueDate} aria-labelledby="qz-due-label" placeholder="No due date" />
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
                          <Toggle key={u.id} variant="chip" size="auto" pressed={checked} onPressedChange={() =>
                                setQzSelectedIds(prev => (prev.includes(u.id) ? prev.filter(x => x !== u.id) : [...prev, u.id]))} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs">
                            <span>{u.name}</span>
                          </Toggle>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button className="text-xs"
                      type="button"
                      disabled={qzSending}
                      onClick={() => void handleSendQuizCohort()}
                    >
                      {qzSending ? 'Sending quiz…' : 'Send Quiz to Cohort'}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {showForm && (
          <form onSubmit={handleCreate} className="mb-5 space-y-3 rounded-xl border border-brand-border bg-brand-well/60 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Cohort name</label>
                <Input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Q1 Security Onboarding"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-brand-text-muted">Assigned course or SCORM package</label>
                <Dropdown value={planId} onChange={e => setPlanId(e.target.value)} className="field" required>
                  <option value="">Select a course or SCORM package…</option>
                  {scormPkgs.length > 0 && (
                    <optgroup label="SCORM 1.2 / 2004 Packages">
                      {scormPkgs.map(pkg => (
                        <option key={pkg.id} value={`scorm:${pkg.id}`}>
                          [SCORM {pkg.version}] {pkg.title}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Installed Courses">
                    {plans.map(p => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </optgroup>
                </Dropdown>
              </div>
              <div>
                <span id="cohort-due-label" className="mb-1 block text-xs font-medium text-brand-text-muted">Due date (optional)</span>
                <DatePicker value={dueDate} onChange={setDueDate} aria-labelledby="cohort-due-label" placeholder="No due date" />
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
                    <Toggle key={u.id} variant="chip" size="auto" pressed={checked} onPressedChange={() => toggleMember(u.id)} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs">
                      <span>{u.name}</span>
                    </Toggle>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button className="text-xs" type="submit" disabled={creating}>
                {creating ? <span className="shimmer">Creating…</span> : 'Create cohort'}
              </Button>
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
                <div key={c.id} className="sheen overflow-hidden rounded-xl border border-brand-border bg-brand-surface shadow-sm">
                  {/* Cohort Header */}
                  <div className="border-b border-brand-border/70 bg-brand-well/40 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-semibold text-brand-text">{c.name}</h4>
                          {c.kind === 'scorm' && (
                            <Badge variant="secondary" className="bg-brand-gold/15 text-[10px] font-bold uppercase tracking-wider text-brand-gold-text">
                              SCORM
                            </Badge>
                          )}
                          {c.dueAt ? (
                            <Badge variant="outline"
                              className={`text-[11px] font-semibold ${ isPastDue && completedCount < c.members.length ? 'bg-brand-bad/15 text-brand-bad' : 'border border-brand-border bg-brand-surface text-brand-text-muted' }`}
                            >
                              Due {new Date(c.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                              {daysLeft !== null && !isPastDue && ` · ${daysLeft <= 0 ? 'today' : `${daysLeft}d left`}`}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="px-2.5 text-[11px] text-brand-text-muted">
                              Self-paced
                            </Badge>
                          )}
                          {overdueCount > 0 && (
                            <Badge variant="destructive" className="text-[11px] font-semibold">
                              {overdueCount} overdue
                            </Badge>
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
                        <Tooltip><TooltipTrigger asChild><Button className="px-2.5 py-1.5 text-xs"
                          type="button"
                          disabled={startingMeetId === c.id}
                          onClick={() => void startCohortLiveMeet(c)}
                         
                        >
                          {startingMeetId === c.id ? 'Starting…' : '📹 Live Meet'}
                        </Button></TooltipTrigger><TooltipContent>Start a private Live Meet with everyone in this cohort</TooltipContent></Tooltip>
                        <Tooltip><TooltipTrigger asChild><Button variant="outline" className={`px-2.5 py-1.5 text-xs ${nudgingId === c.id ? '!border-brand-gold text-brand-gold-text' : ''}`}
                          type="button"
                          onClick={() => openNudge(c)}
                         
                        >
                          🔔 Nudge
                        </Button></TooltipTrigger><TooltipContent>Send a reminder or announcement to cohort learners</TooltipContent></Tooltip>
                        <Button variant="outline" className={`px-2.5 py-1.5 text-xs ${addingId === c.id ? '!border-brand-gold text-brand-gold-text' : ''}`}
                          type="button"
                          onClick={() => openAddMembers(c)}
                        >
                          + Add learners
                        </Button>
                        <Button variant="outline" className={`px-2.5 py-1.5 text-xs ${editingId === c.id ? '!border-brand-gold text-brand-gold-text' : ''}`}
                          type="button"
                          onClick={() => openEdit(c)}
                        >
                          Edit
                        </Button>
                        {c.kind !== 'scorm' && (
                          <Tooltip><TooltipTrigger asChild><Button variant="outline" className="px-2.5 py-1.5 text-xs"
                            type="button"
                            disabled={loadingCheatId === c.id}
                            onClick={() => void openCheatSheet(c)}
                           
                          >
                            {loadingCheatId === c.id ? 'Loading…' : '📋 Cheat sheet'}
                          </Button></TooltipTrigger><TooltipContent>View or download the Admin Answer Key / Cheat Sheet</TooltipContent></Tooltip>
                        )}
                        <Button variant="outline" className="px-2.5 py-1.5 text-xs" type="button" onClick={() => exportCsv(c)}>
                          CSV
                        </Button>
                        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-brand-bad"
                          type="button"
                          onClick={() => handleDelete(c)}
                          aria-label={`Delete cohort ${c.name}`}
                        >
                          <TrashIcon className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Visual Cohort Progress Bar */}
                    <div className="mt-3 flex items-center gap-3">
                      <Progress value={avgPct} className="h-2 flex-1" />
                      <span className="text-[11px] font-semibold tabular-nums text-brand-text-muted">{avgPct}%</span>
                    </div>
                  </div>

                  {/* Inline Drawer: Edit Name & Due Date */}
                  {editingId === c.id && (
                    <div className="flex flex-wrap items-end gap-3 border-b border-brand-border bg-brand-well/60 px-4 py-3 text-xs">
                      <label className="min-w-[200px] flex-1 space-y-1">
                        <span className="font-medium text-brand-text-muted">Cohort name</span>
                        <Input className="h-8 w-full"
                          type="text"
                          value={editName}
                          onChange={e => setEditName(e.target.value)}
                        />
                      </label>
                      <div className="space-y-1">
                        <span id="edit-due-label" className="block font-medium text-brand-text-muted">Due date</span>
                        <DatePicker small value={editDueDate} onChange={setEditDueDate} aria-labelledby="edit-due-label" placeholder="No due date" />
                      </div>
                      <div className="flex items-center gap-1.5">
                        {editDueDate && (
                          <Button variant="outline" className="px-2.5 py-1.5 text-xs" type="button" onClick={() => setEditDueDate('')}>
                            Clear date
                          </Button>
                        )}
                        <Button variant="outline" className="px-2.5 py-1.5 text-xs" type="button" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                        <Button className="px-3 py-1.5 text-xs"
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void saveEdit(c)}
                        >
                          {savingEdit ? 'Saving…' : 'Save'}
                        </Button>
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
                                <Toggle key={u.id} variant="chip" size="auto" pressed={checked} onPressedChange={() =>
                                      setAddIds(prev => (prev.includes(u.id) ? prev.filter(x => x !== u.id) : [...prev, u.id]))} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs">
                                  <span>{u.name}</span>
                                </Toggle>
                              );
                            })}
                          </div>
                          <div className="flex justify-end gap-2">
                            <Button className="px-3.5 py-1.5 text-xs"
                              type="button"
                              disabled={savingAdd || addIds.length === 0}
                              onClick={() => void saveAddMembers(c)}
                            >
                              {savingAdd ? 'Adding…' : `Add ${addIds.length} selected`}
                            </Button>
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
                        <Input className="h-8 min-w-[240px] flex-1"
                          type="text"
                          value={nudgeText}
                          onChange={e => setNudgeText(e.target.value)}
                          placeholder="Leave blank for default deadline reminder, or type a custom note…"
                        />
                        <Button className="px-3.5 py-1.5 text-xs"
                          type="button"
                          disabled={sendingNudge}
                          onClick={() => void sendCohortNudge(c)}
                        >
                          {sendingNudge ? 'Sending…' : 'Send reminder'}
                        </Button>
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
                          <Toggle variant="chip" pressed={active} size="auto"
                           
                            key={key}
                           
                            onClick={() => setStatusFilter(prev => ({ ...prev, [c.id]: key }))}
                            className="rounded-full px-2.5 py-0.5 font-medium bg-brand-well text-brand-text-muted hover:text-brand-text"
                          >
                            {key === 'all' ? 'All' : STATUS_BADGE[key].label} ({count})
                          </Toggle>
                        );
                      })}
                    </div>
                  )}

                  {/* Learner Roster Table */}
                  <div className="overflow-x-auto px-4 py-2">
                    <Table className="text-xs">
                      <TableHeader className="text-brand-text-muted">
                        <TableRow>
                          <TableHead>Learner</TableHead>
                          <TableHead>Progress</TableHead>
                          <TableHead>Quizzes</TableHead>
                          <TableHead>Grade</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {shownMembers.map(m => {
                          const badge = STATUS_BADGE[m.status];
                          return (
                            <TableRow key={m.userId} className="last:border-0">
                              <TableCell>
                                <span className="font-medium text-brand-text">{m.name}</span>
                                <span className="ml-1.5 text-brand-text-muted">{m.email}</span>
                              </TableCell>
                              <TableCell className="tabular-nums">
                                <div className="flex items-center gap-2">
                                  <Progress value={m.percent} className="h-1.5 w-16" />
                                  <span>
                                    {m.percent}% <span className="text-brand-text-muted">({m.lessonsDone}/{m.lessonsTotal})</span>
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="tabular-nums">
                                {m.quizzesPassed}/{m.modulesTotal}
                              </TableCell>
                              <TableCell className="tabular-nums">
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
                              </TableCell>
                              <TableCell>
                                <Badge variant="secondary" className={`text-[11px] font-medium ${badge.cls}`}>
                                  {badge.label}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {m.status !== 'completed' && (
                                    <Tooltip><TooltipTrigger asChild><button
                                      type="button"
                                      disabled={sendingNudge}
                                      onClick={() => void sendCohortNudge(c, m)}
                                      className="rounded-md border border-brand-border px-2 py-0.5 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-gold hover:text-brand-text"
                                     
                                    >
                                      Nudge
                                    </button></TooltipTrigger><TooltipContent>{`Send reminder to ${m.name}`}</TooltipContent></Tooltip>
                                  )}
                                  <Tooltip><TooltipTrigger asChild><button
                                    type="button"
                                    onClick={() => void handleRemoveMember(c, m)}
                                    className="rounded-md border border-brand-border px-2 py-0.5 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-bad hover:text-brand-bad"
                                   
                                  >
                                    Remove
                                  </button></TooltipTrigger><TooltipContent>{`Remove ${m.name} from ${c.name}`}</TooltipContent></Tooltip>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {/* Cohorts & AI Quiz Step-by-Step Help Modal */}
      {showHelp && (
        <Modal label="Admin guide" onClose={() => setShowHelp(false)} className="flex max-h-[88vh] max-w-lg flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <Badge variant="secondary" className="bg-brand-gold/15 px-2.5 text-[10px] font-bold uppercase tracking-wider text-brand-gold-text">
                  Admin Guide
                </Badge>
                <h3 className="mt-1 text-base font-semibold text-brand-text">How Cohorts &amp; AI Quizzes Work</h3>
              </div>
              <Button variant="outline" className="px-2.5 py-1 text-xs"
                type="button"
                onClick={() => setShowHelp(false)}
              >
                ✕
              </Button>
            </div>

            <ol className="space-y-4 overflow-y-auto p-5 text-xs leading-relaxed text-brand-text-muted">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-gold text-[11px] font-bold text-brand-ink">1</span>
                <div>
                  <p className="font-semibold text-brand-text">Create or upload a course first</p>
                  <p className="mt-0.5">
                    Click <strong className="text-brand-text">+ Create course</strong> to open the full course builder where you can upload a PDF/document, choose preferences, and generate structured modules and lessons.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-gold text-[11px] font-bold text-brand-ink">2</span>
                <div>
                  <p className="font-semibold text-brand-text">Assign the course as a Cohort</p>
                  <p className="mt-0.5">
                    Click <strong className="text-brand-text">+ New cohort</strong>, pick any installed course from the dropdown, set an optional due date, and select your learners. The course appears for them immediately with the Cohort badge and due date: AI courses on their Dashboard, SCORM ones under SCORM Courses.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-gold text-[11px] font-bold text-brand-ink">3</span>
                <div>
                  <p className="font-semibold text-brand-text">Generate an AI Quiz &amp; Admin Cheat Sheet</p>
                  <p className="mt-0.5">
                    Click <strong className="text-brand-text">✨ AI Quiz Cohort</strong>, select an installed course from the dropdown, choose the number of questions (3–25) and difficulty, and generate. You get an instant <strong className="text-brand-text">Admin Cheat Sheet / Answer Key</strong> (downloadable anytime) before sending the quiz out to learners.
                  </p>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-brand-gold text-[11px] font-bold text-brand-ink">4</span>
                <div>
                  <p className="font-semibold text-brand-text">Track grades, nudge learners &amp; run Live Meets</p>
                  <p className="mt-0.5">
                    Watch completion %, letter grades (<strong className="text-brand-text">A–F</strong>), and quiz status update live. Use <strong className="text-brand-text">📋 Cheat sheet</strong> to reopen the answer key, <strong className="text-brand-text">🔔 Nudge</strong> to send reminders, <strong className="text-brand-text">📹 Live Meet</strong> to launch a private cohort session, or <strong className="text-brand-text">CSV</strong> to export grades.
                  </p>
                </div>
              </li>
            </ol>

            <div className="flex items-center justify-end gap-2 border-t border-brand-border bg-brand-well/40 px-5 py-3">
              <Button variant="outline" className="px-3 py-1.5 text-xs"
                type="button"
                onClick={() => { setShowHelp(false); navigate('/start'); }}
              >
                + Create course now
              </Button>
              <Button className="px-4 py-1.5 text-xs"
                type="button"
                onClick={() => setShowHelp(false)}
              >
                Got it
              </Button>
            </div>
          </Modal>
      )}

      {/* Admin Answer Key / Cheat Sheet Modal */}
      {cheatSheetModal && (
        <Modal label="Admin cheat sheet" onClose={() => setCheatSheetModal(null)} className="flex max-h-[88vh] max-w-2xl flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-brand-border px-5 py-4">
              <div>
                <Badge variant="secondary" className="bg-brand-good/15 px-2.5 text-[10px] font-bold uppercase tracking-wider text-brand-good">
                  Admin Cheat Sheet / Answer Key
                </Badge>
                <h3 className="mt-1 text-base font-semibold text-brand-text">{cheatSheetModal.cohortName}</h3>
                <p className="text-xs text-brand-text-muted">{cheatSheetModal.planTitle}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button className="px-3 py-1.5 text-xs"
                  type="button"
                  onClick={() =>
                    downloadCheatSheet(
                      cheatSheetModal.cohortName,
                      cheatSheetModal.planTitle,
                      cheatSheetModal.modules.flatMap(m => m.questions),
                    )
                  }
                >
                  ⬇ Download
                </Button>
                <Button variant="outline" className="px-2.5 py-1.5 text-xs"
                  type="button"
                  onClick={() => setCheatSheetModal(null)}
                >
                  ✕
                </Button>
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
          </Modal>
      )}
    </div>
  );
};
