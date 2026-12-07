import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LearningPlan } from '../types';
import { Panel } from './Page';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { ScormPlayerModal } from './ScormPlayerModal';
import { notify } from './Toast';
import * as db from '../services/db';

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

  // SCORM 1.2 / 2004 Player packages state
  const [scormPkgs, setScormPkgs] = useState<db.ScormPackageSummary[]>([]);
  const [loadingScorm, setLoadingScorm] = useState(false);
  const [uploadingScorm, setUploadingScorm] = useState(false);
  const [activeScorm, setActiveScorm] = useState<db.ScormPackageSummary | null>(null);
  const scormInputRef = useRef<HTMLInputElement>(null);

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
      <div className="inline-flex rounded-full border border-brand-border bg-brand-well p-0.5 text-xs">
        {(
          [
            ['gradebook', 'Enterprise Gradebook'],
            ['scorm', 'SCORM 1.2 / 2004'],
            ['xapi', 'xAPI (Tin Can) LRS'],
          ] as [SubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
              subTab === id ? 'bg-brand-gold text-brand-ink shadow-sm' : 'text-brand-text-muted hover:text-brand-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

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
              <label className="space-y-1">
                <span className="font-medium text-brand-text-muted">Quizzes weight ({quizWeight}%)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={quizWeight}
                  onChange={e => setQuizWeight(Number(e.target.value))}
                  className="block w-44 accent-[rgb(var(--accent))]"
                />
              </label>
              <div className="space-y-1">
                <span className="block font-medium text-brand-text-muted">Lessons weight</span>
                <span className="inline-block rounded-lg border border-brand-border bg-brand-well px-3 py-1.5 font-semibold tabular-nums">
                  {100 - quizWeight}%
                </span>
              </div>
              <label className="space-y-1">
                <span className="block font-medium text-brand-text-muted">Passing threshold (%)</span>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={passThreshold}
                  onChange={e => setPassThreshold(Math.min(100, Math.max(50, Number(e.target.value) || 70)))}
                  className="field-sm w-24"
                />
              </label>
              <button type="button" disabled={savingWeights} onClick={() => void handleSaveWeights()} className="btn-primary px-4 py-1.5 text-xs">
                {savingWeights ? 'Saving…' : 'Save grading policy'}
              </button>
            </div>
          </Panel>

          {/* Learner Grade Matrix */}
          <Panel title={`Learner gradebook (${filteredEntries.length})`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select value={planFilter} onChange={e => setPlanFilter(e.target.value)} className="field-sm text-xs">
                  <option value="">All courses</option>
                  {plans.map(p => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="field-sm text-xs">
                  <option value="all">All statuses</option>
                  <option value="passed">Passed</option>
                  <option value="in_progress">In progress</option>
                  <option value="failing">Below pass</option>
                  <option value="not_started">Not started</option>
                </select>
                <input
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search learner, cohort, course…"
                  className="field-sm w-52 text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                {planFilter && (
                  <a href={db.adminScorm12Url(planFilter)} download className="btn-quiet px-3 py-1.5 text-xs">
                    📦 SCORM 1.2
                  </a>
                )}
                <button type="button" onClick={exportGradebookCsv} className="btn-primary px-3 py-1.5 text-xs">
                  Export Gradebook CSV
                </button>
              </div>
            </div>

            {loadingGb ? (
              <p className="text-sm text-brand-text-muted">Loading gradebook…</p>
            ) : filteredEntries.length === 0 ? (
              <p className="text-sm text-brand-text-muted">No matching enrollment records.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-brand-text-muted">
                    <tr className="border-b border-brand-border">
                      <th className="py-2 pr-3 font-medium">Learner</th>
                      <th className="py-2 pr-3 font-medium">Course / Cohort</th>
                      <th className="py-2 pr-3 font-medium">Lessons</th>
                      <th className="py-2 pr-3 font-medium">Quizzes</th>
                      <th className="py-2 pr-3 font-medium">Final Grade</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.map(e => {
                      const meta = STATUS_META[e.status];
                      return (
                        <tr key={`${e.planId}:${e.userId}`} className="border-b border-brand-border/50 last:border-0">
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-brand-text">{e.userName}</div>
                            <div className="text-[11px] text-brand-text-muted">{e.userEmail}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="max-w-[240px] truncate font-medium text-brand-text" title={e.planTitle}>{e.planTitle}</div>
                            {e.cohortName && (
                              <span className="mt-0.5 inline-block rounded-full border border-brand-gold/40 bg-brand-gold/10 px-2 py-0.5 text-[10px] font-semibold text-brand-gold-text">
                                {e.cohortName}
                              </span>
                            )}
                            {e.feedback && (
                              <div className="mt-0.5 max-w-[240px] truncate text-[11px] italic text-brand-text-muted" title={e.feedback}>
                                Note: {e.feedback}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {e.lessonsDone}/{e.lessonsTotal}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {e.quizzesPassed}/{e.modulesTotal}
                            {e.avgQuizScore !== null && <span className="ml-1 text-brand-text-muted">({e.avgQuizScore}%)</span>}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <span className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${gradeCls(e.letterGrade)}`}>
                                {e.letterGrade}
                              </span>
                              <span className="font-semibold text-brand-text">{e.finalScore}%</span>
                              {e.overrideScore !== null && (
                                <span className="rounded bg-brand-well px-1.5 py-0.5 text-[10px] text-brand-text-muted" title={`Auto score: ${e.autoScore}%`}>
                                  override
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.cls}`}>
                              {meta.label}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => openOverride(e)}
                              className="rounded-md border border-brand-border px-2.5 py-1 text-[11px] font-medium text-brand-text-muted transition hover:border-brand-gold hover:text-brand-text"
                            >
                              Override
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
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
                Upload any external <strong>SCORM 1.2 or SCORM 2004 (.zip)</strong> package (up to 25 MB). Learners can launch it right from their Dashboard, and scores/completion save automatically and emit xAPI statements.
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
                <button
                  type="button"
                  disabled={uploadingScorm}
                  onClick={() => scormInputRef.current?.click()}
                  className="btn-primary px-3.5 py-2 text-xs"
                >
                  {uploadingScorm ? 'Uploading & extracting…' : '+ Upload SCORM .zip'}
                </button>
              </div>
            </div>

            {loadingScorm ? (
              <p className="text-sm text-brand-text-muted">Loading SCORM packages…</p>
            ) : scormPkgs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-brand-border bg-brand-well/40 px-6 py-8 text-center text-xs text-brand-text-muted">
                No external SCORM packages uploaded yet. Click <strong>+ Upload SCORM .zip</strong> above (or test by exporting one of your courses below and uploading it right back!).
              </div>
            ) : (
              <div className="divide-y divide-brand-border rounded-xl border border-brand-border bg-brand-surface">
                {scormPkgs.map(pkg => (
                  <div key={pkg.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-brand-text">{pkg.title}</p>
                        <span className="rounded-full bg-brand-gold/15 px-2 py-0.5 text-[10px] font-bold text-brand-gold-text">
                          SCORM {pkg.version}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-brand-text-muted">
                        {pkg.fileCount} files · {(pkg.sizeBytes / 1024).toFixed(0)} KB · {pkg.completedLearners || 0}/{pkg.startedLearners || 0} completed
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveScorm(pkg)}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        ▶ Launch Player
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteScorm(pkg)}
                        className="icon-btn hover:text-brand-bad"
                        aria-label={`Delete ${pkg.title}`}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title={`Export Installed Courses as SCORM 1.2 (${plans.length})`}>
            <p className="mb-4 text-sm text-brand-text-muted">
              Export any Learning with AI course as a standards-compliant <strong>SCORM 1.2 (.zip)</strong> package containing <code>imsmanifest.xml</code>, a self-contained HTML/JS player, interactive quizzes, and <code>LMSInitialize / LMSSetValue</code> score reporting — ready for Moodle, Canvas, Cornerstone, Workday, or TalentLMS.
            </p>
            <div className="divide-y divide-brand-border rounded-xl border border-brand-border bg-brand-surface">
              {plans.map(p => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-brand-text">{p.title}</p>
                    <p className="text-xs text-brand-text-muted">
                      SCORM 1.2 SCO · Self-contained interactive player + quiz scoring
                    </p>
                  </div>
                  <a
                    href={db.adminScorm12Url(p.id)}
                    download
                    className="btn-quiet px-3.5 py-1.5 text-xs"
                  >
                    📦 Download SCORM 1.2 (.zip)
                  </a>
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
                <input
                  type="checkbox"
                  checked={xapiCfg.enabled}
                  onChange={e => setXapiCfg(prev => ({ ...prev, enabled: e.target.checked }))}
                  className="h-4 w-4 accent-[rgb(var(--accent))]"
                />
                <span>Forward xAPI statements live to external LRS</span>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="font-medium text-brand-text-muted">LRS Endpoint URL</span>
                  <input
                    type="url"
                    value={xapiCfg.endpoint}
                    onChange={e => setXapiCfg(prev => ({ ...prev, endpoint: e.target.value }))}
                    placeholder="https://lrs.example.com/xapi"
                    className="field"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-brand-text-muted">Basic Auth Key / Username</span>
                  <input
                    type="text"
                    value={xapiCfg.key}
                    onChange={e => setXapiCfg(prev => ({ ...prev, key: e.target.value }))}
                    placeholder="LRS key"
                    className="field"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-brand-text-muted">
                    Basic Auth Secret {xapiCfg.hasSecret && <span className="text-brand-good">(saved)</span>}
                  </span>
                  <input
                    type="password"
                    value={xapiSecret}
                    onChange={e => setXapiSecret(e.target.value)}
                    placeholder={xapiCfg.hasSecret ? 'Leave blank to keep saved secret' : 'LRS secret'}
                    className="field"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button type="button" disabled={testingXapi} onClick={() => void handleTestXapi()} className="btn-quiet px-3 py-1.5 text-xs">
                  {testingXapi ? 'Testing…' : 'Test LRS connection'}
                </button>
                <button type="submit" disabled={savingXapi} className="btn-primary px-4 py-1.5 text-xs">
                  {savingXapi ? 'Saving…' : 'Save xAPI settings'}
                </button>
              </div>
            </form>
          </Panel>

          <Panel title={`Built-in xAPI Statement Log (${statements.length})`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs text-brand-text-muted">Recent compliant xAPI 1.0.3 statements captured on this server.</p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => void loadXapi()} className="btn-quiet px-3 py-1 text-xs">Refresh</button>
                <button type="button" onClick={exportXapiJson} disabled={statements.length === 0} className="btn-primary px-3 py-1 text-xs">
                  ⬇ Export xAPI JSON
                </button>
              </div>
            </div>
            {loadingXapi ? (
              <p className="text-sm text-brand-text-muted">Loading xAPI statements…</p>
            ) : statements.length === 0 ? (
              <p className="text-sm text-brand-text-muted">No xAPI statements recorded yet. Complete a lesson or quiz to see live statements appear here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-brand-text-muted">
                    <tr className="border-b border-brand-border">
                      <th className="py-2 pr-3 font-medium">Actor</th>
                      <th className="py-2 pr-3 font-medium">Verb</th>
                      <th className="py-2 pr-3 font-medium">Activity</th>
                      <th className="py-2 pr-3 font-medium">Score</th>
                      <th className="py-2 pr-3 font-medium">LRS</th>
                      <th className="py-2 text-right font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statements.map(s => (
                      <tr key={s.id} className="border-b border-brand-border/50 last:border-0">
                        <td className="py-2 pr-3 font-medium text-brand-text">{s.userName}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              s.verb === 'passed'
                                ? 'bg-brand-good/15 text-brand-good'
                                : s.verb === 'failed'
                                  ? 'bg-brand-bad/15 text-brand-bad'
                                  : 'bg-brand-gold/15 text-brand-gold-text'
                            }`}
                          >
                            {s.verb}
                          </span>
                        </td>
                        <td className="max-w-[260px] truncate py-2 pr-3 text-brand-text" title={s.objectName}>{s.objectName}</td>
                        <td className="py-2 pr-3 tabular-nums">{s.scoreRaw !== null ? `${s.scoreRaw}%` : '—'}</td>
                        <td className="py-2 pr-3">
                          <span className="text-[11px] text-brand-text-muted">{s.forwarded ? 'Forwarded ✓' : 'Local'}</span>
                        </td>
                        <td className="py-2 text-right tabular-nums text-brand-text-muted">
                          {new Date(s.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* Manual Grade Override Modal */}
      {overrideTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setOverrideTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-brand-border bg-brand-surface p-5 shadow-2xl"
          >
            <div>
              <h3 className="text-base font-semibold text-brand-text">Override Grade &amp; Instructor Feedback</h3>
              <p className="mt-0.5 text-xs text-brand-text-muted">
                {overrideTarget.userName} · {overrideTarget.planTitle} (Auto score: {overrideTarget.autoScore}%)
              </p>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-brand-text-muted">Override final score (0–100, leave blank for auto)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={ovScore}
                onChange={e => setOvScore(e.target.value)}
                placeholder={String(overrideTarget.autoScore)}
                className="field"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-brand-text-muted">Instructor note / feedback (optional)</span>
              <textarea
                rows={3}
                value={ovFeedback}
                onChange={e => setOvFeedback(e.target.value)}
                placeholder="e.g. Extra credit for oral defense, or makeup assessment completed"
                className="field text-xs"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={savingOv}
                onClick={() => void saveOverride(true)}
                className="btn-quiet px-3 py-1.5 text-xs text-brand-bad"
              >
                Reset to auto
              </button>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setOverrideTarget(null)} className="btn-quiet px-3 py-1.5 text-xs">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingOv}
                  onClick={() => void saveOverride(false)}
                  className="btn-primary px-4 py-1.5 text-xs"
                >
                  {savingOv ? 'Saving…' : 'Save override'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {activeScorm && (
        <ScormPlayerModal
          pkg={activeScorm}
          onClose={() => setActiveScorm(null)}
          onProgressUpdated={() => void loadScorm()}
        />
      )}
    </div>
  );
};
