import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { LearningPlan } from '../types';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { ScormPlayerModal } from './ScormPlayerModal';
import { notify } from './Toast';
import * as db from '../services/db';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Textarea } from '@/src/components/ui/textarea';
import { Checkbox } from '@/src/components/ui/checkbox';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/src/components/ui/table';
import { Progress } from '@/src/components/ui/progress';
import { Slider } from '@/src/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/src/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/src/components/ui/input-group';
import { Search } from 'lucide-react';

interface GradebookPanelProps {
  plans: LearningPlan[];
}

type SubTab = 'gradebook' | 'scorm' | 'xapi';

const STATUS_META: Record<db.GradebookEntry['status'], { label: string; cls: string }> = {
  passed: { label: 'Passed', cls: 'bg-brand-good/15 text-brand-good' },
  in_progress: { label: 'In progress', cls: 'bg-brand-gold/15 text-brand-gold-text' },
  failing: { label: 'Below pass', cls: 'bg-brand-bad/15 text-brand-bad' },
  not_started: { label: 'Not started', cls: 'bg-brand-surface-light text-brand-text-muted' },
};

const gradeCls = (letter: string) => {
  if (letter === 'A' || letter === 'B') return 'bg-brand-good/15 text-brand-good';
  if (letter === 'C') return 'bg-brand-gold/20 text-brand-gold-text';
  if (letter === 'D' || letter === 'F') return 'bg-brand-bad/15 text-brand-bad';
  return 'bg-brand-well text-brand-text-muted';
};

