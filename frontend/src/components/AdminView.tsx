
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

export const AdminView: React.FC<AdminViewProps> = ({ user, onBack, onKeyChange }) => {
  const confirm = useConfirm();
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
            console.error("Failed to fetch admin data:", error);
            notify("Could not load admin data.");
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

    const table = (title: string, head: string[], rows: { key: string; label: string; cells: React.ReactNode[]; extra?: React.ReactNode; onDelete: () => void; disabled?: boolean }[]) => (
        <Panel title={`${title} (${rows.length})`}>
            <div className="relative max-h-[50vh] overflow-auto"><table className="w-full text-left text-sm">
                <thead className="text-brand-text-muted"><tr>{head.map(h => <th key={h} scope="col" className="px-3 py-2 font-normal">{h}</th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{rows.map(r => <tr key={r.key} className="border-t border-brand-border">{r.cells.map((c, k) => <td key={k} className={`px-3 py-2.5 ${k ? 'text-brand-text-muted' : ''}`}>{c}</td>)}<td className="py-1.5 text-right"><div className="flex items-center justify-end gap-1">{r.extra}<button onClick={r.onDelete} disabled={r.disabled} className="icon-btn hover:text-brand-bad disabled:opacity-30" aria-label={`Delete ${r.label}`}><TrashIcon className="h-4 w-4" /></button></div></td></tr>)}</tbody>
            </table></div>
        </Panel>
    );

    return (
        <div className="page">
            <PageHeader title="Admin" intro="AI settings, spending, invites, the help desk, and users, plans and posts across the app." onBack={onBack} />
            <div className="mb-4"><UpdatesPanel /></div>
            <div className="mb-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-2"><AiKeyPanel onChange={onKeyChange} /><InvitesPanel /></div>
            <div className="mb-4"><AiUsagePanel /></div>
            <div className="mb-4"><BrandingPanel /></div>
            <div className="mb-4"><CohortsPanel users={users} plans={plans} /></div>
            <div className="mb-4">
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
            <div className="mb-4"><HelpDeskPanel /></div>
            {isLoading ? <LoadingSpinner /> : <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                {table('Users', ['Name', 'Email'], users.map(u => ({
                    key: u.id, label: u.name,
                    cells: [<>{u.name}{u.isAdmin && <span className="chip ml-2">Admin</span>}</>, u.email],
                    extra: u.id !== user.id ? <button onClick={() => handleResetLink(u.id, u.name)} className="btn-quiet px-2 py-1 text-xs">Reset link</button> : null,
                    onDelete: () => handleDeleteUser(u.id, u.name), disabled: u.id === user.id,
                })))}
                {table('Plans', ['Title', 'Owner'], plans.map(p => ({ key: p.id, label: p.title, cells: [p.title, getUserForPlan(p.ownerId)?.name || 'Unknown'], onDelete: () => handleDeletePlan(p.id, p.title) })))}
                {table('Forum posts', ['Title', 'Author', 'Comments'], posts.map(p => ({ key: p.id, label: p.title, cells: [p.title, getUserForPlan(p.userId)?.name || p.userName, p.commentCount], onDelete: () => handleDeletePost(p.id, p.title) })))}
            </div>}
        </div>
    );
};
