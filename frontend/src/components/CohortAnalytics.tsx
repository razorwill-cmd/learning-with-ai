import { useMemo, useState } from 'react';
import { ChartNoAxesCombined, ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import type { AppUser } from '../types';
import type { CohortSummary, LearnerActivity } from '../services/db';
import { filterLearners, finished, learnerRows, matches, reportCsv, statusNames, step, type Learner } from '../lib/cohortAnalytics';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Progress } from './ui/progress';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';

const date = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const percent = (n: number | null) => n == null ? '—' : n + '%';
const colors = { completed: 'bg-brand-good', in_progress: 'bg-primary', overdue: 'bg-brand-bad', not_started: 'bg-muted-foreground/40' };
const statuses = Object.keys(colors) as (keyof typeof colors)[];
const pageSize = 10;

function download(rows: Learner[], activity: Map<string, LearnerActivity>) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([reportCsv(rows, activity)], { type: 'text/csv;charset=utf-8' }));
  a.download = 'cohort-learners.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function Detail({ row, stats, close }: { row: Learner; stats?: LearnerActivity; close: () => void }) {
  return <Modal label="Learner progress" onClose={close} className="max-w-2xl p-5" closeButton>
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="pr-8">
        <h3 className="text-xl font-semibold">{row.name}</h3>
        <p className="text-brand-text-muted">{row.email}</p>
      </div>
      {stats && <div className="space-y-2">
        <h4 className="font-semibold">All learning · Last 30 days</h4>
        <div className="grid grid-cols-3 gap-2 text-xs text-brand-text-muted">
          {[[stats.activeDays, 'Study days'], [stats.lessons, 'Lessons completed'],
            [stats.answers ? Math.round(100 * stats.correct / stats.answers) + '%' : '—', 'Review accuracy (' + stats.answers + (stats.answers === 1 ? ' answer)' : ' answers)')]].map(([value, label]) =>
              <div key={label} className="rounded-lg bg-primary/10 p-2"><span className="block text-lg font-semibold text-brand-text">{value}</span>{label}</div>)}
        </div>
      </div>}
      {!row.assignments.length && <p>No cohort assignments yet. Add this learner to a cohort below the report.</p>}
      {row.assignments.map(({ cohort: c, member: m }) => <article key={c.id} className="space-y-3 rounded-xl border border-brand-border bg-primary/5 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="font-semibold">{c.planTitle}</h4>
            <p className="text-xs text-brand-text-muted">{c.name} · {c.dueAt ? 'Due ' + date(c.dueAt) : 'No deadline'}</p>
          </div>
          <span className={m.status === 'overdue' ? 'text-brand-bad' : m.status === 'completed' ? 'text-brand-good' : 'text-brand-gold-text'}>{statusNames[m.status]}</span>
        </div>
        {m.percent != null && <div className="flex items-center gap-3">
          <Progress aria-label={c.name + ' progress'} value={m.percent} className="h-2 flex-1" />{percent(m.percent)}
        </div>}
        <p>{m.scormStatus ? 'SCORM · ' + m.scormStatus + (m.percent == null ? ' · Progress percentage unavailable' : '') :
          m.lessonsDone + '/' + m.lessonsTotal + ' available lessons · ' + m.quizzesPassed + '/' + m.modulesTotal + ' module quizzes passed'}
          {' · '}{m.avgScore == null ? 'No score yet' : (m.scormStatus ? 'Score ' : 'Average quiz score ') + percent(m.avgScore)}</p>
        {m.status !== 'completed' && <div className="rounded-lg bg-card p-3">
          <p className="font-medium">{step(m)}</p>
          {m.nextModule && <p className="text-xs text-brand-text-muted">Module {m.nextModule.position} of {m.modulesTotal}
            {m.nextModule.total > 0 && ' · ' + m.nextModule.done + '/' + m.nextModule.total + ' lessons complete'}</p>}
        </div>}
        <p className="text-xs text-brand-text-muted">{m.lastActivityAt ? 'Last progress saved ' + new Date(m.lastActivityAt).toLocaleString() : 'No progress recorded'}</p>
      </article>)}
      <Button className="w-full" variant="outline" onClick={close}>Back to learners</Button>
    </div>
  </Modal>;
}