const csvEscape = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const GradebookPanel: React.FC<GradebookPanelProps> = ({ plans }) => {
  const confirm = useConfirm();
  const [subTab, setSubTab] = useState<SubTab>('gradebook');

  // SCORM 1.2 / 2004 Player packages & results state
  const [scormPkgs, setScormPkgs] = useState<db.ScormPackageSummary[]>([]);
  const [loadingScorm, setLoadingScorm] = useState(false);
  const [uploadingScorm, setUploadingScorm] = useState(false);
  const [activeScorm, setActiveScorm] = useState<db.ScormPackageSummary | null>(null);
  const scormInputRef = useRef<HTMLInputElement>(null);
  const [selectedResultsPkgId, setSelectedResultsPkgId] = useState<string | null>(null);
  const [scormResults, setScormResults] = useState<db.ScormPackageResults | null>(null);
  const [loadingResults, setLoadingResults] = useState(false);
  const [scormStatusFilter, setScormStatusFilter] = useState<'all' | 'done' | 'failed' | 'in_progress' | 'not_started'>('all');
  const [scormQuery, setScormQuery] = useState('');
  const [expandedCmiUserId, setExpandedCmiUserId] = useState<string | null>(null);
  const [nudgingScorm, setNudgingScorm] = useState(false);

  // Gradebook state
  const [gb, setGb] = useState<db.GradebookSummary | null>(null);
  const [loadingGb, setLoadingGb] = useState(true);
  const [planFilter, setPlanFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [quizWeight, setQuizWeight] = useState(60);
  const [passThreshold, setPassThreshold] = useState(70);
  const [savingWeights, setSavingWeights] = useState(false);

  // Override editor
  const [overrideTarget, setOverrideTarget] = useState<db.GradebookEntry | null>(null);
  const [ovScore, setOvScore] = useState('');
  const [ovFeedback, setOvFeedback] = useState('');
  const [savingOv, setSavingOv] = useState(false);

  // xAPI state
  const [xapiCfg, setXapiCfg] = useState<db.XapiConfig>({ enabled: false, endpoint: '', key: '', hasSecret: false });
  const [xapiSecret, setXapiSecret] = useState('');
  const [savingXapi, setSavingXapi] = useState(false);
  const [testingXapi, setTestingXapi] = useState(false);
  const [statements, setStatements] = useState<db.XapiStatementRow[]>([]);
  const [loadingXapi, setLoadingXapi] = useState(false);

  const loadGradebook = useCallback(async () => {
    setLoadingGb(true);
    try {
      const res = await db.getGradebook(planFilter || undefined);
      setGb(res);
      setQuizWeight(res.weights.quizWeight);
      setPassThreshold(res.weights.passThreshold);
    } catch {
      /* ignore */
    } finally {
      setLoadingGb(false);
    }
  }, [planFilter]);

  const loadXapi = useCallback(async () => {
    setLoadingXapi(true);
    try {
      const [cfg, list] = await Promise.all([db.getXapiConfig(), db.getXapiStatements(150)]);
      setXapiCfg(cfg);
      setStatements(list);
    } catch {
      /* ignore */
    } finally {
      setLoadingXapi(false);
    }
  }, []);

  const loadScorm = useCallback(async () => {
    setLoadingScorm(true);
    try {
      setScormPkgs(await db.getScormPackages());
    } catch {
      /* ignore */
    } finally {
      setLoadingScorm(false);
    }
  }, []);

  const loadScormResults = useCallback(async (pkgId: string) => {
    setSelectedResultsPkgId(pkgId);
    setLoadingResults(true);
    setExpandedCmiUserId(null);
    try {
      setScormResults(await db.getScormResults(pkgId));
    } catch (err: any) {
      notify(err?.message || 'Could not load SCORM results.', 'error');
    } finally {
      setLoadingResults(false);
    }
  }, []);

  const handleResetScormLearner = async (pkgId: string, learner: db.ScormLearnerResult) => {
    if (
      await confirm({
        title: `Reset SCORM attempt for ${learner.userName}?`,
        body: 'Clears their saved score, bookmark, and completion status so they can retake the course from the beginning.',
        action: 'Reset attempt',
        danger: true,
      })
    ) {
      try {
        await db.resetScormProgress(pkgId, learner.userId);
        notify(`Reset progress for ${learner.userName}.`);
        await Promise.all([loadScormResults(pkgId), loadScorm()]);
      } catch (err: any) {
        notify(err?.message || 'Could not reset progress.', 'error');
      }
    }
  };

  const handleNudgeScorm = async (pkgId: string, userId?: string, learnerName?: string) => {
    setNudgingScorm(true);
    try {
      const res = await db.nudgeScormLearners(pkgId, userId);
      if (res.sent === 0) {
        notify(learnerName ? `${learnerName} could not be nudged.` : 'No incomplete learners to remind.');
      } else {
        notify(
          learnerName
            ? `Sent SCORM reminder to ${learnerName}.`
            : `Sent SCORM reminder to ${res.sent} incomplete learner${res.sent === 1 ? '' : 's'}.`,
        );
      }
    } catch (err: any) {
      notify(err?.message || 'Could not send reminder.', 'error');
    } finally {
      setNudgingScorm(false);
    }
  };

  const filteredScormLearners = useMemo(() => {
    if (!scormResults) return [];
    const q = scormQuery.trim().toLowerCase();
    return scormResults.learners.filter(l => {
      const isDone = l.status === 'passed' || l.status === 'completed';
      const isFail = l.status === 'failed';
      const isNotStarted = l.status === 'not attempted';
      if (scormStatusFilter === 'done' && !isDone) return false;
      if (scormStatusFilter === 'failed' && !isFail) return false;
      if (scormStatusFilter === 'not_started' && !isNotStarted) return false;
      if (scormStatusFilter === 'in_progress' && (isDone || isFail || isNotStarted)) return false;
      if (q && !`${l.userName} ${l.userEmail} ${l.status} ${l.bookmark}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scormResults, scormStatusFilter, scormQuery]);

  useEffect(() => {
    void loadGradebook();
  }, [loadGradebook]);

  useEffect(() => {
    if (subTab === 'xapi') void loadXapi();
    if (subTab === 'scorm') void loadScorm();
  }, [subTab, loadXapi, loadScorm]);

  const handleUploadScorm = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      notify('Please select a SCORM .zip package.', 'error');
      return;
    }
    setUploadingScorm(true);
    try {
      const created = await db.uploadScormPackage(file);
      notify(`Uploaded SCORM ${created.version} package "${created.title}" (${created.fileCount} files).`);
      await loadScorm();
    } catch (err: any) {
      notify(err?.message || 'Could not upload SCORM package.', 'error');
    } finally {
      setUploadingScorm(false);
      if (scormInputRef.current) scormInputRef.current.value = '';
    }
  };

  const handleDeleteScorm = async (pkg: db.ScormPackageSummary) => {
    if (
      await confirm({
        title: `Delete SCORM package “${pkg.title}”?`,
        body: 'Removes this uploaded SCORM package and its saved learner progress.',
        action: 'Delete package',
        danger: true,
      })
    ) {
      try {
        await db.deleteScormPackage(pkg.id);
        notify('SCORM package deleted.');
        await loadScorm();
      } catch (err: any) {
        notify(err?.message || 'Could not delete SCORM package.', 'error');
      }
    }
  };

  const filteredEntries = useMemo(() => {
    if (!gb) return [];
    const q = query.trim().toLowerCase();
    return gb.entries.filter(e => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (q && !`${e.userName} ${e.userEmail} ${e.planTitle} ${e.cohortName || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [gb, statusFilter, query]);

  const handleSaveWeights = async () => {
    setSavingWeights(true);
    try {
      await db.saveGradebookWeights({ quizWeight, passThreshold });
      notify('Grading weights saved.');
      await loadGradebook();
    } catch (e: any) {
      notify(e?.message || 'Could not save weights.', 'error');
    } finally {
      setSavingWeights(false);
    }
  };

  const openOverride = (e: db.GradebookEntry) => {
    setOverrideTarget(e);
    setOvScore(e.overrideScore !== null ? String(e.overrideScore) : '');
    setOvFeedback(e.feedback || '');
  };

  const saveOverride = async (reset = false) => {
    if (!overrideTarget) return;
    setSavingOv(true);
    try {
      await db.setGradeOverride({
        planId: overrideTarget.planId,
        userId: overrideTarget.userId,
        overrideScore: reset || ovScore.trim() === '' ? null : Number(ovScore),
        feedback: reset ? '' : ovFeedback.trim(),
      });
      setOverrideTarget(null);
      notify(reset ? 'Cleared grade override.' : 'Grade override saved.');
      await loadGradebook();
    } catch (e: any) {
      notify(e?.message || 'Could not save override.', 'error');
    } finally {
      setSavingOv(false);
    }
  };

  const exportGradebookCsv = () => {
    const header = [
      'Learner', 'Email', 'Course', 'Cohort', 'Lessons Done', 'Lessons Total',
      'Quizzes Passed', 'Modules Total', 'Avg Quiz %', 'Auto Weighted %',
      'Override %', 'Final %', 'Letter Grade', 'Status', 'Instructor Feedback',
    ];
    const rows = filteredEntries.map(e => [
      e.userName, e.userEmail, e.planTitle, e.cohortName || '', e.lessonsDone, e.lessonsTotal,
      e.quizzesPassed, e.modulesTotal, e.avgQuizScore ?? '', e.autoScore,
      e.overrideScore ?? '', e.finalScore, e.letterGrade, STATUS_META[e.status].label, e.feedback,
    ]);
    const csv = [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `enterprise-gradebook-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveXapi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingXapi(true);
    try {
      const saved = await db.saveXapiConfig({
        enabled: xapiCfg.enabled,
        endpoint: xapiCfg.endpoint,
        key: xapiCfg.key,
        ...(xapiSecret.trim() ? { secret: xapiSecret.trim() } : {}),
      });
      setXapiCfg(saved);
      setXapiSecret('');
      notify('xAPI LRS settings saved.');
    } catch (err: any) {
      notify(err?.message || 'Could not save xAPI settings.', 'error');
    } finally {
      setSavingXapi(false);
    }
  };

  const handleTestXapi = async () => {
    setTestingXapi(true);
    try {
      const res = await db.testXapiConnection();
      notify(res.message, res.ok ? 'info' : 'error');
    } catch (err: any) {
      notify(err?.message || 'Connection test failed.', 'error');
    } finally {
      setTestingXapi(false);
    }
  };

  const exportXapiJson = () => {
    const payload = statements.map(s => s.statement);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xapi-statements-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation pills */}
      <ToggleGroup type="single" value={String(subTab)} variant="segmented" size="auto" className="inline-flex rounded-full bg-brand-text/[.06] p-0.5 text-xs gap-0">
        {(
          [
            ['gradebook', 'Enterprise Gradebook'],
            ['scorm', 'SCORM 1.2 / 2004'],
            ['xapi', 'xAPI (Tin Can) LRS'],
          ] as [SubTab, string][]
        ).map(([id, label]) => (
          <ToggleGroupItem value={String(id)}
           
            key={id}
           
            onClick={() => setSubTab(id)}
            className="rounded-full px-3.5 py-1.5 font-medium"
          >
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {/* ==================== TAB 1: ENTERPRISE GRADEBOOK ==================== */}
      {subTab === 'gradebook' && (
        <div className="space-y-4">
          {gb && (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="card p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Enrollments</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{gb.stats.totalRecords}</dd>
              </div>
              <div className="card p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Passed</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-brand-good">{gb.stats.passedCount}</dd>
              </div>
              <div className="card p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Avg weighted grade</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-brand-gold-text">{gb.stats.avgFinalScore}%</dd>
              </div>
              <div className="card p-4">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Manual overrides</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{gb.stats.overrideCount}</dd>
              </div>
            </dl>
          )}

          {/* Weighted Grading Configuration */}
          <Panel title="Grading policy & weights">
            <div className="flex flex-wrap items-end gap-4 text-xs">
              <div className="space-y-2">
                <span id="gradebook-quiz-weight" className="block font-medium text-brand-text-muted">Quizzes weight ({quizWeight}%)</span>
                <Slider min={0} max={100} step={5} value={[quizWeight]} onValueChange={([v]) => setQuizWeight(v)} aria-labelledby="gradebook-quiz-weight" className="block w-44" />
              </div>
              <div className="space-y-1">
                <span className="block font-medium text-brand-text-muted">Lessons weight</span>
                <span className="inline-block rounded-lg border border-brand-border bg-brand-well px-3 py-1.5 font-semibold tabular-nums">
                  {100 - quizWeight}%
                </span>
              </div>
              <label className="space-y-1">
                <span className="block font-medium text-brand-text-muted">Passing threshold (%)</span>
                <Input className="h-8 w-24"
                  type="number"
                  min={50}
                  max={100}
                  value={passThreshold}
                  onChange={e => setPassThreshold(Math.min(100, Math.max(50, Number(e.target.value) || 70)))}
                />
              </label>
              <Button className="px-4 py-1.5 text-xs" type="button" disabled={savingWeights} onClick={() => void handleSaveWeights()}>
                {savingWeights ? 'Saving…' : 'Save grading policy'}
              </Button>
            </div>
          </Panel>

          {/* Learner Grade Matrix */}
          <Panel title={`Learner gradebook (${filteredEntries.length})`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Dropdown value={planFilter} onChange={e => setPlanFilter(e.target.value)} className="field-sm text-xs">
                  <option value="">All courses</option>
                  {plans.map(p => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </Dropdown>
                <Dropdown value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="field-sm text-xs">
                  <option value="all">All statuses</option>
                  <option value="passed">Passed</option>
                  <option value="in_progress">In progress</option>
                  <option value="failing">Below pass</option>
                  <option value="not_started">Not started</option>
                </Dropdown>
                <InputGroup className="h-8 w-52"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search" className="text-xs"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search learner, cohort, course…"
                /></InputGroup>
              </div>
              <div className="flex items-center gap-2">
                {planFilter && (
                  <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><a href={db.adminScorm12Url(planFilter)} download>
                    📦 SCORM 1.2
                  </a></Button>
                )}
                <Button className="px-3 py-1.5 text-xs" type="button" onClick={exportGradebookCsv}>
                  Export Gradebook CSV
                </Button>
              </div>
            </div>

            {loadingGb ? (
              <p className="text-sm text-brand-text-muted">Loading gradebook…</p>
            ) : filteredEntries.length === 0 ? (
              <p className="text-sm text-brand-text-muted">No matching enrollment records.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="text-xs">
                  <TableHeader className="text-brand-text-muted">
                    <TableRow>
                      <TableHead>Learner</TableHead>
                      <TableHead>Course / Cohort</TableHead>
                      <TableHead>Lessons</TableHead>
                      <TableHead>Quizzes</TableHead>
                      <TableHead>Final Grade</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEntries.map(e => {
                      const meta = STATUS_META[e.status];
                      return (
                        <TableRow key={`${e.planId}:${e.userId}`} className="last:border-0">
                          <TableCell>
                            <div className="font-medium text-brand-text">{e.userName}</div>
                            <div className="text-[11px] text-brand-text-muted">{e.userEmail}</div>
                          </TableCell>
                          <TableCell>
                            <Tooltip><TooltipTrigger asChild><div className="max-w-[240px] truncate font-medium text-brand-text">{e.planTitle}</div></TooltipTrigger><TooltipContent>{e.planTitle}</TooltipContent></Tooltip>
                            {e.cohortName && (
                              <Badge variant="secondary" className="mt-0.5 border border-brand-gold/40 bg-brand-gold/10 text-[10px] font-semibold text-brand-gold-text">
                                {e.cohortName}
                              </Badge>
                            )}
                            {e.feedback && (
                              <Tooltip><TooltipTrigger asChild><div className="mt-0.5 max-w-[240px] truncate text-[11px] italic text-brand-text-muted">
                                Note: {e.feedback}
                              </div></TooltipTrigger><TooltipContent>{e.feedback}</TooltipContent></Tooltip>
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {e.lessonsDone}/{e.lessonsTotal}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {e.quizzesPassed}/{e.modulesTotal}
                            {e.avgQuizScore !== null && <span className="ml-1 text-brand-text-muted">({e.avgQuizScore}%)</span>}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <span className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${gradeCls(e.letterGrade)}`}>
                                {e.letterGrade}
                              </span>
                              <span className="font-semibold text-brand-text">{e.finalScore}%</span>
                              {e.overrideScore !== null && (
                                <Tooltip><TooltipTrigger asChild><span className="rounded bg-brand-well px-1.5 py-0.5 text-[10px] text-brand-text-muted">
                                  override
                                </span></TooltipTrigger><TooltipContent>{`Auto score: ${e.autoScore}%`}</TooltipContent></Tooltip>
                              )}
                            </span>
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className={`text-[11px] font-medium ${meta.cls}`}>
                              {meta.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <button
                              type="button"
                              onClick={() => openOverride(e)}
                              className="rounded-md border border-brand-border px-2.5 py-1 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-gold hover:text-brand-text"
                            >
                              Override
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* ==================== TAB 2: SCORM 1.2 / 2004 PLAYER & EXPORT ==================== */}
      {subTab === 'scorm' && (
        <div className="space-y-4">
          <Panel title={`Uploaded SCORM 1.2 / 2004 Courses (${scormPkgs.length})`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-sm text-brand-text-muted">
                Upload any external <strong>SCORM 1.2 or SCORM 2004 (.zip)</strong> package (up to 25 MB). Learners launch it from SCORM Courses in their sidebar, and scores/completion save automatically and emit xAPI statements.
              </p>
              <div>
                <input
                  ref={scormInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadScorm(f);
                  }}
                />
                <Button className="px-3.5 py-2 text-xs"
                  type="button"
                  disabled={uploadingScorm}
                  onClick={() => scormInputRef.current?.click()}
                >
                  {uploadingScorm ? 'Uploading & extracting…' : '+ Upload SCORM .zip'}
                </Button>
              </div>
            </div>

            {loadingScorm ? (
              <p className="text-sm text-brand-text-muted">Loading SCORM packages…</p>
            ) : scormPkgs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-brand-border bg-brand-well/40 px-6 py-8 text-center text-xs text-brand-text-muted">
                No external SCORM packages uploaded yet. Click <strong>+ Upload SCORM .zip</strong> above (or test by exporting one of your courses below and uploading it right back!).
              </div>
            ) : (
              <div className="sheen divide-y divide-brand-border rounded-xl border border-brand-border bg-brand-surface">
                {scormPkgs.map(pkg => (
                  <div key={pkg.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-brand-text">{pkg.title}</p>
                        <Badge variant="secondary" className="bg-brand-gold/15 text-[10px] font-bold text-brand-gold-text">
                          SCORM {pkg.version}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-brand-text-muted">
                        {pkg.fileCount} files · {(pkg.sizeBytes / 1024).toFixed(0)} KB · {pkg.completedLearners || 0}/{pkg.startedLearners || 0} completed
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant={selectedResultsPkgId === pkg.id ? 'default' : 'outline'} className="px-3 py-1.5 text-xs"
                        type="button"
                        onClick={() =>
                          selectedResultsPkgId === pkg.id
                            ? (setSelectedResultsPkgId(null), setScormResults(null))
                            : void loadScormResults(pkg.id)
                        }
                      >
                        📊 Results
                      </Button>
                      <Button className="px-3 py-1.5 text-xs"
                        type="button"
                        onClick={() => setActiveScorm(pkg)}
                      >
                        ▶ Launch Player
                      </Button>
                      <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-brand-bad"
                        type="button"
                        onClick={() => void handleDeleteScorm(pkg)}
                        aria-label={`Delete ${pkg.title}`}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Premium SCORM Results & Compliance Analytics Panel */}
          {selectedResultsPkgId && (
            <Panel
              title={
                scormResults
                  ? `SCORM Results — ${scormResults.package.title}`
                  : 'Loading SCORM results…'
              }
            >
              {loadingResults && !scormResults ? (
                <p className="text-sm text-brand-text-muted">Loading learner completion &amp; CMI records…</p>
              ) : scormResults ? (
                <div className="space-y-4">
                  {/* KPI Strip */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="rounded-xl border border-brand-border bg-brand-well/50 p-3">
                      <p className="text-[11px] text-brand-text-muted">Completion Rate</p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-brand-text">
                        {scormResults.stats.completionRate}%
                      </p>
                      <p className="text-[11px] text-brand-text-muted">
                        {scormResults.stats.completedCount} / {scormResults.stats.enrolledCount} learners
                      </p>
                    </div>
                    <div className="rounded-xl border border-brand-border bg-brand-well/50 p-3">
                      <p className="text-[11px] text-brand-text-muted">Average Score</p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-brand-text">
                        {scormResults.stats.avgScore !== null ? `${scormResults.stats.avgScore}%` : '—'}
                      </p>
                      <p className="text-[11px] text-brand-text-muted">
                        {scormResults.stats.passRate !== null ? `Pass rate ${scormResults.stats.passRate}%` : 'Ungraded / unscored'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-brand-border bg-brand-well/50 p-3">
                      <p className="text-[11px] text-brand-text-muted">Completed / Passed</p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-brand-good">
                        {scormResults.stats.completedCount}
                      </p>
                    </div>
                    <div className="rounded-xl border border-brand-border bg-brand-well/50 p-3">
                      <p className="text-[11px] text-brand-text-muted">In Progress</p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-brand-gold-text">
                        {scormResults.stats.inProgressCount}
                      </p>
                    </div>
                    <div className="rounded-xl border border-brand-border bg-brand-well/50 p-3">
                      <p className="text-[11px] text-brand-text-muted">Not Started / Failed</p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-brand-text">
                        {scormResults.stats.notStartedCount}
                        {scormResults.stats.failedCount > 0 && (
                          <span className="ml-1.5 text-sm text-brand-bad">({scormResults.stats.failedCount} failed)</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Controls Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['all', `All (${scormResults.learners.length})`],
                          ['done', `Completed (${scormResults.stats.completedCount})`],
                          ['in_progress', `In Progress (${scormResults.stats.inProgressCount})`],
                          ['failed', `Failed (${scormResults.stats.failedCount})`],
                          ['not_started', `Not Started (${scormResults.stats.notStartedCount})`],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setScormStatusFilter(k)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                            scormStatusFilter === k
                              ? 'bg-brand-gold/20 text-brand-gold-text'
                              : 'bg-brand-well text-brand-text-muted hover:text-brand-text'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <InputGroup className="h-8 w-auto"><InputGroupAddon><Search /></InputGroupAddon><InputGroupInput type="search" className="text-xs"
                        value={scormQuery}
                        onChange={e => setScormQuery(e.target.value)}
                        placeholder="Search learner…"
                        
                      /></InputGroup>
                      <Tooltip><TooltipTrigger asChild><Button variant="outline" className="px-3 py-1.5 text-xs"
                        type="button"
                        disabled={nudgingScorm}
                        onClick={() => void handleNudgeScorm(scormResults.package.id)}
                       
                      >
                        {nudgingScorm ? 'Sending…' : '🔔 Nudge Incomplete'}
                      </Button></TooltipTrigger><TooltipContent>Send an instant reminder to every learner who has not completed this SCORM course</TooltipContent></Tooltip>
                      <Button asChild className="px-3 py-1.5 text-xs"><a
                        href={db.scormResultsCsvUrl(scormResults.package.id)}
                        download
                      >
                        ⬇ Export CSV
                      </a></Button>
                    </div>
                  </div>

                  {/* Learner Results Table */}
                  {filteredScormLearners.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-brand-border bg-brand-well/40 py-6 text-center text-xs text-brand-text-muted">
                      No learners match this filter.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table className="text-xs">
                        <TableHeader>
                          <TableRow className="text-[11px] uppercase tracking-wider text-brand-text-muted">
                            <TableHead>Learner</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Score</TableHead>
                            <TableHead>Time Spent</TableHead>
                            <TableHead>Last Activity</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredScormLearners.map(l => {
                            const isDone = l.status === 'passed' || l.status === 'completed';
                            const isFail = l.status === 'failed';
                            const isNotStarted = l.status === 'not attempted';
                            const cmiKeys = Object.keys(l.cmi || {});
                            const expanded = expandedCmiUserId === l.userId;
                            return (
                              <React.Fragment key={l.userId}>
                                <TableRow className="last:border-0">
                                  <TableCell>
                                    <div className="font-medium text-brand-text">{l.userName}</div>
                                    <div className="text-[11px] text-brand-text-muted">{l.userEmail}</div>
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant="secondary"
                                      className={`text-[11px] font-medium capitalize ${ isDone ? 'bg-brand-good/15 text-brand-good' : isFail ? 'bg-brand-bad/15 text-brand-bad' : isNotStarted ? 'bg-brand-surface-light text-brand-text-muted' : 'bg-brand-gold/15 text-brand-gold-text' }`}
                                    >
                                      {l.status}
                                    </Badge>
                                    {l.bookmark && (
                                      <Tooltip><TooltipTrigger asChild><div className="mt-0.5 max-w-[160px] truncate text-[10px] text-brand-text-muted">
                                        Slide: {l.bookmark}
                                      </div></TooltipTrigger><TooltipContent>{l.bookmark}</TooltipContent></Tooltip>
                                    )}
                                  </TableCell>
                                  <TableCell className="tabular-nums">
                                    {l.scoreRaw !== null ? (
                                      <div className="flex items-center gap-2">
                                        <Progress value={Math.min(100, Math.max(0, l.scoreRaw))} className="h-1.5 w-16" indicatorClassName={l.scoreRaw >= 70 ? 'bg-brand-good' : 'bg-brand-bad'} />
                                        <span className="font-semibold text-brand-text">{l.scoreRaw}%</span>
                                      </div>
                                    ) : (
                                      <span className="text-brand-text-muted">—</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="tabular-nums text-brand-text-muted">{l.timeSpent}</TableCell>
                                  <TableCell className="text-brand-text-muted">
                                    {l.updatedAt
                                      ? new Date(l.updatedAt).toLocaleString(undefined, {
                                          month: 'short',
                                          day: 'numeric',
                                          hour: 'numeric',
                                          minute: '2-digit',
                                        })
                                      : 'Never'}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <div className="inline-flex items-center gap-1.5">
                                      {cmiKeys.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setExpandedCmiUserId(expanded ? null : l.userId)}
                                          className="rounded-md border border-brand-border px-2 py-1 text-[11px] font-medium text-brand-text-muted hover:border-brand-gold hover:text-brand-text"
                                        >
                                          {expanded ? 'Hide CMI' : `CMI (${cmiKeys.length})`}
                                        </button>
                                      )}
                                      {!isDone && (
                                        <button
                                          type="button"
                                          disabled={nudgingScorm}
                                          onClick={() => void handleNudgeScorm(scormResults.package.id, l.userId, l.userName)}
                                          className="rounded-md border border-brand-border px-2 py-1 text-[11px] font-medium text-brand-text-muted hover:border-brand-gold hover:text-brand-text"
                                        >
                                          Nudge
                                        </button>
                                      )}
                                      {!isNotStarted && (
                                        <button
                                          type="button"
                                          onClick={() => void handleResetScormLearner(scormResults.package.id, l)}
                                          className="rounded-md border border-brand-border px-2 py-1 text-[11px] font-medium text-brand-text-muted hover:border-brand-bad hover:text-brand-bad"
                                        >
                                          Reset
                                        </button>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                                {expanded && (
                                  <TableRow className="bg-brand-well/40">
                                    <TableCell colSpan={6}>
                                      <p className="mb-1.5 text-[11px] font-semibold text-brand-text">
                                        Raw SCORM CMI Data ({cmiKeys.length} keys)
                                      </p>
                                      <div className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border border-brand-border bg-brand-surface p-2 font-mono text-[11px] sm:grid-cols-2">
                                        {cmiKeys.sort().map(k => (
                                          <Tooltip key={k}><TooltipTrigger asChild><div className="truncate">
                                            <span className="text-brand-gold-text">{k}</span>
                                            <span className="text-brand-text-muted"> = </span>
                                            <span className="text-brand-text">{l.cmi[k] || '""'}</span>
                                          </div></TooltipTrigger><TooltipContent>{`${k} = ${l.cmi[k]}`}</TooltipContent></Tooltip>
                                        ))}
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              ) : null}
            </Panel>
          )}

          <Panel title={`Export Installed Courses as SCORM 1.2 (${plans.length})`}>
            <p className="mb-4 text-sm text-brand-text-muted">
              Export any Learning with AI course as a standards-compliant <strong>SCORM 1.2 (.zip)</strong> package containing <code>imsmanifest.xml</code>, a self-contained HTML/JS player, interactive quizzes, and <code>LMSInitialize / LMSSetValue</code> score reporting — ready for Moodle, Canvas, Cornerstone, Workday, or TalentLMS.
            </p>
            <div className="sheen divide-y divide-brand-border rounded-xl border border-brand-border bg-brand-surface">
              {plans.map(p => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-brand-text">{p.title}</p>
                    <p className="text-xs text-brand-text-muted">
                      SCORM 1.2 SCO · Self-contained interactive player + quiz scoring
                    </p>
                  </div>
                  <Button asChild variant="outline" className="px-3.5 py-1.5 text-xs"><a
                    href={db.adminScorm12Url(p.id)}
                    download
                  >
                    📦 Download SCORM 1.2 (.zip)
                  </a></Button>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* ==================== TAB 3: xAPI (TIN CAN) LRS ==================== */}
      {subTab === 'xapi' && (
        <div className="space-y-4">
          <Panel title="External xAPI 1.0.3 LRS Connector">
            <form onSubmit={handleSaveXapi} className="space-y-3 text-xs">
              <p className="text-sm text-brand-text-muted">
                Every lesson completion and module quiz result is automatically logged locally in <strong>xAPI 1.0.3 JSON</strong>. Optionally forward live statements to an external Learning Record Store (Watershed, Learning Locker, Veracity, SCORM Cloud).
              </p>
              <label className="flex items-center gap-2 font-medium text-brand-text">
                <Checkbox
                  checked={xapiCfg.enabled}
                  onCheckedChange={(c) => setXapiCfg(prev => ({ ...prev, enabled: (c === true) }))} />
                <span>Forward xAPI statements live to external LRS</span>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="font-medium text-brand-text-muted">LRS Endpoint URL</span>
                  <Input
                    type="url"
                    value={xapiCfg.endpoint}
                    onChange={e => setXapiCfg(prev => ({ ...prev, endpoint: e.target.value }))}
                    placeholder="https://lrs.example.com/xapi"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-brand-text-muted">Basic Auth Key / Username</span>
                  <Input
                    type="text"
                    value={xapiCfg.key}
                    onChange={e => setXapiCfg(prev => ({ ...prev, key: e.target.value }))}
                    placeholder="LRS key"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-brand-text-muted">
                    Basic Auth Secret {xapiCfg.hasSecret && <span className="text-brand-good">(saved)</span>}
                  </span>
                  <Input
                    type="password"
                    value={xapiSecret}
                    onChange={e => setXapiSecret(e.target.value)}
                    placeholder={xapiCfg.hasSecret ? 'Leave blank to keep saved secret' : 'LRS secret'}
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" disabled={testingXapi} onClick={() => void handleTestXapi()}>
                  {testingXapi ? 'Testing…' : 'Test LRS connection'}
                </Button>
                <Button className="px-4 py-1.5 text-xs" type="submit" disabled={savingXapi}>
                  {savingXapi ? 'Saving…' : 'Save xAPI settings'}
                </Button>
              </div>
            </form>
          </Panel>

          <Panel title={`Built-in xAPI Statement Log (${statements.length})`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs text-brand-text-muted">Recent compliant xAPI 1.0.3 statements captured on this server.</p>
              <div className="flex items-center gap-2">
                <Button variant="outline" className="px-3 py-1 text-xs" type="button" onClick={() => void loadXapi()}>Refresh</Button>
                <Button className="px-3 py-1 text-xs" type="button" onClick={exportXapiJson} disabled={statements.length === 0}>
                  ⬇ Export xAPI JSON
                </Button>
              </div>
            </div>
            {loadingXapi ? (
              <p className="text-sm text-brand-text-muted">Loading xAPI statements…</p>
            ) : statements.length === 0 ? (
              <p className="text-sm text-brand-text-muted">No xAPI statements recorded yet. Complete a lesson or quiz to see live statements appear here.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="text-xs">
                  <TableHeader className="text-brand-text-muted">
                    <TableRow>
                      <TableHead>Actor</TableHead>
                      <TableHead>Verb</TableHead>
                      <TableHead>Activity</TableHead>
                      <TableHead>Score</TableHead>
                      <TableHead>LRS</TableHead>
                      <TableHead className="text-right">Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {statements.map(s => (
                      <TableRow key={s.id} className="last:border-0">
                        <TableCell className="font-medium text-brand-text">{s.userName}</TableCell>
                        <TableCell>
                          <Badge variant="secondary"
                            className={`text-[10px] font-semibold uppercase ${ s.verb === 'passed' ? 'bg-brand-good/15 text-brand-good' : s.verb === 'failed' ? 'bg-brand-bad/15 text-brand-bad' : 'bg-brand-gold/15 text-brand-gold-text' }`}
                          >
                            {s.verb}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-[260px] truncate text-brand-text" title={s.objectName}>{s.objectName}</TableCell>
                        <TableCell className="tabular-nums">{s.scoreRaw !== null ? `${s.scoreRaw}%` : '—'}</TableCell>
                        <TableCell>
                          <span className="text-[11px] text-brand-text-muted">{s.forwarded ? 'Forwarded ✓' : 'Local'}</span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-brand-text-muted">
                          {new Date(s.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* Manual Grade Override Modal */}
      {overrideTarget && (
        <Modal label="Override grade and instructor feedback" onClose={() => setOverrideTarget(null)} className="max-w-md space-y-4 p-5">
            <div>
              <h3 className="text-base font-semibold text-brand-text">Override Grade &amp; Instructor Feedback</h3>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                {overrideTarget.userName} · {overrideTarget.planTitle} (Auto score: {overrideTarget.autoScore}%)
              </p>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-brand-text-muted">Override final score (0–100, leave blank for auto)</span>
              <Input
                type="number"
                min={0}
                max={100}
                value={ovScore}
                onChange={e => setOvScore(e.target.value)}
                placeholder={String(overrideTarget.autoScore)}
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-brand-text-muted">Instructor note / feedback (optional)</span>
              <Textarea className="text-xs"
                rows={3}
                value={ovFeedback}
                onChange={e => setOvFeedback(e.target.value)}
                placeholder="e.g. Extra credit for oral defense, or makeup assessment completed"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button variant="outline" className="px-3 py-1.5 text-xs text-brand-bad"
                type="button"
                disabled={savingOv}
                onClick={() => void saveOverride(true)}
              >
                Reset to auto
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" onClick={() => setOverrideTarget(null)}>
                  Cancel
                </Button>
                <Button className="px-4 py-1.5 text-xs"
                  type="button"
                  disabled={savingOv}
                  onClick={() => void saveOverride(false)}
                >
                  {savingOv ? 'Saving…' : 'Save override'}
                </Button>
              </div>
            </div>
          </Modal>
      )}
      {activeScorm && (
        <ScormPlayerModal
          pkg={activeScorm}
          onClose={() => {
            setActiveScorm(null);
            if (selectedResultsPkgId) void loadScormResults(selectedResultsPkgId);
          }}
          onProgressUpdated={() => {
            void loadScorm();
            if (selectedResultsPkgId) void loadScormResults(selectedResultsPkgId);
          }}
        />
      )}
    </div>
  );
};
