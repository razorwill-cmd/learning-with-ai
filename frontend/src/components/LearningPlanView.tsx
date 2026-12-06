import { BookOpenIcon } from './icons/BookOpenIcon';
import { paths } from '../lib/paths';
import { Link } from 'react-router-dom';
import { LESSON_MINUTES } from '../lib/progress';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LearningPlan, Lesson, Module, AppUser } from '../types';
import { Menu } from './Menu';
import { RouteMap } from './RouteMap';
import { SettingsIcon } from './icons/SettingsIcon';
import { CheckIcon } from './icons/CheckIcon';
import { isUnlocked, planPercent, quizAverage, lessonsOf } from '../lib/progress';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';
import { UserGroupIcon } from './icons/UserGroupIcon';
import { InviteDialog } from './InviteDialog';
import { PlacementModal } from './PlacementModal';
import { NextPathsPanel } from './NextPathsPanel';
import { RoleplayModal } from './RoleplayModal';
import { AudioOverviewModal } from './AudioOverviewModal';
import { scrollBehavior } from '../lib/motion';
import * as db from '../services/db';
import { notify } from './Toast';

interface LearningPlanViewProps {
  plan: LearningPlan;
  user: AppUser;
  onStartLesson: (lesson: Lesson) => void;
  onStartModuleQuiz: (module: Module) => void;
  onGenerateLessons: (module: Module) => void;
  onSettings: (settings: { useSources?: boolean; autoWrite?: boolean }) => void;
  onRefresh?: () => void;
}

interface ModuleProps { plan: LearningPlan; module: Module; index: number; focusAt: number; onStartLesson: (l: Lesson) => void; onStartModuleQuiz: (m: Module) => void; onGenerateLessons: (m: Module) => void; onOpenAudio: (m: Module) => void }

