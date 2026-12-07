import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { AppUser, ForumPost } from '../types';
import * as db from '../services/db';
import { TrashIcon } from './icons/TrashIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { Avatar } from './Avatar';
import { AiKeyPanel } from './AiKeyPanel';
import { AiUsagePanel } from './AiUsagePanel';
import { useConfirm } from './Confirm';
import { InvitesPanel } from './InvitesPanel';
import { HelpDeskPanel } from './HelpDesk';
import { CohortsPanel } from './CohortsPanel';
import { GradebookPanel } from './GradebookPanel';
import { BrandingPanel } from './BrandingPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { notify } from './Toast';
import { paths } from '../lib/paths';
import { lessonsOf, planPercent, shortTitle } from '../lib/progress';

interface AdminViewProps {
  user: AppUser;
  onBack: () => void;
  onKeyChange?: (status: db.AiStatus) => void;
}

type AdminTab = 'ai' | 'users' | 'cohorts' | 'gradebook' | 'branding' | 'content';

const csvCell = (val: string | number | boolean | undefined) => {
  const s = String(val ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const AdminView: React.FC<AdminViewProps> = ({ user, onBack, onKeyChange }) => {
  const confirm = useConfirm();
  const [tab, setTab] = useState<AdminTab>('ai');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [plans, setPlans] = useState<db.AdminPlan[]>([]);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [helpReports, setHelpReports] = useState<db.HelpReport[]>([]);
  const [jobs, setJobs] = useState<db.Job[]>([]);
  const [aiStatus, setAiStatus] = useState<db.AiStatus | null>(null);
  const [voiceCount, setVoiceCount] = useState<number>(0);
  const [liveChat, setLiveChat] = useState(false);
  const [learnerConvos, setLearnerConvos] = useState<boolean | null>(null);
  const [savingConvos, setSavingConvos] = useState(false);
  useEffect(() => { db.getAdminFeatures().then(f => setLearnerConvos(f.learnerConversations)).catch(() => undefined); }, []);
  const toggleLearnerConvos = async () => {
    setSavingConvos(true);
    try {
      const res = await db.setLearnerConversations(!learnerConvos);
      setLearnerConvos(res.learnerConversations);
      notify(res.learnerConversations ? 'Learners can start conversations.' : 'Only teachers can start conversations now.');
    } catch (error: any) {
      notify(error?.message || 'Could not update setting.');
    } finally {
      setSavingConvos(false);
    }
  };
  const [savingChat, setSavingChat] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Table search & filters
  const [userQuery, setUserQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'learner'>('all');
  const [planQuery, setPlanQuery] = useState('');
  const [postQuery, setPostQuery] = useState('');

  const fetchData = useCallback(async (quiet = false) => {
    if (!quiet) setIsLoading(true);
    try {
      const [fetchedUsers, fetchedPlans, fetchedPosts, features, ai, voicesRes, reports, fetchedJobs] = await Promise.all([
        db.getAllUsers(),
        db.getAllPlans(),
        db.getForumPosts(),
        db.getFeatures().catch(() => ({ liveChat: false })),
        db.getAiStatus().catch(() => null),
        db.getVoices().catch(() => ({ voices: [] })),
        db.getAllHelpReports().catch(() => []),
        db.getJobs().catch(() => []),
      ]);
      setUsers(fetchedUsers);
      setPlans(fetchedPlans);
      setPosts(fetchedPosts.sort((a, b) => b.createdAt - a.createdAt));
      setLiveChat(Boolean(features.liveChat));
      setAiStatus(ai);
      setVoiceCount(voicesRes.voices?.length || 0);
      setHelpReports(reports);
      setJobs(fetchedJobs);
    } catch (error) {
      console.error('Failed to fetch admin data:', error);
      notify('Could not load admin data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleDeleteUser = async (userId: string, name: string) => {
    if (await confirm({ title: `Delete “${name}”?`, body: 'Their account, plans, notes and posts are deleted for good. This can’t be undone.', action: 'Delete user', danger: true })) {
      try { await db.deleteUser(userId); notify(`Deleted ${name}.`); } catch (error: any) { notify(error?.message || 'That could not be deleted.'); }
      fetchData(true);
    }
  };

  const handleDeletePlan = async (planId: string, name: string) => {
    if (await confirm({ title: `Delete “${name}”?`, body: 'Its lessons, quizzes and everyone’s progress on it are deleted for good. This can’t be undone.', action: 'Delete plan', danger: true })) {
      try { await db.deletePlan(planId); notify('Course deleted.'); } catch (error: any) { notify(error?.message || 'That could not be deleted.'); }
      fetchData(true);
    }
  };

  const handleDeletePost = async (postId: string, name: string) => {
    if (await confirm({ title: `Delete “${name}”?`, body: 'The post and all its comments are deleted for good. This can’t be undone.', action: 'Delete post', danger: true })) {
      try { await db.deletePostAndComments(postId); notify('Post deleted.'); } catch (error: any) { notify(error?.message || 'That could not be deleted.'); }
      fetchData(true);
    }
  };

  const handleToggleAdmin = async (target: AppUser) => {
    if (target.id === user.id) return;
    const nextAdmin = !target.isAdmin;
    const ok = await confirm({
      title: nextAdmin ? `Make “${target.name}” an admin?` : `Remove admin privileges from “${target.name}”?`,
      body: nextAdmin
        ? 'They will be able to manage AI settings, users, cohorts, branding, and content across this server.'
        : 'They will keep their account and courses, but will no longer have access to the Admin Console.',
      action: nextAdmin ? 'Make admin' : 'Remove admin',
      danger: !nextAdmin,
    });
    if (!ok) return;
    try {
      await db.setUserAdmin(target.id, nextAdmin);
      setUsers(prev => prev.map(u => (u.id === target.id ? { ...u, isAdmin: nextAdmin } : u)));
      notify(nextAdmin ? `${target.name} is now an admin.` : `Removed admin privileges from ${target.name}.`);
    } catch (error: any) {
      notify(error?.message || 'Could not update admin role.');
    }
  };

  const handleResetLink = async (userId: string, name: string) => {
    try {
      const { code } = await db.createResetLink(userId);
      const url = `${window.location.origin}${paths.resetPassword(code)}`;
      await navigator.clipboard.writeText(url).catch(() => undefined);
      notify(`Reset link for ${name} copied (valid 24 hours).`);
    } catch (error: any) {
      notify(error?.message || 'Could not create reset link.');
    }
  };

  const toggleLiveChat = async () => {
    setSavingChat(true);
    try {
      const res = await db.setLiveChatEnabled(!liveChat);
      setLiveChat(res.liveChat);
      window.dispatchEvent(new Event('lwa:features-changed'));
      notify(res.liveChat ? 'Live Meet & Chat enabled.' : 'Live Meet & Chat disabled.');
    } catch (error: any) {
      notify(error?.message || 'Could not update setting.');
    } finally {
      setSavingChat(false);
    }
  };

  const handleDismissJob = async (jobId: string) => {
    try {
      await db.dismissJob(jobId);
      setJobs(prev => prev.filter(j => j.id !== jobId));
    } catch {
      notify('Could not dismiss job.');
    }
  };

  // Precomputed maps & server KPIs
  const userMap = useMemo(() => new Map(users.map(u => [u.id, u])), [users]);
  const planCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of plans) map.set(p.ownerId, (map.get(p.ownerId) || 0) + 1);
    return map;
  }, [plans]);

  const planStats = (p: db.AdminPlan) => {
    const modCount = p.moduleCount ?? p.modules.length;
    const lesCount = p.lessonCount ?? lessonsOf(p).length;
    const pct =
      typeof p.lessonCount === 'number'
        ? p.lessonCount > 0
          ? Math.round(((p.completedCount || 0) / p.lessonCount) * 100)
          : 0
        : planPercent(p);
    return { modCount, lesCount, pct };
  };

  const kpis = useMemo(() => {
    const admins = users.filter(u => u.isAdmin).length;
    const totalLessons = plans.reduce((sum, p) => sum + planStats(p).lesCount, 0);
    const avgPct = plans.length
      ? Math.round(plans.reduce((sum, p) => sum + planStats(p).pct, 0) / plans.length)
      : 0;
    const totalComments = posts.reduce((sum, p) => sum + (p.commentCount || 0), 0);
    const openReports = helpReports.filter(r => r.status !== 'done').length;
    const unreadReports = helpReports.filter(r => r.unread).length;
    const runningJobs = jobs.filter(j => j.status === 'running').length;
    return { admins, learners: users.length - admins, totalLessons, avgPct, totalComments, openReports, unreadReports, runningJobs };
  }, [users, plans, posts, helpReports, jobs]);

  const exportUsersCsv = () => {
    const header = ['Name', 'Username', 'Email', 'Role', 'Courses'];
    const rows = users.map(u => [
      u.name,
      u.username || '',
      u.email,
      u.isAdmin ? 'Admin' : 'Learner',
      planCountByUser.get(u.id) || 0,
    ]);
    const csv = [header, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported ${users.length} users to CSV.`);
  };

  // Filtered table datasets
  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return users.filter(u => {
      if (roleFilter === 'admin' && !u.isAdmin) return false;
      if (roleFilter === 'learner' && u.isAdmin) return false;
      if (q) {
        const hay = `${u.name} ${u.username || ''} ${u.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userQuery, roleFilter]);

  const filteredPlans = useMemo(() => {
    const q = planQuery.trim().toLowerCase();
    if (!q) return plans;
    return plans.filter(p => {
      const owner = userMap.get(p.ownerId);
      const hay = `${p.title} ${owner?.name || ''} ${owner?.username || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [plans, planQuery, userMap]);

  const filteredPosts = useMemo(() => {
    const q = postQuery.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(p => {
      const author = userMap.get(p.userId);
      const hay = `${p.title} ${author?.name || ''} ${author?.username || ''} ${p.userName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [posts, postQuery, userMap]);

  return (
    <div className="page space-y-6">
      <PageHeader
        title="Admin Console"
        intro="Monitor server health, AI providers, updates, users, cohorts, white-label branding, and community content."
        onBack={onBack}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { fetchData(true); notify('Admin dashboard refreshed.'); }}
            className="btn-quiet px-3 py-1.5 text-xs"
          >
            Refresh
          </button>
          {users.length > 0 && (
            <button type="button" onClick={exportUsersCsv} className="btn-quiet px-3 py-1.5 text-xs">
              <DownloadIcon className="h-3.5 w-3.5" />
              Export users CSV
            </button>
          )}
        </div>
      </PageHeader>

      {/* 4-Stat Executive Server Summary Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4">
          <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Users</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{isLoading ? '—' : users.length}</dd>
          <p className="mt-0.5 text-xs text-brand-text-muted">
            {isLoading ? 'Loading…' : `${kpis.admins} admin · ${kpis.learners} ${kpis.learners === 1 ? 'learner' : 'learners'}`}
          </p>
        </div>

        <div className="card p-4">
          <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Courses</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{isLoading ? '—' : plans.length}</dd>
          <p className="mt-0.5 text-xs text-brand-text-muted">
            {isLoading ? 'Loading…' : `${kpis.totalLessons} lessons · ${kpis.avgPct}% avg progress`}
          </p>
        </div>

        <div className="card p-4">
          <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">Community &amp; Help</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{isLoading ? '—' : posts.length}</dd>
          <p className="mt-0.5 text-xs text-brand-text-muted">
            {isLoading
              ? 'Loading…'
              : `${kpis.totalComments} replies · ${kpis.openReports} open ${kpis.openReports === 1 ? 'ticket' : 'tickets'}`}
          </p>
        </div>

        <div className="card p-4">
          <dt className="text-[11px] font-medium uppercase tracking-wider text-brand-text-muted">System status</dt>
          <dd className="mt-1 flex items-center gap-2 text-lg font-semibold">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                aiStatus?.configured ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              aria-hidden="true"
            />
            <span>{aiStatus?.configured ? 'Operational' : 'Needs AI key'}</span>
          </dd>
          <p className="mt-0.5 text-xs text-brand-text-muted">
            Chat {liveChat ? 'On' : 'Off'} · {voiceCount > 0 ? `${voiceCount} TTS voices` : 'Browser TTS'}
          </p>
        </div>
      </dl>

      {/* Clean Tab Bar */}
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-brand-surface-light p-0.5" role="tablist" aria-label="Admin sections">
        {([
          ['ai', `AI & System${kpis.runningJobs > 0 ? ` (${kpis.runningJobs})` : ''}`],
          ['users', `Users & Invites (${users.length})`],
          ['cohorts', 'Cohorts'],
          ['gradebook', 'Gradebook & LMS'],
          ['branding', 'Branding & Features'],
          ['content', `Content & Help Desk${kpis.openReports > 0 ? ` (${kpis.openReports})` : ''}`],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-md px-3.5 py-1.5 text-sm transition ${
              tab === id
                ? 'border border-brand-border bg-brand-surface font-semibold text-brand-text shadow-sm'
                : 'border border-transparent text-brand-text-muted hover:text-brand-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: AI, System Health & Updates */}
      {tab === 'ai' && (
        <div className="space-y-4">
          {/* Live System Health & Background Jobs */}
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Panel title="System health" intro="Real-time status of your AI engine, neural TTS server, and community features.">
              <dl className="space-y-2 text-sm">
                <div className="row">
                  <dt>AI Provider</dt>
                  <dd className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${aiStatus?.configured ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                      {aiStatus?.configured ? (aiStatus.provider || 'Configured') : 'Not configured'}
                    </span>
                  </dd>
                </div>
                <div className="row">
                  <dt>Models</dt>
                  <dd className="truncate font-mono text-xs text-brand-text-muted">
                    {aiStatus?.modelMain || 'Default'} / {aiStatus?.modelFast || 'Fast'}
                  </dd>
                </div>
                <div className="row">
                  <dt>Neural TTS &amp; Podcasts</dt>
                  <dd className="chip">{voiceCount > 0 ? `${voiceCount} neural voices ready` : 'Browser fallback'}</dd>
                </div>
                <div className="row">
                  <dt>Live Chat &amp; DMs</dt>
                  <dd>
                    <button
                      type="button"
                      onClick={toggleLiveChat}
                      disabled={savingChat}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
                        liveChat
                          ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                          : 'bg-brand-text/10 text-brand-text-muted hover:text-brand-text'
                      }`}
                    >
                      {savingChat ? 'Saving…' : liveChat ? 'Enabled' : 'Disabled'}
                    </button>
                  </dd>
                </div>
              </dl>
            </Panel>

            <Panel title={`Background AI jobs (${jobs.length})`} intro="Live course, lesson, and quiz generation tasks on your account.">
              {jobs.length === 0 ? (
                <p className="text-sm text-brand-text-muted">No active or recent AI generation jobs.</p>
              ) : (
                <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {jobs.slice(0, 8).map(j => (
                    <li key={j.id} className="row gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-brand-text">{j.title || j.kind}</p>
                        <p className="truncate text-xs text-brand-text-muted">
                          {j.error ? j.error : `Type: ${j.kind}`}
                        </p>
                      </div>
                      <span
                        className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                          j.status === 'running'
                            ? 'bg-sky-500/15 text-sky-400'
                            : j.status === 'done'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-red-500/15 text-red-400'
                        }`}
                      >
                        {j.status}
                      </span>
                      {j.status !== 'running' && (
                        <button
                          type="button"
                          onClick={() => handleDismissJob(j.id)}
                          className="text-xs text-brand-text-muted hover:text-brand-text"
                          title="Dismiss"
                        >
                          ×
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <UpdatesPanel />
          <AiKeyPanel
            onChange={status => {
              setAiStatus(status);
              onKeyChange?.(status);
            }}
          />
          <AiUsagePanel />
        </div>
      )}

      {/* Tab 2: Users & Invites */}
      {tab === 'users' && (
        <div className="space-y-4">
          <InvitesPanel />
          {isLoading ? (
            <LoadingSpinner />
          ) : (
            <Panel title={`Users (${filteredUsers.length} of ${users.length})`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-full border border-brand-border bg-brand-surface-light p-0.5 text-xs">
                  {([
                    ['all', `All (${users.length})`],
                    ['admin', `Admins (${kpis.admins})`],
                    ['learner', `Learners (${kpis.learners})`],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRoleFilter(key)}
                      className={`rounded-full px-3 py-1 font-medium transition ${
                        roleFilter === key
                          ? 'bg-brand-gold text-brand-ink shadow-sm'
                          : 'text-brand-text-muted hover:text-brand-text'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <input
                  type="search"
                  value={userQuery}
                  onChange={e => setUserQuery(e.target.value)}
                  placeholder="Search name, @username, or email…"
                  className="field-sm w-full py-1.5 text-xs sm:w-64"
                />
              </div>

              <div className="relative max-h-[55vh] overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wider text-brand-text-muted">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">Member</th>
                      <th scope="col" className="px-3 py-2 font-medium">Username</th>
                      <th scope="col" className="px-3 py-2 font-medium">Email</th>
                      <th scope="col" className="px-3 py-2 font-medium">Courses</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map(u => {
                      const count = planCountByUser.get(u.id) || 0;
                      return (
                        <tr key={u.id} className="border-t border-brand-border/70">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <Avatar avatar={u.avatar} className="h-7 w-7 flex-shrink-0 rounded-full" />
                              <span className="font-medium text-brand-text">{u.name}</span>
                              {u.isAdmin && <span className="chip text-[10px] font-semibold">Admin</span>}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-brand-text-muted">{u.username ? `@${u.username}` : '—'}</td>
                          <td className="px-3 py-2.5 text-brand-text-muted">{u.email}</td>
                          <td className="px-3 py-2.5 tabular-nums text-brand-text-muted">{count}</td>
                          <td className="py-1.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {u.id !== user.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleAdmin(u)}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                                      u.isAdmin
                                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                                        : 'border-brand-border bg-transparent text-brand-text-muted hover:bg-brand-surface-light hover:text-brand-text'
                                    }`}
                                  >
                                    {u.isAdmin ? 'Remove admin' : 'Make admin'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleResetLink(u.id, u.name)}
                                    className="btn-quiet px-2.5 py-1 text-xs"
                                    title="Copy a 24-hour password reset link (does not change role)"
                                  >
                                    Reset password
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u.id, u.name)}
                                disabled={u.id === user.id}
                                className="icon-btn hover:text-brand-bad disabled:opacity-30"
                                aria-label={`Delete ${u.name}`}
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-sm text-brand-text-muted">
                          No matching users.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* Tab 3: Cohorts */}
      {tab === 'cohorts' && (
        <CohortsPanel users={users} plans={plans} />
      )}

      {/* Tab 3b: Enterprise Gradebook, SCORM 1.2 & xAPI */}
      {tab === 'gradebook' && (
        <GradebookPanel plans={plans} />
      )}

      {/* Tab 4: Branding & Features */}
      {tab === 'branding' && (
        <div className="space-y-4">
          <BrandingPanel />
          <Panel title="Community features">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Standalone Live Chat session</p>
                <p className="text-sm text-brand-text-muted">
                  Off by default. Turn on to open Live Chat on its own (learners chat together in channels; private messages are in the Inbox). You can also start or end Live Chat directly from Live Meet &rarr; Live Chat.
                </p>
              </div>
              <button type="button" onClick={toggleLiveChat} disabled={savingChat} className={liveChat ? 'btn-primary' : 'btn-quiet'}>
                {savingChat ? 'Saving…' : liveChat ? 'Enabled (click to turn off)' : 'Disabled (click to turn on)'}
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brand-border pt-4">
              <div>
                <p className="font-medium">Learners can start conversations</p>
                <p className="text-sm text-brand-text-muted">
                  On by default. Learners can write to a teacher from their Inbox (up to 10 new conversations a day). Turn off so only teachers start conversations; learners can still reply.
                </p>
              </div>
              <button type="button" onClick={toggleLearnerConvos} disabled={savingConvos || learnerConvos === null} aria-pressed={Boolean(learnerConvos)} className={learnerConvos ? 'btn-primary' : 'btn-quiet'}>
                {savingConvos ? 'Saving…' : learnerConvos === null ? '…' : learnerConvos ? 'On (click to turn off)' : 'Off (click to turn on)'}
              </button>
            </div>
          </Panel>
        </div>
      )}

      {/* Tab 5: Content & Help Desk */}
      {tab === 'content' && (
        <div className="space-y-4">
          <HelpDeskPanel />
          {isLoading ? (
            <LoadingSpinner />
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
              {/* Courses Table */}
              <Panel title={`Courses (${filteredPlans.length} of ${plans.length})`}>
                <input
                  type="search"
                  value={planQuery}
                  onChange={e => setPlanQuery(e.target.value)}
                  placeholder="Search courses or owners…"
                  className="field-sm mb-3 w-full py-1.5 text-xs"
                />
                <div className="relative max-h-[55vh] overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wider text-brand-text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-medium">Course</th>
                        <th scope="col" className="px-3 py-2 font-medium">Owner</th>
                        <th scope="col" className="px-3 py-2 font-medium">Progress</th>
                        <th scope="col"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPlans.map(p => {
                        const owner = userMap.get(p.ownerId);
                        const { modCount, lesCount, pct } = planStats(p);
                        return (
                          <tr key={p.id} className="border-t border-brand-border/70">
                            <td className="px-3 py-2.5">
                              <Link to={paths.plan(p.id)} className="font-medium text-brand-text hover:text-brand-gold-text">
                                {shortTitle(p.title)}
                              </Link>
                              <p className="text-[11px] text-brand-text-muted">{modCount} modules · {lesCount} lessons</p>
                            </td>
                            <td className="px-3 py-2.5 text-brand-text-muted">
                              {owner?.username ? `@${owner.username}` : owner?.name || 'Unknown'}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-14 overflow-hidden rounded-full bg-brand-text/10">
                                  <div className="h-full rounded-full bg-brand-gold" style={{ width: `${pct}%` }} />
                                </div>
                                <span className="text-xs tabular-nums text-brand-text-muted">{pct}%</span>
                              </div>
                            </td>
                            <td className="py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeletePlan(p.id, p.title)}
                                className="icon-btn hover:text-brand-bad"
                                aria-label={`Delete ${p.title}`}
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredPlans.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-sm text-brand-text-muted">
                            No matching courses.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Panel>

              {/* Forum Posts Table */}
              <Panel title={`Forum posts (${filteredPosts.length} of ${posts.length})`}>
                <input
                  type="search"
                  value={postQuery}
                  onChange={e => setPostQuery(e.target.value)}
                  placeholder="Search posts or authors…"
                  className="field-sm mb-3 w-full py-1.5 text-xs"
                />
                <div className="relative max-h-[55vh] overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wider text-brand-text-muted">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-medium">Post</th>
                        <th scope="col" className="px-3 py-2 font-medium">Author</th>
                        <th scope="col" className="px-3 py-2 font-medium">Replies</th>
                        <th scope="col"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPosts.map(p => {
                        const author = userMap.get(p.userId);
                        return (
                          <tr key={p.id} className="border-t border-brand-border/70">
                            <td className="px-3 py-2.5">
                              <Link to={paths.post(p.id)} className="font-medium text-brand-text hover:text-brand-gold-text">
                                {p.title}
                              </Link>
                              <p className="text-[11px] text-brand-text-muted">
                                {new Date(p.createdAt).toLocaleDateString()}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-brand-text-muted">
                              {author?.username ? `@${author.username}` : author?.name || p.userName}
                            </td>
                            <td className="px-3 py-2.5 tabular-nums text-brand-text-muted">{p.commentCount}</td>
                            <td className="py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeletePost(p.id, p.title)}
                                className="icon-btn hover:text-brand-bad"
                                aria-label={`Delete ${p.title}`}
                              >
                                <TrashIcon className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredPosts.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-sm text-brand-text-muted">
                            No matching posts.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