function Comparison({ cohorts, select }: { cohorts: CohortSummary[]; select: (id: string) => void }) {
  return <details className="rounded-xl border border-brand-border bg-card/60 p-3">
    <summary className="cursor-pointer text-sm font-medium">Compare cohorts ({cohorts.length})</summary>
    <div className="my-3 flex flex-wrap gap-3 text-xs text-brand-text-muted">
      {statuses.map(s => <span key={s} className="flex items-center gap-1"><span className={'size-2 rounded-full ' + colors[s]} />{statusNames[s]}</span>)}
    </div>
    <div className="max-h-72 space-y-1 overflow-y-auto">
      {cohorts.map(c => {
        const counts = statuses.map(s => c.members.filter(m => m.status === s).length);
        return <button key={c.id} type="button" onClick={() => select(c.id)}
          className="grid w-full items-center gap-2 rounded-lg p-2 text-left text-sm hover:bg-primary/10 md:grid-cols-[1fr_2fr_1fr]">
          <span className="min-w-0 truncate font-medium">{c.name}</span>
          <span aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-muted">
            {statuses.map((s, i) => counts[i] > 0 && <span key={s} className={colors[s]} style={{ flex: counts[i] }} />)}
          </span>
          <span className="text-xs tabular-nums">{counts[0]}/{c.members.length} completed · {counts[2]} overdue
            <span className="sr-only"> · {counts[1]} in progress · {counts[3]} not started</span>
          </span>
        </button>;
      })}
    </div>
  </details>;
}