const ModuleStep: React.FC<ModuleProps> = ({ plan, module, index, focusAt, onStartLesson, onStartModuleQuiz, onGenerateLessons, onOpenAudio }) => {
    const unlocked = isUnlocked(plan, index);
    const current = unlocked && !module.quizPassed;
    const [open, setOpen] = useState(current);
    // Chosen on the map: open it (if it is unlocked) and bring it into view.
    const row = useRef<HTMLLIElement>(null);
    useEffect(() => {
        if (!focusAt) return;
        if (unlocked) setOpen(true);
        row.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
        row.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); // the map is gone: focus lands here, not on the page
    }, [focusAt, unlocked]);
    const lessons = module.lessons || [];
    const allDone = lessons.length > 0 && lessons.every(l => l.completed);
    const last = index === plan.modules.length - 1;

    return (
        <li ref={row} className="flex scroll-mt-4 gap-4 sm:gap-6">
            <div className="flex flex-col items-center">
                <span className={`grid h-10 w-10 flex-shrink-0 place-items-center rounded-full border-2 font-display font-semibold ${module.quizPassed ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text' : current ? 'border-brand-gold bg-brand-gold text-brand-ink' : 'border-brand-border text-brand-text-muted'}`}>
                    {module.quizPassed ? <CheckIcon className="h-5 w-5" /> : index + 1}
                </span>
                {!last && <span className={`w-0.5 flex-1 ${module.quizPassed ? 'bg-brand-gold/60' : 'bg-brand-border'}`} />}
            </div>
            <div className="min-w-0 flex-1 pb-8">
                <button className="flex w-full items-start justify-between gap-4 pt-1.5 text-left" disabled={!unlocked} aria-expanded={open} onClick={() => setOpen(!open)}>
                    <span><span className={`block font-display text-xl font-semibold leading-snug ${unlocked ? '' : 'text-brand-text-muted'}`}>{module.title}</span><span className="mt-1 block text-brand-text-muted">{module.description}</span>{!unlocked && <span className="mt-2 flex items-center gap-1.5 text-sm text-brand-text-muted"><LockClosedIcon className="h-3.5 w-3.5" />Opens when you pass Module {index}&apos;s quiz</span>}</span>
                    {unlocked && <ChevronDownIcon className={`mt-1 h-5 w-5 flex-shrink-0 text-brand-text-muted transition-transform ${open ? 'rotate-180' : ''}`} />}
                </button>
                {open && unlocked && (lessons.length === 0 ? (
                    module.quiz && module.quiz.length > 0 ? (
                        <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-5">
                            <div>
                                <p className="font-semibold text-brand-text">
                                    {module.quizPassed
                                        ? `Assessment passed with ${module.quizScore}%`
                                        : `Cohort Quiz · ${module.quiz.length} questions`}
                                </p>
                                <p className="mt-0.5 text-sm text-brand-text-muted">
                                    {module.quizPassed
                                        ? 'You can retake the quiz anytime to improve your score.'
                                        : 'Pass with 70% or higher to complete this assessment.'}
                                </p>
                            </div>
                            <button
                                className={module.quizPassed ? 'btn-quiet' : 'btn-primary'}
                                onClick={() => onStartModuleQuiz(module)}
                            >
                                {module.quizPassed ? 'Retake quiz' : 'Take the quiz'}
                            </button>
                        </div>
                    ) : (
                        <div className="card mt-4 p-5"><p className="text-brand-text-muted">This module is open, but its lessons haven't been written yet.</p><button className="btn-primary mt-4" onClick={() => onGenerateLessons(module)}>Write the lessons</button></div>
                    )
                ) : (
                    <div className="card mt-4 overflow-hidden !shadow-none">
                        <ol className="divide-y divide-brand-border">
                            {lessons.map((lesson, i) => {
                                const enabled = i === 0 || Boolean(lessons[i - 1].completed) || Boolean(lesson.completed);
                                return (
                                    <li key={lesson.id}>
                                        <button disabled={!enabled} onClick={() => onStartLesson(lesson)} className="flex w-full items-center gap-4 p-4 text-left transition enabled:hover:bg-brand-surface-light disabled:cursor-default">
                                            <span className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-full border-2 ${lesson.completed ? 'border-brand-good text-brand-good' : 'border-brand-border'}`}>{lesson.completed && <CheckIcon className="h-3.5 w-3.5" />}</span>
                                            <span className="min-w-0 flex-1"><span className={`block font-semibold ${enabled ? '' : 'text-brand-text-muted'}`}>{lesson.title}</span><span className="block text-sm text-brand-text-muted">{lesson.description}</span>{!enabled && <span className="mt-1 block text-sm text-brand-text-muted sm:hidden">Opens after the lesson before</span>}</span>
                                            {enabled ? <span className="text-sm font-semibold text-brand-gold-text">{lesson.completed ? 'Review' : 'Start'}</span> : <span className="hidden text-right text-sm text-brand-text-muted sm:block">Opens after the lesson before</span>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border bg-brand-well p-4">
                            <p className="text-sm text-brand-text-muted">{module.quizPassed ? `Passed with ${module.quizScore}%` : allDone ? 'All lessons done. Pass with 70% to open the next module.' : `${lessons.filter(l => l.completed).length} of ${lessons.length} lessons done`}</p>
                            <div className="flex flex-wrap gap-2">
                                {lessons.length > 0 && <button type="button" onClick={() => onOpenAudio(module)} className="btn-quiet">Podcast</button>}
                                {lessons.length > 0 && <Link to={paths.project(plan.id, module.id)} className="btn-quiet">Project</Link>}
                                <button className={module.quizPassed ? 'btn-quiet' : 'btn-primary'} disabled={!allDone} onClick={() => onStartModuleQuiz(module)}>{module.quizPassed ? 'Practice quiz' : 'Take the quiz'}</button>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </li>
    );
};

const TAB_KEY = 'planTab';
type Tab = 'outline' | 'map';
const savedTab = (): Tab => { try { return localStorage.getItem(TAB_KEY) === 'map' ? 'map' : 'outline'; } catch { return 'outline'; } };

export const LearningPlanView: React.FC<LearningPlanViewProps> = ({ plan, user, onStartLesson, onStartModuleQuiz, onGenerateLessons, onSettings, onRefresh }) => {
    const [inviteOpen, setInviteOpen] = useState(false);
    const closeInvite = useCallback(() => setInviteOpen(false), []);
    const [placementOpen, setPlacementOpen] = useState(false);
    const [roleplayOpen, setRoleplayOpen] = useState(false);
    const [audioModule, setAudioModule] = useState<{ id?: string; title: string } | null>(null);
    const [share, setShare] = useState<db.CourseShare | null>(null);
    const [shareBusy, setShareBusy] = useState(false);
    const [tab, setTabState] = useState<Tab>(savedTab);
    const setTab = (t: Tab) => { setTabState(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* private window */ } };
    const [focus, setFocus] = useState<{ id: string; at: number } | null>(null);
    const owner = user.id === plan.ownerId;
    useEffect(() => {
        if (!owner) return;
        db.getCourseShare(plan.id).then(r => setShare(r.share)).catch(() => undefined);
    }, [owner, plan.id]);
    const copyShareUrl = async (token: string) => {
        const url = `${window.location.origin}${paths.sharedCourse(token)}`;
        try { await navigator.clipboard.writeText(url); notify('Share link copied.'); } catch { notify(url); }
    };
    const enableShare = async () => {
        setShareBusy(true);
        try {
            const s = await db.createCourseShare(plan.id);
            setShare(s);
            await copyShareUrl(s.token);
        } catch (e: any) { notify(e?.message || 'Could not create share link.'); }
        finally { setShareBusy(false); }
    };
    const disableShare = async () => {
        setShareBusy(true);
        try {
            await db.revokeCourseShare(plan.id);
            setShare(null);
            notify('Share link revoked.');
        } catch (e: any) { notify(e?.message || 'Could not revoke share link.'); }
        finally { setShareBusy(false); }
    };
    const finished = plan.modules.length > 0 && plan.modules.every(m => m.quizPassed);
    const percent = planPercent(plan);
    const avg = quizAverage([plan]);
    // Choosing a tab yourself drops any module the map asked to show, so switching back doesn't scroll again.
    const choose = (t: Tab) => { setTab(t); setFocus(null); };
    // Tabs: one tab stop (the open one); the arrow keys switch and move the focus.
    const tabKeys = (e: React.KeyboardEvent<HTMLButtonElement>) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next: Tab = tab === 'outline' ? 'map' : 'outline';
        const list = e.currentTarget.parentElement; // read now: React clears currentTarget after the handler
        choose(next);
        requestAnimationFrame(() => list?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus());
    };
    const tabButton = (t: Tab, label: string) => <button role="tab" id={`tab-${t}`} data-tab={t} aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} aria-controls="plan-view" onClick={() => choose(t)} onKeyDown={tabKeys} className={`rounded-md px-4 py-1 text-sm transition ${tab === t ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm' : 'border border-transparent text-brand-text-muted hover:text-brand-text'}`}>{label}</button>;
    const toggle = (checked: boolean, onChange: (v: boolean) => void, title: string, hint: string) => (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg p-2 text-sm hover:bg-brand-surface-light"><input type="checkbox" role="switch" className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" checked={checked} onChange={e => onChange(e.target.checked)} /><span>{title}<span className="block text-brand-text-muted">{hint}</span></span></label>
    );

    return (
        <>
            {inviteOpen && <InviteDialog planId={plan.id} onClose={closeInvite} />}
            {placementOpen && <PlacementModal planId={plan.id} planTitle={plan.title} onClose={() => setPlacementOpen(false)} onComplete={() => onRefresh?.()} />}
            {roleplayOpen && <RoleplayModal planId={plan.id} planTitle={plan.title} onClose={() => setRoleplayOpen(false)} />}
            {audioModule && <AudioOverviewModal planId={plan.id} moduleId={audioModule.id} moduleTitle={audioModule.title} onClose={() => setAudioModule(null)} />}
            <div className="page">
                <header className="mb-6 flex flex-col gap-4 pt-2">
                    <h1 className="text-3xl font-semibold leading-tight tracking-tight">{plan.title}</h1>
                    {plan.cohort && (() => {
                        const c = plan.cohort;
                        const now = Date.now();
                        const dueDateStr = c.dueAt
                            ? new Date(c.dueAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
                            : null;
                        const daysLeft = c.dueAt ? Math.ceil((c.dueAt - now) / 86_400_000) : null;
                        const overdue = Boolean(!finished && c.dueAt && now > c.dueAt);
                        const dueSoon = Boolean(!finished && !overdue && daysLeft !== null && daysLeft <= 3);
                        const assignedDateStr = new Date(c.addedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                        return (
                            <div
                                className={`card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                                    overdue
                                        ? 'border-brand-bad/45 bg-brand-bad/[0.04]'
                                        : finished
                                            ? 'border-brand-good/40 bg-brand-good/[0.04]'
                                            : 'border-brand-gold/40 bg-brand-gold/[0.04]'
                                }`}
                            >
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-gold px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-ink">
                                        <UserGroupIcon className="h-3 w-3" />
                                        Cohort
                                    </span>
                                    <span className="text-sm font-semibold text-brand-text">{c.name}</span>
                                    <span className="text-brand-text-muted">
                                        Assigned by <strong className="font-medium text-brand-text">{c.assignedByName}</strong> · {assignedDateStr} · {c.memberCount} {c.memberCount === 1 ? 'learner' : 'learners'}
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {finished ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-good/15 px-2.5 py-1 font-semibold text-brand-good">
                                            ✓ Completed{dueDateStr ? ` · Due ${dueDateStr}` : ''}
                                        </span>
                                    ) : overdue ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-bad/15 px-2.5 py-1 font-semibold text-brand-bad">
                                            Overdue · Due {dueDateStr}
                                        </span>
                                    ) : dueDateStr ? (
                                        <span
                                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold ${
                                                dueSoon
                                                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                                    : 'border-brand-border bg-brand-surface text-brand-text'
                                            }`}
                                        >
                                            Due {dueDateStr}
                                            {daysLeft !== null && (
                                                <span className="font-normal text-brand-text-muted">
                                                    ({daysLeft <= 0 ? 'today' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`})
                                                </span>
                                            )}
                                        </span>
                                    ) : (
                                        <span className="rounded-full border border-brand-border bg-brand-surface px-2.5 py-1 font-medium text-brand-text-muted">
                                            Self-paced · No due date
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })()}
                    <div className="flex flex-wrap gap-2">
                        {finished && <Link to={paths.myCertificate(plan.id)} className="btn-primary">Your certificate</Link>}
                        {!finished && plan.modules.length > 0 && <button onClick={() => setPlacementOpen(true)} className="btn-quiet">Test out</button>}
                        {plan.modules.length > 0 && <button onClick={() => setRoleplayOpen(true)} className="btn-quiet">Roleplay simulator</button>}
                        {plan.modules.length > 0 && <button onClick={() => setAudioModule({ title: plan.title })} className="btn-quiet">Course podcast</button>}
                        <Link to={paths.book(plan.id)} className="btn-quiet"><BookOpenIcon className="h-4 w-4" />Course book</Link>
                        <button onClick={async () => {
                            try {
                                const bundle = await db.exportCourse(plan.id);
                                const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `${plan.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course'}.course.json`;
                                a.click();
                                URL.revokeObjectURL(url);
                            } catch { /* ignore */ }
                        }} className="btn-quiet">Export course</button>
                        <a href={db.scorm12PlanUrl(plan.id)} download className="btn-quiet">Export SCORM 1.2</a>
                        {owner && (
                            <Menu label={share ? 'Shared link' : 'Share link'} panelClassName="w-80">
                                <div className="space-y-3 p-2 text-sm">
                                    <p className="text-brand-text-muted">Anyone with this link can preview the course and clone it into their own library at zero AI cost.</p>
                                    {share ? (
                                        <>
                                            <div className="truncate rounded-md border border-brand-border bg-brand-surface-light px-2.5 py-1.5 font-mono text-xs">{`${window.location.origin}${paths.sharedCourse(share.token)}`}</div>
                                            <div className="flex flex-wrap gap-2">
                                                <button onClick={() => copyShareUrl(share.token)} className="btn-primary px-3 py-1.5 text-xs">Copy link</button>
                                                <Link to={paths.sharedCourse(share.token)} className="btn-quiet px-3 py-1.5 text-xs">Open preview</Link>
                                                <button disabled={shareBusy} onClick={disableShare} className="btn-quiet px-3 py-1.5 text-xs text-brand-bad">Revoke</button>
                                            </div>
                                        </>
                                    ) : (
                                        <button disabled={shareBusy} onClick={enableShare} className="btn-primary w-full py-2 text-xs">{shareBusy ? 'Creating…' : 'Create & copy share link'}</button>
                                    )}
                                </div>
                            </Menu>
                        )}
                        {owner && <button onClick={() => setInviteOpen(true)} className="btn-quiet"><UserGroupIcon className="h-4 w-4" />Invite someone</button>}
                        {owner && (
                            <Menu label={<><SettingsIcon className="h-4 w-4" />Plan settings</>} panelClassName="w-80">
                                {toggle(plan.useSources, v => onSettings({ useSources: v }), 'Check new lessons against the web', user.isAdmin ? 'Adds sources, costs a few cents more each' : 'Adds sources. Takes a little longer.')}
                                {toggle(plan.autoWrite, v => onSettings({ autoWrite: v }), 'Write one step ahead', 'Prepares the next lesson, quiz or module while you study')}
                            </Menu>
                        )}
                    </div>
                </header>
                <div role="tablist" aria-label="Show the plan as" className="mb-4 inline-flex gap-0.5 rounded-lg bg-brand-surface-light p-0.5">{tabButton('outline', 'Outline')}{tabButton('map', 'Map')}</div>
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="min-w-0">
                        <div id="plan-view" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                            {tab === 'map'
                                ? <RouteMap plan={plan} onOpen={i => { setTab('outline'); setFocus({ id: plan.modules[i].id, at: Date.now() }); }} />
                                : <div className="card p-5 sm:p-8"><ol>{plan.modules.map((m, i) => <ModuleStep key={m.id} plan={plan} module={m} index={i} focusAt={focus?.id === m.id ? focus.at : 0} onStartLesson={onStartLesson} onStartModuleQuiz={onStartModuleQuiz} onGenerateLessons={onGenerateLessons} onOpenAudio={setAudioModule} />)}</ol></div>}
                        </div>
                        {(finished || percent >= 60) && (
                            <NextPathsPanel planId={plan.id} planTitle={plan.title} autoLoad={finished} />
                        )}
                    </div>
                    <aside className="card order-first p-5 lg:sticky lg:top-0 lg:order-none" aria-label="Progress">
                        <div className="flex items-center justify-between text-sm"><span className="text-brand-text-muted">Course progress</span><span className="font-medium tabular-nums">{percent}%</span></div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-text/10" role="progressbar" aria-label="Course progress" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-brand-gold transition-all" style={{ width: `${percent}%` }} /></div>
                        <dl className="mt-5 space-y-2 text-sm">
                            <div className="flex justify-between"><dt className="text-brand-text-muted">Modules passed</dt><dd>{plan.modules.filter(m => m.quizPassed).length} of {plan.modules.length}</dd></div>
                            <div className="flex justify-between"><dt className="text-brand-text-muted">Lessons finished</dt><dd>{lessonsOf(plan).filter(l => l.completed).length}</dd></div>
                            {avg !== null && <div className="flex justify-between"><dt className="text-brand-text-muted">Quiz average</dt><dd>{avg}%</dd></div>}
                        </dl>
                        {plan.preferences && <ul className="mt-5 flex flex-wrap gap-1.5 border-t border-brand-border/60 pt-4" aria-label="Course setup">{[{ new: 'New to it', some: 'Some basics', experienced: 'Experienced' }[plan.preferences.level], `${LESSON_MINUTES[plan.preferences.minutes]} minute lessons`, plan.preferences.goal && `Goal: ${plan.preferences.goal}`, plan.material && `Built from: ${plan.material}`].filter(Boolean).map(x => <li key={String(x)} className="chip py-1">{x}</li>)}</ul>}
                    </aside>
                </div>
            </div>
        </>
    );
};
