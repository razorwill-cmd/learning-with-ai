import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel } from './Page';
import { Field } from './AuthLayout';
import { AppUser, UserAvatar, LearningPlan } from '../types';
import { Avatar, AVATARS, avatarName } from './Avatar';
import { CheckIcon } from './icons/CheckIcon';
import { lessonsOf, planPercent } from '../lib/progress';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { notify } from './Toast';

interface ProfileViewProps {
  user: AppUser;
  learningPlans: LearningPlan[];
  onSave: (updates: Partial<AppUser>) => Promise<{ success: boolean; message: string }>;
  onBack: () => void;
}

type ProfileTab = 'overview' | 'portfolio' | 'account';

export const ProfileView: React.FC<ProfileViewProps> = ({ user, learningPlans, onSave, onBack }) => {
  const [tab, setTab] = useState<ProfileTab>('overview');

  // Account & Avatar state
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<UserAvatar>(user.avatar);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Portfolio state
  const [portfolio, setPortfolio] = useState<db.MyPortfolio | null>(null);
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [showCertificates, setShowCertificates] = useState(true);
  const [showProjects, setShowProjects] = useState(true);
  const [portfolioBusy, setPortfolioBusy] = useState(false);

  // Real activity stats
  const [streak, setStreak] = useState<db.Streak | null>(null);
  const [projectsCount, setProjectsCount] = useState(0);
  const [podcastsCount, setPodcastsCount] = useState(0);

  useEffect(() => {
    db.getMyPortfolio().then(({ portfolio: p }) => {
      if (!p) return;
      setPortfolio(p);
      setHeadline(p.headline);
      setBio(p.bio);
      setShowCertificates(p.showCertificates);
      setShowProjects(p.showProjects);
    }).catch(() => undefined);

    db.getStreak().then(setStreak).catch(() => undefined);
    db.getProjectsLibrary().then(list => setProjectsCount(list.filter(p => p.submissionCount > 0).length)).catch(() => undefined);
    db.getPodcastsLibrary().then(list => setPodcastsCount(list.length)).catch(() => undefined);
  }, []);

  const stats = useMemo(() => {
    const allModules = learningPlans.flatMap(p => p.modules);
    const allLessons = learningPlans.flatMap(lessonsOf);
    const lessonsFinished = allLessons.filter(l => l.completed).length;
    const quizzesTaken = allModules.filter(m => m.quizPassed || (m.quizScore ?? 0) > 0).length;
    const quizzesPassed = allModules.filter(m => m.quizPassed).length;
    const scores = allModules
      .filter(m => m.quizPassed || (m.quizScore ?? 0) > 0)
      .map(m => m.quizScore)
      .filter((s): s is number => typeof s === 'number');
    const averageScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    const completedPlans = learningPlans.filter(p => p.modules.length > 0 && p.modules.every(m => m.quizPassed));

    return {
      courses: learningPlans.length,
      lessonsFinished,
      quizzesTaken,
      quizzesPassed,
      averageScore,
      completedPlans,
    };
  }, [learningPlans]);

  const badges = useMemo(() => {
    const bestStreak = Math.max(streak?.current || 0, streak?.best || 0);
    return [
      {
        title: 'First Steps',
        desc: 'Finish your first lesson',
        unlocked: stats.lessonsFinished >= 1,
        progress: `${Math.min(1, stats.lessonsFinished)} / 1 lesson`,
      },
      {
        title: 'Deep Learner',
        desc: 'Finish 25 lessons across courses',
        unlocked: stats.lessonsFinished >= 25,
        progress: `${Math.min(25, stats.lessonsFinished)} / 25 lessons`,
      },
      {
        title: 'Scholar',
        desc: 'Finish 100 lessons total',
        unlocked: stats.lessonsFinished >= 100,
        progress: `${Math.min(100, stats.lessonsFinished)} / 100 lessons`,
      },
      {
        title: 'Quiz Ace',
        desc: 'Hold an 85%+ quiz average',
        unlocked: stats.quizzesPassed >= 2 && stats.averageScore >= 85,
        progress: stats.quizzesPassed ? `${stats.averageScore}% avg` : 'Pass 2 quizzes',
      },
      {
        title: 'Week Warrior',
        desc: 'Study 7 days in a row',
        unlocked: bestStreak >= 7,
        progress: `${Math.min(7, bestStreak)} / 7 days`,
      },
      {
        title: 'Course Finisher',
        desc: 'Complete every module in a course',
        unlocked: stats.completedPlans.length >= 1,
        progress: `${stats.completedPlans.length} completed`,
      },
      {
        title: 'Project Builder',
        desc: 'Submit a hands-on module project',
        unlocked: projectsCount >= 1,
        progress: `${projectsCount} submitted`,
      },
      {
        title: 'Podcast Listener',
        desc: 'Generate a 2-host audio overview',
        unlocked: podcastsCount >= 1,
        progress: `${podcastsCount} recorded`,
      },
    ];
  }, [stats, streak, projectsCount, podcastsCount]);

  const unlockedCount = badges.filter(b => b.unlocked).length;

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (!name.trim()) {
      setError('Full name cannot be empty.');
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
    if (password) { updates.password_plaintext = password; updates.currentPassword = currentPassword; }

    if (Object.keys(updates).length === 0) {
      setMessage('No changes to save.');
      setTimeout(() => setMessage(''), 3000);
      return;
    }

    setIsLoading(true);
    const result = await onSave(updates);
    setIsLoading(false);

    if (result.success) {
      setMessage(result.message);
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setTimeout(() => setMessage(''), 3000);
    } else {
      setError(result.message);
    }
  };

  const isFormChanged =
    name.trim() !== user.name ||
    username.trim() !== (user.username || '') ||
    (password !== '' && password === confirmPassword && currentPassword !== '') ||
    selectedAvatar !== user.avatar;

  const displayName = username.trim() || name || user.name;

  return (
    <div className="page space-y-6">
      <PageHeader title="Profile" onBack={onBack}>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={paths.issueTranscript} className="btn-quiet px-3.5 py-1.5 text-xs">Official transcript</Link>
          {portfolio && (
            <Link to={paths.portfolio(portfolio.code)} className="btn-quiet px-3.5 py-1.5 text-xs">View portfolio ↗</Link>
          )}
        </div>
      </PageHeader>

      {/* Learner Hero Card */}
      <section className="card p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <Avatar avatar={selectedAvatar} className="h-20 w-20 flex-shrink-0 rounded-full ring-2 ring-brand-gold/40 ring-offset-4 ring-offset-brand-surface" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-2xl font-semibold tracking-tight">{displayName}</h2>
                {user.isAdmin && <span className="rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-[11px] font-medium text-brand-gold-text">Admin</span>}
                {streak && streak.current > 0 && (
                  <span className="rounded-full border border-brand-gold/40 bg-brand-gold/10 px-2.5 py-0.5 text-[11px] font-medium text-brand-gold-text">
                    {streak.current}-day streak
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-brand-text-muted">
                {username.trim() ? `${name || user.name} (transcripts & certificates) · ` : ''}
                {user.email}
              </p>
              {headline && <p className="mt-1 text-sm text-brand-text">{headline}</p>}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setTab('account')} className="btn-quiet px-3.5 py-1.5 text-xs">
              Edit profile &amp; avatar
            </button>
          </div>
        </div>

        {/* 5-Stat Mastery Strip */}
        <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-brand-border/70 pt-5 sm:grid-cols-5">
          {([
            ['Courses', stats.courses],
            ['Lessons finished', stats.lessonsFinished],
            ['Modules passed', stats.quizzesPassed],
            ['Quiz average', stats.quizzesPassed ? `${stats.averageScore}%` : '—'],
            ['Projects shipped', projectsCount],
          ] as [string, string | number][]).map(([label, val]) => (
            <div key={label} className="rounded-xl border border-brand-border/70 bg-brand-surface-light/40 px-3.5 py-3">
              <dt className="text-xs text-brand-text-muted">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{val}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Clean Tab Navigation */}
      <div className="inline-flex gap-0.5 rounded-lg bg-brand-surface-light p-0.5" role="tablist" aria-label="Profile sections">
        {([
          ['overview', `Overview & Badges (${unlockedCount}/${badges.length})`],
          ['portfolio', 'Public Portfolio'],
          ['account', 'Account & Avatar'],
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

      {/* Tab 1: Overview & Badges */}
      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
          <Panel title="Milestones & badges" intro={`You’ve unlocked ${unlockedCount} of ${badges.length} learning milestones.`}>
            <div className="grid gap-3 sm:grid-cols-2">
              {badges.map(b => (
                <div
                  key={b.title}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 transition ${
                    b.unlocked
                      ? 'border-brand-gold/45 bg-brand-gold/[.08]'
                      : 'border-brand-border/70 bg-brand-text/[.02] opacity-70'
                  }`}
                >
                  <span
                    className={`mt-0.5 grid h-7 w-7 flex-shrink-0 place-items-center rounded-full border ${
                      b.unlocked
                        ? 'border-brand-gold bg-brand-gold text-brand-ink'
                        : 'border-brand-border text-brand-text-muted'
                    }`}
                  >
                    {b.unlocked ? <CheckIcon className="h-4 w-4" /> : <span className="h-2 w-2 rounded-full bg-current opacity-40" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">{b.title}</p>
                    <p className="mt-0.5 text-xs text-brand-text-muted">{b.desc}</p>
                    <p className={`mt-1.5 text-[11px] font-medium ${b.unlocked ? 'text-brand-gold-text' : 'text-brand-text-muted'}`}>
                      {b.unlocked ? `Unlocked · ${b.progress}` : b.progress}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="space-y-6">
            <Panel title="Credentials & transcripts" intro="Verified records issued under your full name.">
              <div className="space-y-3">
                <Link
                  to={paths.issueTranscript}
                  className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-surface-light/40 p-4 transition hover:border-brand-gold/60"
                >
                  <div>
                    <p className="font-semibold">Official Transcript</p>
                    <p className="text-xs text-brand-text-muted">Shareable verification link &amp; PDF export</p>
                  </div>
                  <span className="text-xs font-semibold text-brand-gold-text">Open →</span>
                </Link>

                {stats.completedPlans.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-brand-text-muted">Earned certificates ({stats.completedPlans.length})</p>
                    {stats.completedPlans.map(p => (
                      <Link
                        key={p.id}
                        to={paths.myCertificate(p.id)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-brand-border/80 px-3.5 py-2.5 text-sm transition hover:border-brand-gold/60"
                      >
                        <span className="truncate font-medium">{p.title}</span>
                        <span className="flex-shrink-0 text-xs font-semibold text-brand-gold-text">Certificate →</span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-brand-text-muted">
                    Pass every module quiz in a course to unlock your verifiable Course Certificate here.
                  </p>
                )}
              </div>
            </Panel>

            {learningPlans.length > 0 && (
              <Panel title="Active courses">
                <div className="space-y-2.5">
                  {learningPlans.slice(0, 4).map(p => {
                    const pct = planPercent(p);
                    return (
                      <Link key={p.id} to={paths.plan(p.id)} className="block rounded-lg border border-brand-border/70 p-3 transition hover:border-brand-gold/50">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-medium">{p.title}</span>
                          <span className="flex-shrink-0 text-xs tabular-nums text-brand-text-muted">{pct}%</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-brand-text/10">
                          <div className="h-full rounded-full bg-brand-gold" style={{ width: `${pct}%` }} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Public Portfolio */}
      {tab === 'portfolio' && (
        <form onSubmit={savePortfolio}>
          <Panel title="Public proof-of-work portfolio" intro="Share your verified certificates, graded module projects, and completed courses via one clean link.">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <Field id="portfolio-headline" label="Headline" maxLength={200} value={headline} onChange={e => setHeadline(e.target.value)} placeholder="e.g. Self-taught Systems Programmer & ML Builder" />
                <div>
                  <label htmlFor="portfolio-bio" className="mb-1.5 block text-sm font-medium">Short bio</label>
                  <textarea id="portfolio-bio" rows={4} maxLength={1500} className="field" value={bio} onChange={e => setBio(e.target.value)} placeholder="What you're learning and building…" />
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
      )}

      {/* Tab 3: Account & Avatar */}
      {tab === 'account' && (
        <form onSubmit={handleSubmit} className="grid items-start gap-6 lg:grid-cols-2">
          <Panel title="Choose your avatar" intro="Follows your site theme accent. Shown in your top bar, forum posts, and chat.">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Avatar">
              {AVATARS.map(a => {
                const active = selectedAvatar === a;
                return (
                  <button
                    key={a}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={avatarName(a)}
                    onClick={() => setSelectedAvatar(a)}
                    className={`group flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition ${
                      active
                        ? 'border-brand-gold bg-brand-gold/10 shadow-sm'
                        : 'border-brand-border/70 bg-brand-well hover:border-brand-gold/50 hover:bg-brand-surface-light/60'
                    }`}
                  >
                    <Avatar
                      avatar={a}
                      className={`h-16 w-16 transition-transform duration-150 ${
                        active ? 'ring-2 ring-brand-gold ring-offset-2 ring-offset-brand-surface' : 'group-hover:scale-105'
                      }`}
                    />
                    <span className={`text-[11px] font-medium ${active ? 'text-brand-gold-text' : 'text-brand-text-muted group-hover:text-brand-text'}`}>
                      {avatarName(a)}
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Account & security">
            <div className="space-y-4">
              <Field id="username" label="Username" hint="Shown in the app, forum, and chat instead of your real name." autoComplete="username" spellCheck={false} maxLength={32} placeholder="e.g. alex_dev" value={username} onChange={e => setUsername(e.target.value)} />
              <Field id="name" label="Full name" hint="Used on your official transcripts and certificates." required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
              <Field id="new-password" label="New password" hint="Leave empty to keep your current one." type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
              {password && <Field id="current-password" label="Current password" type="password" autoComplete="current-password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />}
              {password && <Field id="confirm-password" label="New password again" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />}
              {error && <p className="notice-bad" role="alert">{error}</p>}
              {message && <p className="notice-good" role="status">{message}</p>}
              <button type="submit" disabled={!isFormChanged || isLoading} className="btn-primary w-full py-3">
                {isLoading ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </Panel>
        </form>
      )}
    </div>
  );
};
