import React, { useState, useEffect, useCallback } from 'react';
import { PageHeader, Panel } from './Page';
import { LoadingSpinner } from './LoadingSpinner';
import { AppUser, LearningPlan, ForumPost } from '../types';
import * as db from '../services/db';
import { TrashIcon } from './icons/TrashIcon';
import { AiKeyPanel } from './AiKeyPanel';
import { AiUsagePanel } from './AiUsagePanel';
import { useConfirm } from './Confirm';
import { InvitesPanel } from './InvitesPanel';
import { HelpDeskPanel } from './HelpDesk';
import { CohortsPanel } from './CohortsPanel';
import { BrandingPanel } from './BrandingPanel';
import { UpdatesPanel } from './UpdatesPanel';
import { notify } from './Toast';
import { paths } from '../lib/paths';

interface AdminViewProps {
  user: AppUser;
  onBack: () => void;
  onKeyChange?: (status: db.AiStatus) => void;
}

type AdminTab = 'ai' | 'users' | 'cohorts' | 'branding' | 'content';

export const AdminView: React.FC<AdminViewProps> = ({ user, onBack, onKeyChange }) => {
  const confirm = useConfirm();
  const [tab, setTab] = useState<AdminTab>('ai');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [plans, setPlans] = useState<LearningPlan[]>([]);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [liveChat, setLiveChat] = useState(false);
  const [savingChat, setSavingChat] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [fetchedUsers, fetchedPlans, fetchedPosts, features] = await Promise.all([
        db.getAllUsers(),
        db.getAllPlans(),
        db.getForumPosts(),
        db.getFeatures().catch(() => ({ liveChat: false })),
      ]);
      setUsers(fetchedUsers);
      setPlans(fetchedPlans);
      setPosts(fetchedPosts.sort((a, b) => b.createdAt - a.createdAt));
      setLiveChat(Boolean(features.liveChat));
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
      try { await db.deleteUser(userId); } catch (error: any) { notify(error?.message || 'That could not be deleted.'); }
      fetchData();
    }
  };

  const handleDeletePlan = async (planId: string, name: string) => {
    if (await confirm({ title: `Delete “${name}”?`, body: 'Its lessons, quizzes and everyone’s progress on it are deleted for good. This can’t be undone.', action: 'Delete plan', danger: true })) {
      try { await db.deletePlan(planId); } catch (error: any) { notify(error?.message || 'That could not be deleted.'); }
      fetchData();
    }
  };

  const handleDeletePost = async (postId: string, name: string) => {
    if (await confirm({ title: `Delete “${name}”?`, body: 'The post and all its comments are deleted for good. This can’t be undone.', action: 'Delete post', danger: true })) {
      try { await db.deletePostAndComments(postId); } catch (error: any) { notify(error?.message || 'That could not be deleted.'); }
      fetchData();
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
      notify(res.liveChat ? 'Live chat enabled.' : 'Live chat disabled.');
    } catch (error: any) {
      notify(error?.message || 'Could not update setting.');
    } finally {
      setSavingChat(false);
    }
  };

  const getUserForPlan = (userId: string) => users.find(u => u.id === userId);

  const table = (
    title: string,
    head: string[],
    rows: { key: string; label: string; cells: React.ReactNode[]; extra?: React.ReactNode; onDelete: () => void; disabled?: boolean }[],
  ) => (
    <Panel title={`${title} (${rows.length})`}>
      <div className="relative max-h-[55vh] overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-brand-text-muted">
            <tr>
              {head.map(h => <th key={h} scope="col" className="px-3 py-2 font-normal">{h}</th>)}
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key} className="border-t border-brand-border">
                {r.cells.map((c, k) => <td key={k} className={`px-3 py-2.5 ${k ? 'text-brand-text-muted' : ''}`}>{c}</td>)}
                <td className="py-1.5 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {r.extra}
                    <button onClick={r.onDelete} disabled={r.disabled} className="icon-btn hover:text-brand-bad disabled:opacity-30" aria-label={`Delete ${r.label}`}>
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );

  return (
    <div className="page space-y-6">
      <PageHeader title="Admin" intro="Manage AI providers, updates, users, cohorts, white-label branding, and content across your server." onBack={onBack} />

      {/* 4-Stat Server Summary Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([
          ['Users', isLoading ? '—' : users.length],
          ['Courses', isLoading ? '—' : plans.length],
          ['Forum posts', isLoading ? '—' : posts.length],
          ['Live chat', liveChat ? 'Enabled' : 'Off'],
        ] as [string, string | number][]).map(([label, val]) => (
          <div key={label} className="card px-4 py-3.5">
            <dt className="text-xs text-brand-text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{val}</dd>
          </div>
        ))}
      </dl>

      {/* Clean Tab Bar */}
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-brand-surface-light p-0.5" role="tablist" aria-label="Admin sections">
        {([
          ['ai', 'AI & Updates'],
          ['users', `Users & Invites (${users.length})`],
          ['cohorts', 'Cohorts'],
          ['branding', 'Branding & Features'],
          ['content', 'Content & Help Desk'],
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

      {/* Tab 1: AI & Updates */}
      {tab === 'ai' && (
        <div className="space-y-4">
          <UpdatesPanel />
          <AiKeyPanel onChange={onKeyChange} />
          <AiUsagePanel />
        </div>
      )}

      {/* Tab 2: Users & Invites */}
      {tab === 'users' && (
        <div className="space-y-4">
          <InvitesPanel />
          {isLoading ? <LoadingSpinner /> : table('Users', ['Name', 'Username', 'Email'], users.map(u => ({
            key: u.id,
            label: u.name,
            cells: [
              <>{u.name}{u.isAdmin && <span className="chip ml-2">Admin</span>}</>,
              u.username ? `@${u.username}` : '—',
              u.email,
            ],
            extra: u.id !== user.id ? <button onClick={() => handleResetLink(u.id, u.name)} className="btn-quiet px-2.5 py-1 text-xs">Reset link</button> : null,
            onDelete: () => handleDeleteUser(u.id, u.name),
            disabled: u.id === user.id,
          })))}
        </div>
      )}

      {/* Tab 3: Cohorts */}
      {tab === 'cohorts' && (
        <CohortsPanel users={users} plans={plans} />
      )}

      {/* Tab 4: Branding & Features */}
      {tab === 'branding' && (
        <div className="space-y-4">
          <BrandingPanel />
          <Panel title="Community features">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Live chat</p>
                <p className="text-sm text-brand-text-muted">Off by default. Turn on only if you want a shared real-time chat room in the sidebar.</p>
              </div>
              <button type="button" onClick={toggleLiveChat} disabled={savingChat} className={liveChat ? 'btn-primary' : 'btn-quiet'}>
                {savingChat ? 'Saving…' : liveChat ? 'Enabled (click to turn off)' : 'Disabled (click to turn on)'}
              </button>
            </div>
          </Panel>
        </div>
      )}

      {/* Tab 5: Content & Help Desk */}
      {tab === 'content' && (
        <div className="space-y-4">
          <HelpDeskPanel />
          {isLoading ? <LoadingSpinner /> : (
            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
              {table('Courses', ['Title', 'Owner'], plans.map(p => ({
                key: p.id,
                label: p.title,
                cells: [p.title, getUserForPlan(p.ownerId)?.username || getUserForPlan(p.ownerId)?.name || 'Unknown'],
                onDelete: () => handleDeletePlan(p.id, p.title),
              })))}
              {table('Forum posts', ['Title', 'Author', 'Comments'], posts.map(p => ({
                key: p.id,
                label: p.title,
                cells: [p.title, getUserForPlan(p.userId)?.username || getUserForPlan(p.userId)?.name || p.userName, p.commentCount],
                onDelete: () => handleDeletePost(p.id, p.title),
              })))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
