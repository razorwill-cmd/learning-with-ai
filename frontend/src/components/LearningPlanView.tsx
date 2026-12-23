import { BookOpenIcon } from './icons/BookOpenIcon';
import { Badge } from '@/src/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/src/components/ui/tabs';
import { Switch } from '@/src/components/ui/switch';
import { paths } from '../lib/paths';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Award, Clock3, Layers, List, Network, Map as MapIcon, Search, ArrowDownToLine, X, SlidersHorizontal } from 'lucide-react';
import { CourseOutline, CourseProgress } from './CourseOutline';
import { CourseArtwork } from './CourseArtwork';
import './course.css';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { LearningPlan, Lesson, Module, AppUser } from '../types';
import { Menu } from './Menu';
import { SettingsIcon } from './icons/SettingsIcon';
import { isUnlocked, LESSON_MINUTES, planPercent, quizReady } from '../lib/progress';
import { UserGroupIcon } from './icons/UserGroupIcon';
import * as db from '../services/db';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Input } from './ui/input';

const RouteMap = React.lazy(() => import('./RouteMap').then(m => ({ default: m.RouteMap })));
const InviteDialog = React.lazy(() => import('./InviteDialog').then(m => ({ default: m.InviteDialog })));
const PlacementModal = React.lazy(() => import('./PlacementModal').then(m => ({ default: m.PlacementModal })));
const NextPathsPanel = React.lazy(() => import('./NextPathsPanel').then(m => ({ default: m.NextPathsPanel })));
const RoleplayModal = React.lazy(() => import('./RoleplayModal').then(m => ({ default: m.RoleplayModal })));
const AudioOverviewModal = React.lazy(() => import('./AudioOverviewModal').then(m => ({ default: m.AudioOverviewModal })));

