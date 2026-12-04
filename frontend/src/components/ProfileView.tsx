
import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel } from './Page';
import { Field } from './AuthLayout';
import { AppUser, UserAvatar, LearningPlan } from '../types';
import { Avatar, AVATARS, avatarName } from './Avatar';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { notify } from './Toast';


interface ProfileViewProps {
  user: AppUser;
  learningPlans: LearningPlan[];
  onSave: (updates: Partial<AppUser>) => Promise<{ success: boolean; message: string }>;
  onBack: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ user, learningPlans, onSave, onBack }) => {
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<UserAvatar>(user.avatar);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [portfolio, setPortfolio] = useState<db.MyPortfolio | null>(null);
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [showCertificates, setShowCertificates] = useState(true);
  const [showProjects, setShowProjects] = useState(true);
  const [portfolioBusy, setPortfolioBusy] = useState(false);

  useEffect(() => {
    db.getMyPortfolio().then(({ portfolio: p }) => {
      if (!p) return;
      setPortfolio(p);
      setHeadline(p.headline);
      setBio(p.bio);
      setShowCertificates(p.showCertificates);
      setShowProjects(p.showProjects);
    }).catch(() => undefined);
  }, []);

  const savePortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortfolioBusy(true);
    try {
      const saved = await db.saveMyPortfolio({ headline, bio, showCertificates, showProjects });
      setPortfolio(saved);
      notify('Portfolio saved.');
    } catch (err: any) {
      notify(err?.message || 'Could not save portfolio.');
    } finally {
      setPortfolioBusy(false);
    }
  };

  const unpublishPortfolio = async () => {
    setPortfolioBusy(true);
    try {
      await db.deleteMyPortfolio();
      setPortfolio(null);
      notify('Portfolio unpublished.');
    } catch (err: any) {
      notify(err?.message || 'Could not unpublish portfolio.');
    } finally {
      setPortfolioBusy(false);
    }
  };

  const copyPortfolioLink = async () => {
    if (!portfolio) return;
    const url = `${window.location.origin}${paths.portfolio(portfolio.code)}`;
    try { await navigator.clipboard.writeText(url); notify('Portfolio link copied.'); } catch { notify(url); }
  };

  const stats = useMemo(() => {
    const allModules = learningPlans.flatMap(p => p.modules);
    const quizzesTaken = allModules.filter(m => m.quizPassed || (m.quizScore ?? 0) > 0).length;
    const quizzesPassed = allModules.filter(m => m.quizPassed).length;
    const scores = allModules.filter(m => m.quizPassed || (m.quizScore ?? 0) > 0).map(m => m.quizScore).filter((s): s is number => typeof s === 'number');
    const averageScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

    return { quizzesTaken, quizzesPassed, averageScore };
  }, [learningPlans]);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    
    if (!name.trim()) {
        setError('Name cannot be empty.');
        return;
    }

    if (password && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (password && password.length < 8) {
        setError('New password must be at least 8 characters long.');
        return;
    }

    if (password && !currentPassword) {
        setError('Enter your current password to set a new one.');
        return;
    }

    const updates: Partial<AppUser> = {};

    if (name.trim() !== user.name) updates.name = name.trim();
    if (username.trim() !== (user.username || '')) updates.username = username.trim();
    if (selectedAvatar !== user.avatar) updates.avatar = selectedAvatar;
    if(password) { updates.password_plaintext = password; updates.currentPassword = currentPassword; }
    
    if (Object.keys(updates).length === 0) {
        setMessage('No changes to save.');
        setTimeout(() => setMessage(''), 3000);
        return;
    }
    
    setIsLoading(true);
    const result = await onSave(updates);
    setIsLoading(false);
    
    if(result.success) {
        setMessage(result.message);
        setCurrentPassword('');
        setPassword('');
        setConfirmPassword('');
        setTimeout(() => setMessage(''), 3000); // Clear message after 3 seconds
    } else {
        setError(result.message);
    }
  };

  const isFormChanged = name.trim() !== user.name || username.trim() !== (user.username || '') || (password !== '' && password === confirmPassword && currentPassword !== '') || selectedAvatar !== user.avatar;

  return (
    <div className="page">
      <PageHeader title="Profile" onBack={onBack} />
      <form onSubmit={handleSubmit} className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="card p-6 text-center">
          <Avatar avatar={selectedAvatar} className="mx-auto h-28 w-28" />
          <p className="mt-4 text-xl font-medium">{username.trim() || name || user.name}</p>
          {username.trim() && <p className="text-xs text-brand-text-muted">{name || user.name}</p>}
          <p className="break-all text-sm text-brand-text-muted">{user.email}</p>
          <dl className="mt-5 grid grid-cols-3 gap-2">{([['Taken', stats.quizzesTaken], ['Passed', stats.quizzesPassed], ['Average', stats.quizzesPassed ? `${stats.averageScore}%` : '–']] as [string, string | number][]).map(([l, v]) => <div key={l} className="inset-card px-2 py-3"><dd className="text-lg font-medium">{v}</dd><dt className="text-xs text-brand-text-muted">{l}</dt></div>)}</dl>
          <p className="mt-2 text-xs text-brand-text-muted">Quizzes</p>
        </div>
        <Panel title="Avatar">
          <div className="grid grid-cols-4 gap-3" role="radiogroup" aria-label="Avatar">{AVATARS.map(a => <button key={a} type="button" role="radio" aria-checked={selectedAvatar === a} aria-label={avatarName(a)} title={avatarName(a)} onClick={() => setSelectedAvatar(a)} className={`rounded-full transition ${selectedAvatar === a ? 'ring-2 ring-brand-gold ring-offset-4 ring-offset-brand-surface' : 'opacity-75 hover:opacity-100'}`}><Avatar avatar={a} className="h-full w-full" /></button>)}</div>
        </Panel>
        <Panel title="Account">
          <div className="space-y-4">
            <Field id="username" label="Username" hint="Shown in the app, forum, and chat instead of your real name." autoComplete="username" spellCheck={false} maxLength={32} placeholder="e.g. alex_dev" value={username} onChange={e => setUsername(e.target.value)} />
            <Field id="name" label="Full name" hint="Used on your official transcripts and certificates." required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
            <Field id="new-password" label="New password" hint="Leave empty to keep your current one." type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
            {password && <Field id="current-password" label="Current password" type="password" autoComplete="current-password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />}
            <Field id="confirm-password" label="New password again" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
            {error && <p className="notice-bad" role="alert">{error}</p>}{message && <p className="notice-good" role="status">{message}</p>}
            <button type="submit" disabled={!isFormChanged || isLoading} className="btn-primary w-full py-3">{isLoading ? 'Saving…' : 'Save changes'}</button>
          </div>
        </Panel>
      </form>

      <form onSubmit={savePortfolio} className="mt-6">
        <Panel title="Public proof-of-work portfolio" intro="Share your verified certificates, graded module projects, and completed courses via one clean link.">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-4">
              <Field id="portfolio-headline" label="Headline" maxLength={200} value={headline} onChange={e => setHeadline(e.target.value)} placeholder="e.g. Self-taught Systems Programmer & ML Builder" />
              <div>
                <label htmlFor="portfolio-bio" className="mb-1.5 block text-sm font-medium">Short bio</label>
                <textarea id="portfolio-bio" rows={3} maxLength={1500} className="field" value={bio} onChange={e => setBio(e.target.value)} placeholder="What you're learning and building…" />
              </div>
            </div>
            <div className="space-y-4">
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={showCertificates} onChange={e => setShowCertificates(e.target.checked)} />
                <span>Show verified certificates</span>
              </label>
              <label className="flex cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={showProjects} onChange={e => setShowProjects(e.target.checked)} />
                <span>Show graded module projects</span>
              </label>
              {portfolio && (
                <div className="rounded-lg border border-brand-border bg-brand-surface-light/40 p-3 text-xs">
                  <p className="text-brand-text-muted">Public link</p>
                  <p className="mt-1 truncate font-mono">{`${window.location.origin}${paths.portfolio(portfolio.code)}`}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="submit" disabled={portfolioBusy} className="btn-primary">
                  {portfolioBusy ? 'Saving…' : portfolio ? 'Update portfolio' : 'Publish portfolio'}
                </button>
                {portfolio && (
                  <>
                    <button type="button" onClick={copyPortfolioLink} className="btn-quiet">Copy link</button>
                    <Link to={paths.portfolio(portfolio.code)} className="btn-quiet">Open portfolio</Link>
                    <button type="button" disabled={portfolioBusy} onClick={unpublishPortfolio} className="btn-quiet text-brand-bad">Unpublish</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </Panel>
      </form>
    </div>
  );
};
