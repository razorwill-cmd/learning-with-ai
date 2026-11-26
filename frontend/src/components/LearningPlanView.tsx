import { BookOpenIcon } from './icons/BookOpenIcon';
import { paths } from '../lib/paths';
import { Link } from 'react-router-dom';
import { LESSON_MINUTES } from '../lib/progress';
import React, { useState } from 'react';
import { LearningPlan, Lesson, Module, AppUser } from '../types';
import { FillGauge, ScoreGauge } from './Gauges';
import { CheckIcon } from './icons/CheckIcon';
import { isUnlocked, planPercent, quizAverage, lessonsOf } from '../lib/progress';
import { ChevronDownIcon } from './icons/ChevronDownIcon';
import { LockClosedIcon } from './icons/LockClosedIcon';
import { UserGroupIcon } from './icons/UserGroupIcon';
import { XIcon } from './icons/XIcon';
import { PaperPlaneIcon } from './icons/PaperPlaneIcon';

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


interface ModuleProps { plan: LearningPlan; module: Module; index: number; onStartLesson: (l: Lesson) => void; onStartModuleQuiz: (m: Module) => void; onGenerateLessons: (m: Module) => void }

const ModuleStep: React.FC<ModuleProps> = ({ plan, module, index, onStartLesson, onStartModuleQuiz, onGenerateLessons }) => {
    const unlocked = isUnlocked(plan, index);
    const current = unlocked && !module.quizPassed;
    const [open, setOpen] = useState(current);
    const lessons = module.lessons || [];
    const allDone = lessons.length > 0 && lessons.every(l => l.completed);
    const last = index === plan.modules.length - 1;

    return (
        <li className="flex gap-4 sm:gap-6">
            <div className="flex flex-col items-center">
                <span className={`grid h-10 w-10 flex-shrink-0 place-items-center rounded-full border-2 font-display font-semibold ${module.quizPassed ? 'border-brand-gold bg-brand-gold/15 text-brand-gold' : current ? 'border-brand-gold bg-brand-gold text-brand-ink' : 'border-brand-border text-brand-text-muted'}`}>
                    {module.quizPassed ? <CheckIcon className="h-5 w-5" /> : unlocked ? index + 1 : <LockClosedIcon className="h-4 w-4" />}
                </span>
                {!last && <span className={`w-0.5 flex-1 ${module.quizPassed ? 'bg-brand-gold/60' : 'bg-brand-border'}`} />}
            </div>
            <div className={`min-w-0 flex-1 pb-8 ${unlocked ? '' : 'opacity-60'}`}>
                <button className="flex w-full items-start justify-between gap-4 pt-1.5 text-left" disabled={!unlocked} aria-expanded={open} onClick={() => setOpen(!open)}>
                    <span><span className="block font-display text-xl font-semibold leading-snug">{module.title}</span><span className="mt-1 block text-brand-text-muted">{module.description}</span></span>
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
                                        <button disabled={!enabled} onClick={() => onStartLesson(lesson)} className="flex w-full items-center gap-4 p-4 text-left transition enabled:hover:bg-brand-surface-light disabled:opacity-50">
                                            <span className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-full border-2 ${lesson.completed ? 'border-brand-good text-brand-good' : 'border-brand-border'}`}>{lesson.completed && <CheckIcon className="h-3.5 w-3.5" />}</span>
                                            <span className="min-w-0 flex-1"><span className="block font-semibold">{lesson.title}</span><span className="block text-sm text-brand-text-muted">{lesson.description}</span></span>
                                            <span className="text-sm font-semibold text-brand-gold">{lesson.completed ? 'Review' : enabled ? 'Start' : ''}</span>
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

export const LearningPlanView: React.FC<LearningPlanViewProps> = ({ plan, user, onStartLesson, onStartModuleQuiz, onGenerateLessons, onInviteUser, onSettings }) => {
    const [inviteOpen, setInviteOpen] = useState(false);
    return (
        <>
            <InviteModal isOpen={inviteOpen} onClose={() => setInviteOpen(false)} onInvite={email => onInviteUser(plan.id, email)} />
            <div className="page">
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <div className="card p-5 sm:p-8"><ol>{plan.modules.map((m, i) => <ModuleStep key={m.id} plan={plan} module={m} index={i} onStartLesson={onStartLesson} onStartModuleQuiz={onStartModuleQuiz} onGenerateLessons={onGenerateLessons} />)}</ol></div>
                    <aside className="card order-first p-5 lg:sticky lg:top-0 lg:order-none lg:max-h-[calc(100dvh-100px)] lg:overflow-y-auto">
                        <p className="text-sm text-brand-text-muted">{plan.topic}</p>
                        <h1 className="mt-1 text-2xl font-medium leading-tight tracking-tight">{plan.title}</h1>
                        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-1">
                            <div className="inset-card"><p className="text-sm text-brand-text-muted">Course</p><FillGauge percent={planPercent(plan)} caption="complete" /></div>
                            {quizAverage([plan]) !== null && <div className="inset-card"><p className="text-sm text-brand-text-muted">Quiz average</p><ScoreGauge value={quizAverage([plan])} /></div>}
                        </div>
                        {plan.preferences && <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Course setup">{[{ new: 'New to it', some: 'Some basics', experienced: 'Experienced' }[plan.preferences.level], `${LESSON_MINUTES[plan.preferences.minutes]} minute lessons`, plan.preferences.goal && `Goal: ${plan.preferences.goal}`, plan.material && `Built from: ${plan.material}`].filter(Boolean).map(x => <li key={String(x)} className="chip py-1">{x}</li>)}</ul>}
                        <dl className="mt-4 space-y-2 text-sm">
                            <div className="flex justify-between"><dt className="text-brand-text-muted">Modules passed</dt><dd>{plan.modules.filter(m => m.quizPassed).length} of {plan.modules.length}</dd></div>
                            <div className="flex justify-between"><dt className="text-brand-text-muted">Lessons finished</dt><dd>{lessonsOf(plan).filter(l => l.completed).length}</dd></div>
                        </dl>
                        {user.id === plan.ownerId && <label className="mt-5 flex cursor-pointer items-start gap-3 border-t border-brand-border/60 pt-4 text-sm"><input type="checkbox" role="switch" className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" checked={plan.useSources} onChange={e => onSettings({ useSources: e.target.checked })} /><span>Check new lessons against the web<span className="block text-brand-text-muted">Adds sources, costs a few cents more each</span></span></label>}
                        {user.id === plan.ownerId && <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" role="switch" className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" checked={plan.autoWrite} onChange={e => onSettings({ autoWrite: e.target.checked })} /><span>Write one step ahead<span className="block text-brand-text-muted">Prepares the next lesson, quiz or module while you study</span></span></label>}
                        {plan.modules.length > 0 && plan.modules.every(m => m.quizPassed) && <Link to={paths.myCertificate(plan.id)} className="btn-primary mt-5 w-full">Your certificate</Link>}
                        <Link to={paths.book(plan.id)} className={`btn-quiet w-full ${plan.modules.length > 0 && plan.modules.every(m => m.quizPassed) ? 'mt-2' : 'mt-5'}`}><BookOpenIcon className="h-4 w-4" />Course book</Link>
                        {user.id === plan.ownerId && <button onClick={() => setInviteOpen(true)} className="btn-quiet mt-2 w-full"><UserGroupIcon className="h-4 w-4" />Invite someone</button>}
                    </aside>
                </div>
            </div>
        </>
    );
};