interface LearningPlanViewProps {
  plan: LearningPlan;
  user: AppUser;
  onStartLesson: (lesson: Lesson) => void;
  onStartModuleQuiz: (module: Module) => void;
  onGenerateLessons: (module: Module) => void;
  onSettings: (settings: { useSources?: boolean; autoWrite?: boolean }) => void;
  onRefresh?: () => void;
}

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
    const [params, setParams] = useSearchParams();
    const view = params.get('view');
    const tab = view === 'map' || view === 'outline' ? view : savedTab();
    const moduleId = params.get('module');
    const setTab = (t: Tab, id?: string) => {
        const nextParams = new URLSearchParams(params);
        nextParams.set('view', t);
        if (id) nextParams.set('module', id);
        else nextParams.delete('module');
        setParams(nextParams, { replace: true });
        try { localStorage.setItem(TAB_KEY, t); } catch { /* private window */ }
    };
    const [focus, setFocus] = useState<{ id: string; at: number } | null>(null);
    useEffect(() => {
        if (tab === 'outline' && moduleId) {
            setQuery('');
            setRemaining(false);
            setFocus({ id: moduleId, at: Date.now() });
        }
    }, [tab, moduleId]);
    const owner = user.id === plan.ownerId;
    useEffect(() => {
        setShare(null);
        if (!owner) return;
        let alive = true;
        db.getCourseShare(plan.id).then(r => { if (alive) setShare(r.share); }).catch(() => undefined);
        return () => { alive = false; };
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
    // The one next step: the current module's next lesson, its quiz once every lesson is done, or writing its lessons.
    const current = plan.modules.findIndex((m, i) => isUnlocked(plan, i) && !m.quizPassed);
    const next = (() => {
        const m = plan.modules[current];
        if (finished || !m) return null;
        const ls = m.lessons || [];
        const todo = ls.find(l => !l.completed);
        if (todo) return { button: ls.some(l => l.completed) ? 'Continue' : 'Start', what: todo.title, run: () => onStartLesson(todo) };
        if (quizReady(m)) return { button: 'Take the quiz', what: `the quiz on ${m.title}`, run: () => onStartModuleQuiz(m) };
        return { button: 'Write the lessons', what: `writing ${m.title}`, run: () => onGenerateLessons(m) };
    })();
    const [query, setQuery] = useState('');
    const [remaining, setRemaining] = useState(false);
    const clear = () => { setQuery(''); setRemaining(false); setFocus(null); };
    const jump = (i: number) => {
        setQuery('');
        setRemaining(false);
        const id = plan.modules[i].id;
        if (tab === 'outline' && moduleId === id) setFocus({ id, at: Date.now() });
        else setTab('outline', id);
    };
    // Choosing a tab yourself drops any module the map asked to show, so switching back doesn't scroll again.
    const choose = (t: Tab) => { setTab(t); setFocus(null); };
    // Tabs (shadcn): one tab stop (the open one); the arrow keys switch and move the focus.
    const tabButton = (t: Tab, label: string) => <TabsTrigger value={t} id={`tab-${t}`} aria-controls="plan-view" className="gap-2">{t === 'outline' ? <List className="size-4" /> : <MapIcon className="size-4" />}{label}</TabsTrigger>;
    const toggle = (checked: boolean, onChange: (v: boolean) => void, title: string, hint: string) => (
        <label className="flex cursor-pointer items-start gap-3 rounded-md p-2 text-sm hover:bg-accent"><Switch className="mt-0.5" checked={checked} onCheckedChange={onChange} /><span>{title}<span className="block text-brand-text-muted">{hint}</span></span></label>
    );

    return (
        <>
            {inviteOpen && <Suspense fallback={null}><InviteDialog planId={plan.id} onClose={closeInvite} /></Suspense>}
            {placementOpen && <Suspense fallback={null}><PlacementModal planId={plan.id} planTitle={plan.title} onClose={() => setPlacementOpen(false)} onComplete={() => onRefresh?.()} /></Suspense>}
            {roleplayOpen && <Suspense fallback={null}><RoleplayModal planId={plan.id} planTitle={plan.title} onClose={() => setRoleplayOpen(false)} /></Suspense>}
            {audioModule && <Suspense fallback={null}><AudioOverviewModal planId={plan.id} moduleId={audioModule.id} moduleTitle={audioModule.title} onClose={() => setAudioModule(null)} /></Suspense>}
            <div className="page course-page">
                <header className="card page-banner course-overview-hero">
                    <CourseArtwork />
                    <div className="course-intro">
                        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-brand-text-muted">
                            <span className="course-kicker flex items-center gap-2 text-brand-gold-text"><Layers className="size-4" />Course overview</span>
                            {plan.preferences && <>
                                <span>{{ new: 'New to it', some: 'Some basics', experienced: 'Experienced' }[plan.preferences.level]}</span>
                                <span className="flex items-center gap-1.5"><Clock3 className="size-3.5" />{LESSON_MINUTES[plan.preferences.minutes]}-minute lessons</span>
                            </>}
                        </div>
                        <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{plan.title}</h1>
                        <div className="course-next mt-4 flex flex-wrap items-center gap-3">
                            <p className="min-w-0 text-sm text-brand-text-muted">
                                {finished ? 'Finished: every module passed.' : <>
                                    {percent}% done{current >= 0 && ` · Module ${current + 1} of ${plan.modules.length}`}
                                    {next && <><span className="course-dot"> · </span><span className="course-next-title">Next: {next.what}</span></>}
                                </>}
                            </p>
                            {next && <Button onClick={next.run} className="h-10 gap-3 px-5">{next.button}<ArrowRight /></Button>}
                            {finished && <Button asChild><Link to={paths.myCertificate(plan.id)}><Award />Your certificate</Link></Button>}
                        </div>
                    </div>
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
                                className={`card course-cohort flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                                    overdue
                                        ? 'border-brand-bad/45 bg-brand-bad/[0.04]'
                                        : finished
                                            ? 'border-brand-good/40 bg-brand-good/[0.04]'
                                            : 'border-brand-gold/40 bg-brand-gold/[0.04]'
                                }`}
                            >
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <Badge variant="default" className="gap-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider">
                                        <UserGroupIcon className="h-3 w-3" />
                                        Cohort
                                    </Badge>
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
                    <div className="course-tools flex flex-wrap items-center gap-2" role="group" aria-label="Course tools">
                        <Button asChild variant="outline"><Link to={paths.book(plan.id)} aria-label="Course book"><BookOpenIcon className="h-4 w-4" /><span className="hidden sm:inline">Course book</span></Link></Button>
                        {owner && (
                            <Menu label={share ? 'Shared link' : 'Share link'} panelClassName="w-80">
                                <div className="space-y-3 p-2 text-sm">
                                    <p className="text-brand-text-muted">Anyone with this link can preview the course and clone it into their own library at zero AI cost.</p>
                                    {share ? (
                                        <>
                                            <div className="truncate rounded-md border border-brand-border bg-brand-surface-light px-2.5 py-1.5 font-mono text-xs">{`${window.location.origin}${paths.sharedCourse(share.token)}`}</div>
                                            <div className="flex flex-wrap gap-2">
                                                <Button className="px-3 py-1.5 text-xs" onClick={() => copyShareUrl(share.token)}>Copy link</Button>
                                                <Button asChild variant="outline" className="px-3 py-1.5 text-xs"><Link to={paths.sharedCourse(share.token)}>Open preview</Link></Button>
                                                <Button variant="outline" className="px-3 py-1.5 text-xs text-brand-bad" disabled={shareBusy} onClick={disableShare}>Revoke</Button>
                                            </div>
                                        </>
                                    ) : (
                                        <Button className="w-full py-2 text-xs" disabled={shareBusy} onClick={enableShare}>{shareBusy ? <span className="shimmer">Creating…</span> : 'Create & copy share link'}</Button>
                                    )}
                                </div>
                            </Menu>
                        )}
                        {owner && <Button variant="outline" aria-label="Invite someone" onClick={() => setInviteOpen(true)}><UserGroupIcon className="h-4 w-4" /><span className="hidden sm:inline">Invite someone</span></Button>}
                        {owner && (
                            <Menu ariaLabel="Plan settings" label={<><SettingsIcon className="h-4 w-4" /><span className="hidden sm:inline">Plan settings</span></>} panelClassName="w-80">
                                {toggle(plan.useSources, v => onSettings({ useSources: v }), 'Check new lessons against the web', user.isAdmin ? 'Adds sources, costs a few cents more each' : 'Adds sources. Takes a little longer.')}
                                {toggle(plan.autoWrite, v => onSettings({ autoWrite: v }), 'Write one step ahead', 'Prepares the upcoming quiz or next module outline while you study')}
                            </Menu>
                        )}
                        <Menu label="More" panelClassName="w-56">
                            {plan.modules.length > 0 && <button type="button" className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setAudioModule({ title: plan.title })}>Course podcast</button>}
                            {plan.modules.length > 0 && <button type="button" className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setRoleplayOpen(true)}>Roleplay simulator</button>}
                            {!finished && plan.modules.length > 0 && <button type="button" className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => setPlacementOpen(true)}>Test out of modules</button>}
                            <button type="button" className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={async () => {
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
                        }}>Export course</button>
                            <a className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent" href={db.scorm12PlanUrl(plan.id)} download>Export SCORM 1.2</a>
                        </Menu>
                    </div>
                </header>
                <div className="course-layout mt-5">
                    <CourseProgress plan={plan} percent={percent} current={current} jump={jump} />
                    <div className="min-w-0">
                        <div className="course-toolbar mb-4 flex flex-wrap items-center gap-2">
                            <Tabs value={tab} onValueChange={v => choose(v as Tab)}>
                                <TabsList aria-label="Show the plan as" className="h-auto flex-wrap justify-start">{tabButton('outline', 'Outline')}{tabButton('map', 'Map')}</TabsList>
                            </Tabs>
                            {tab === 'map' && <Button asChild size="sm" variant="outline" className="ml-auto">
                                <Link to={paths.courseKnowledge(plan.id)}><Network />Knowledge map</Link>
                            </Button>}
                            {tab === 'outline' && <>
                                {current >= 0 && <Button variant="ghost" size="sm" className="ml-auto gap-1.5 text-brand-gold-text"
                                    onClick={() => jump(current)}><ArrowDownToLine />Current module</Button>}
                                <div className="course-search relative">
                                    <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-brand-text-muted" />
                                    <Input type="search" value={query} onChange={e => { setFocus(null); setQuery(e.target.value); }}
                                        placeholder="Find module or lesson" aria-label="Search course outline"
                                        className="pl-9 pr-8 text-sm [&::-webkit-search-cancel-button]:hidden" />
                                    {query && <button type="button" className="absolute right-1 top-1 grid size-7 place-items-center rounded-lg hover:bg-accent"
                                        aria-label="Clear outline search" onClick={() => setQuery('')}><X className="size-4" /></button>}
                                </div>
                                <Button type="button" variant="outline" aria-pressed={remaining} className="course-filter px-3 text-xs"
                                    onClick={() => { setFocus(null); setRemaining(v => !v); }}><SlidersHorizontal />Remaining</Button>
                            </>}
                        </div>
                        <div id="plan-view" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                            {tab === 'map'
                                ? <Suspense fallback={<div className="card h-64" />}><RouteMap plan={plan} targetId={moduleId} onOpen={jump} /></Suspense>
                                : <CourseOutline {...{ plan, current, focus, query, remaining, clear, onStartLesson, onStartModuleQuiz, onGenerateLessons }} onOpenAudio={setAudioModule} />}
                        </div>
                        {(finished || percent >= 60) && (
                            <Suspense fallback={null}><NextPathsPanel planId={plan.id} planTitle={plan.title} autoLoad={finished} /></Suspense>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};