export function CohortAnalytics({ cohorts, users, activity, refresh, loading, updated }: {
  cohorts: CohortSummary[]; users: Pick<AppUser, 'id' | 'email' | 'name' | 'isAdmin'>[]; activity: LearnerActivity[] | null; refresh: () => void; loading: boolean; updated: number;
}) {
  const [selection, setSelection] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('priority');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [person, setPerson] = useState('');
  const byId = useMemo(() => new Map(activity?.map(u => [u.id, u])), [activity]);
  const selected = cohorts.find(c => c.id === selection);
  const rows = useMemo(() => learnerRows(users, cohorts, selected?.id), [users, cohorts, selected]);
  const visible = useMemo(() => filterLearners(rows, search, filter, sort), [rows, search, filter, sort]);
  const current = Math.max(0, Math.min(page, Math.ceil(visible.length / pageSize) - 1));
  const start = current * pageSize;
  const detail = rows.find(r => r.id === person);
  const select = (id: string) => { setSelection(id); setFilter('all'); setSearch(''); setPage(0); };
  const changeFilter = (value: string) => { setFilter(value); setPage(0); };
  const metrics = [['all', 'Learners'], ['completed', 'All complete'], ['overdue', 'Overdue'], ['retry', 'Needs retry']];
  return <section aria-label="Cohort analytics" className="card min-w-0 space-y-4 [overflow-wrap:anywhere] bg-gradient-to-br from-primary/5 via-transparent to-transparent p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><ChartNoAxesCombined className="size-5 text-brand-gold-text" />Cohort analytics</h2>
        <p className="text-xs text-brand-text-muted">{selected ? selected.planTitle : 'One row per learner across all cohorts'} · Updated {new Date(updated).toLocaleTimeString()}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={loading} onClick={refresh}><RefreshCw />Refresh report</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => download(visible, byId)} disabled={!visible.length}><Download />Export learners</Button>
      </div>
    </div>
    {!activity && <p role="alert" className="text-sm text-brand-bad">Account activity unavailable. Refresh the report to try again.</p>}
    <Dropdown aria-label="Reporting cohort" className="field max-w-full sm:max-w-sm" value={selected?.id || 'all'} onChange={e => select(e.target.value === 'all' ? '' : e.target.value)}>
      <option value="all">All cohorts</option>
      {cohorts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </Dropdown>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {metrics.map(([key, label]) => <button type="button" key={key} aria-pressed={filter === key} onClick={() => changeFilter(filter === key ? 'all' : key)}
        className="rounded-xl border border-brand-border bg-card/70 p-3 text-left hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10">
        <span className="block text-xs text-brand-text-muted">{label}</span>
        <span className={'text-2xl font-semibold tabular-nums ' + (key === 'overdue' ? 'text-brand-bad' : key === 'completed' ? 'text-brand-good' : '')}>{rows.filter(r => matches(r, key)).length}</span>
      </button>)}
    </div>
    {cohorts.length > 0 && <Comparison cohorts={cohorts} select={select} />}
    <div className="grid min-w-0 gap-2 md:grid-cols-[1fr_auto_auto]">
      <div className="relative min-w-0">
        <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-brand-text-muted" />
        <Input type="search" className="pl-9" aria-label="Search learners" placeholder="Search name or email" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} />
      </div>
      <Dropdown aria-label="Learner status" className="field" value={filter} onChange={e => changeFilter(e.target.value)}>
        <option value="all">All statuses</option><option value="completed">All complete</option>
        <option value="in_progress">In progress</option><option value="not_started">Not started</option>
        <option value="overdue">Overdue</option><option value="retry">Needs retry</option>
        {!selected && <option value="unassigned">Unassigned</option>}
      </Dropdown>
      <Dropdown aria-label="Sort learners" className="field" value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}>
        <option value="priority">Overdue first</option><option value="name">Name A–Z</option>
        <option value="recent">Recent progress</option><option value="score">Lowest score</option>
      </Dropdown>
    </div>
    <div className="divide-y divide-brand-border overflow-hidden rounded-xl border border-brand-border bg-card/80">
      <div className="hidden grid-cols-[1.3fr_1.5fr_.9fr_.7fr_1fr_1rem] gap-4 bg-primary/5 p-3 text-xs text-brand-text-muted lg:grid">
        <span>Learner</span><span>Next step</span><span>Assignments done</span><span>Avg. score</span><span>Last progress</span>
      </div>
      {visible.slice(start, start + pageSize).map(r => {
        const stats = byId.get(r.id);
        const assignment = r.assignments[0];
        const first = assignment?.member;
        const progress = first?.percent != null ? percent(first.percent) : '';
        const label = !first ? 'Unassigned' : finished(r) ? 'Completed' : r.overdue ? r.overdue + ' overdue' : r.retries ? 'Needs retry' : statusNames[first.status];
        return <button type="button" key={r.id} aria-label={'View progress for ' + r.name + ' (' + r.email + ') · ' + label + ' · ' + r.completed + ' of ' + r.assignments.length + ' assignments done'} onClick={() => setPerson(r.id)}
          className="grid w-full min-w-0 grid-cols-2 items-center gap-2 p-3 text-left text-sm hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:grid-cols-[1.3fr_1.5fr_.9fr_.7fr_1fr_1rem] lg:gap-4">
          <span className="col-span-2 min-w-0 lg:col-span-1"><span className="block truncate font-medium">{r.name}</span><span className="block truncate text-xs text-brand-text-muted">{r.email}</span>
            {stats && <span className="block text-xs text-brand-text-muted">{stats.activeDays} study {stats.activeDays === 1 ? 'day' : 'days'} · {stats.lessons} {stats.lessons === 1 ? 'lesson' : 'lessons'} in 30 days</span>}</span>
          <span className="col-span-2 min-w-0 lg:col-span-1">
            <span className={'text-xs font-medium ' + (r.overdue ? 'text-brand-bad' : finished(r) ? 'text-brand-good' : 'text-brand-gold-text')}>{label}</span>
            {first && !finished(r) && <>
              <span className="block truncate">{step(first)}</span>
              <span className="block truncate text-xs text-brand-text-muted">{progress && progress + ' · '}{assignment.cohort.name}</span>
            </>}
          </span>
          <span className="text-xs tabular-nums">{first ? <>{r.completed}/{r.assignments.length} done
            <span className="mt-1 block h-1.5 rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: (100 * r.completed / r.assignments.length) + '%' }} /></span></> : 'No assignments'}</span>
          <span className="tabular-nums"><span className="text-xs text-brand-text-muted lg:hidden">Avg. score </span>{percent(r.score)}</span>
          <span className="text-xs text-brand-text-muted"><span className="lg:hidden">Last progress </span>{r.latest ? date(r.latest) : '—'}</span>
          <ChevronRight className="size-4 justify-self-end text-brand-text-muted" />
        </button>;
      })}
      {!visible.length && <p className="p-5 text-sm">{rows.length ? 'No learners match these filters.' : 'No learners in this selection.'}</p>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-text-muted">
      <span role="status">{visible.length ? (start + 1) + '–' + Math.min(start + pageSize, visible.length) + ' of ' : ''}{visible.length} {visible.length === 1 ? 'learner' : 'learners'}</span>
      {visible.length > pageSize && <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={!current} onClick={() => setPage(current - 1)}>Previous</Button>
        <Button variant="outline" size="sm" disabled={start + pageSize >= visible.length} onClick={() => setPage(current + 1)}>Next</Button>
      </div>}
      {(search || filter !== 'all' || selected) && <Button size="sm" variant="ghost" onClick={() => select('')}>Clear filters</Button>}
    </div>
    <p className="text-xs leading-relaxed text-brand-text-muted">Select a learner for course details. Study days and lessons cover the whole account. Scores average graded assignments by course. Last progress includes lesson completions, quiz attempts and SCORM saves. A learner can be overdue and need a retry.</p>
    {detail && <Detail row={detail} stats={byId.get(detail.id)} close={() => setPerson('')} />}
  </section>;
}
