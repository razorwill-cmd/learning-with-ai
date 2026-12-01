import { BookOpenIcon } from './icons/BookOpenIcon';
import { paths } from '../lib/paths';
import { Link } from 'react-router-dom';
import { LESSON_MINUTES } from '../lib/progress';
import React, { useEffect, useRef, useState } from 'react';
import { LearningPlan, Lesson, Module, AppUser } from '../types';
import { Menu } from './Menu';
import { RouteMap } from './RouteMap';
import { SettingsIcon } from './icons/SettingsIcon';
import { CheckIcon } from './icons/CheckIcon';
import { isUnlocked, planPercent, quizAverage, lessonsOf } from '../lib/progress';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';
import { UserGroupIcon } from './icons/UserGroupIcon';
import { XIcon } from './icons/XIcon';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';
import { scrollBehavior } from '../lib/motion';

interface LearningPlanViewProps {
  plan: LearningPlan;
  user: AppUser;
  onStartLesson: (lesson: Lesson) => void;
  onStartModuleQuiz: (module: Module) => void;
  onGenerateLessons: (module: Module) => void;
  onSettings: (settings: { useSources?: boolean; autoWrite?: boolean }) => void;
  onInviteUser: (planId: string, email: string) => Promise<{success: boolean, message: string}>;
}

const InviteModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onInvite: (email: string) => Promise<{success: boolean, message: string}>;
}> = ({ isOpen, onClose, onInvite }) => {
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setMessage('');
        setIsLoading(true);
        const result = await onInvite(email);
        if (result.success) {
            setMessage(result.message);
            setEmail('');
            setTimeout(() => {
                onClose();
                setMessage('');
            }, 2000);
        } else {
            setError(result.message);
        }
        setIsLoading(false);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
            <div role="dialog" aria-modal="true" aria-label="Invite someone" className="card w-full max-w-md shadow-float" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center p-4 border-b border-brand-border">
                    <h3 className="text-lg font-bold text-brand-text">Invite to Collaborate</h3>
                    <button onClick={onClose} className="p-2 rounded-full text-brand-text-muted hover:bg-brand-surface-light">
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>
                <form onSubmit={handleInvite} className="p-6">
                    <p className="text-sm text-brand-text-muted mb-4">
                        Enter the email address of the user you'd like to invite. They will be able to see and share progress on this plan.
                    </p>
                    {error && <p className="mb-4 notice-bad">{error}</p>}
                    {message && <p className="mb-4 notice-good">{message}</p>}

                    <div className="relative">
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="friend@example.com"
                            required
                            className="field-sm pr-14"
                        />
                        <button
                            type="submit"
                            disabled={isLoading || !email}
                            className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-brand-gold text-brand-ink disabled:opacity-40"
                        >
                            <PaperPlaneIcon className="w-4 h-4" />
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};


interface ModuleProps { plan: LearningPlan; module: Module; index: number; focusAt: number; onStartLesson: (l: Lesson) => void; onStartModuleQuiz: (m: Module) => void; onGenerateLessons: (m: Module) => void }

const ModuleStep: React.FC<ModuleProps> = ({ plan, module, index, focusAt, onStartLesson, onStartModuleQuiz, onGenerateLessons }) => {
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
                    <div className="card mt-4 p-5"><p className="text-brand-text-muted">This module is open, but its lessons haven't been written yet.</p><button className="btn-primary mt-4" onClick={() => onGenerateLessons(module)}>Write the lessons</button></div>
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

export const LearningPlanView: React.FC<LearningPlanViewProps> = ({ plan, user, onStartLesson, onStartModuleQuiz, onGenerateLessons, onInviteUser, onSettings }) => {
    const [inviteOpen, setInviteOpen] = useState(false);
    const [tab, setTabState] = useState<Tab>(savedTab);
    const setTab = (t: Tab) => { setTabState(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* private window */ } };
    const [focus, setFocus] = useState<{ id: string; at: number } | null>(null);
    const owner = user.id === plan.ownerId;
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
            <InviteModal isOpen={inviteOpen} onClose={() => setInviteOpen(false)} onInvite={email => onInviteUser(plan.id, email)} />
            <div className="page">
                <header className="mb-6 flex flex-col gap-4 pt-2 xl:flex-row xl:items-end xl:justify-between">
                    <h1 className="max-w-3xl text-3xl font-semibold leading-tight tracking-tight">{plan.title}</h1>
                    <div className="flex flex-shrink-0 flex-wrap gap-2">
                        {finished && <Link to={paths.myCertificate(plan.id)} className="btn-primary">Your certificate</Link>}
                        <Link to={paths.book(plan.id)} className="btn-quiet"><BookOpenIcon className="h-4 w-4" />Course book</Link>
                        {owner && <button onClick={() => setInviteOpen(true)} className="btn-quiet"><UserGroupIcon className="h-4 w-4" />Invite someone</button>}
                        {owner && (
                            <Menu label={<><SettingsIcon className="h-4 w-4" />Plan settings</>} panelClassName="w-80">
                                {toggle(plan.useSources, v => onSettings({ useSources: v }), 'Check new lessons against the web', user.isAdmin ? 'Adds sources, costs a few cents more each' : 'Adds sources. Takes a little longer.')}
                                {toggle(plan.autoWrite, v => onSettings({ autoWrite: v }), 'Write one step ahead', 'Prepares the next lesson, quiz or module while you study')}
                            </Menu>
                        )}
                    </div>
                </header>
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="min-w-0">
                        <div role="tablist" aria-label="Show the plan as" className="mb-4 inline-flex gap-0.5 rounded-lg bg-brand-surface-light p-0.5">{tabButton('outline', 'Outline')}{tabButton('map', 'Map')}</div>
                        <div id="plan-view" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                            {tab === 'map'
                                ? <RouteMap plan={plan} onOpen={i => { setTab('outline'); setFocus({ id: plan.modules[i].id, at: Date.now() }); }} />
                                : <div className="card p-5 sm:p-8"><ol>{plan.modules.map((m, i) => <ModuleStep key={m.id} plan={plan} module={m} index={i} focusAt={focus?.id === m.id ? focus.at : 0} onStartLesson={onStartLesson} onStartModuleQuiz={onStartModuleQuiz} onGenerateLessons={onGenerateLessons} />)}</ol></div>}
                        </div>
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
