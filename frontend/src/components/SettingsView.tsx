import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, Panel } from './Page';
import { shortTitle, planPercent, LESSON_MINUTES } from '../lib/progress';
import { AppUser, LearningPlan, PlanPreferences } from '../types';
import { paths } from '../lib/paths';
import * as db from '../services/db';
import { AppearanceButton } from './Appearance';
import { Avatar } from './Avatar';
import { ReminderSettings } from './Streak';
import { DownloadIcon } from './icons/DownloadIcon';
import { UploadIcon } from './icons/UploadIcon';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { TranscriptPanel } from './Transcript';
import { PrivacyPanel } from './PrivacyPanel';
import { notify } from './Toast';
import {
  DEFAULT_READING_COMFORT,
  loadReadingComfort,
  ReadingComfortPrefs,
  saveReadingComfort,
} from '../lib/readingComfort';
import {
  DEFAULT_NOTIF_PREFS,
  loadNotificationPrefs,
  NotificationPrefs,
  saveNotificationPrefs,
} from '../lib/notificationPrefs';

interface SettingsViewProps {
  user: AppUser;
  learningPlans: LearningPlan[];
  onBack: () => void;
  onDeleteAllPlans: () => void;
  onDeletePlan: (planId: string) => void;
  onExportData: () => void;
  onImportData: (file: File) => Promise<{ success: boolean; message: string }>;
  onClearDatabase: () => void;
  onUpdateUser: (updates: Partial<AppUser>) => Promise<{ success: boolean; message: string }>;
}

type SettingsTab = 'general' | 'audio' | 'privacy' | 'data';

const PLAN_PREFS_KEY = 'planPreferences';
const GOAL_KEY = 'lwa-daily-goal';
const RATE_KEY = 'listen-rate';
const VOICE_KEY = 'listen-voice';
const PODCAST_VOICE_KEY = 'lwa:podcast-voices';
const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

const NOTIF_ITEMS: { key: db.NotificationKind; label: string; desc: string }[] = [
  { key: 'dm', label: 'Private Direct Messages', desc: 'Unread 1-on-1 messages from other learners' },
  { key: 'invitation', label: 'Course Invitations', desc: 'Pending invites to collaborate on a course' },
  { key: 'forum_reply', label: 'Forum Replies', desc: 'New comments on your community posts' },
  { key: 'review', label: 'Spaced-Repetition Reviews', desc: 'Daily quiz & flashcard items due for review' },
  { key: 'weak_spots', label: 'Weak Spots', desc: 'Missed questions waiting for targeted practice' },
  { key: 'planner', label: 'Study Planner Deadlines', desc: 'Upcoming course target dates and daily pace' },
];

const SHORTCUTS: { group: string; keys: string; action: string }[] = [
  { group: 'Global', keys: '⌘K / Ctrl+K', action: 'Open global search' },
  { group: '3D Flashcards', keys: 'Space', action: 'Flip current flashcard' },
  { group: '3D Flashcards', keys: '1 / 2', action: 'Mark Need review / Got it' },
  { group: '3D Flashcards', keys: 'A', action: 'Read current card aloud' },
  { group: 'Podcast Studio', keys: 'Space', action: 'Play or pause episode' },
  { group: 'Podcast Studio', keys: '← / →', action: 'Previous or next dialogue turn' },
  { group: 'Podcast Studio', keys: 'T', action: 'Toggle Studio Cams / Transcript' },
  { group: 'Podcast Studio', keys: 'Esc', action: 'Close studio modal' },
];

interface CourseDefaults {
  language: string;
  level: PlanPreferences['level'];
  depth: PlanPreferences['depth'];
  minutes: PlanPreferences['minutes'];
}

const loadCourseDefaults = (): CourseDefaults => {
  try {
    const p = JSON.parse(localStorage.getItem(PLAN_PREFS_KEY) || '{}');
    return {
      language: typeof p.language === 'string' && (db.COURSE_LANGUAGES as readonly string[]).includes(p.language) ? p.language : 'English',
      level: ['new', 'some', 'experienced'].includes(p.level) ? p.level : 'new',
      depth: ['overview', 'standard', 'deep'].includes(p.depth) ? p.depth : 'standard',
      minutes: [10, 20, 40].includes(p.minutes) ? p.minutes : 20,
    };
  } catch {
    return { language: 'English', level: 'new', depth: 'standard', minutes: 20 };
  }
};

const loadDailyGoal = (): number => {
  try {
    const g = Number(localStorage.getItem(GOAL_KEY));
    return Number.isFinite(g) && g >= 1 && g <= 10 ? g : 3;
  } catch {
    return 3;
  }
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  learningPlans,
  onBack,
  onDeleteAllPlans,
  onDeletePlan,
  onExportData,
  onImportData,
  onClearDatabase,
  onUpdateUser,
}) => {
  const confirm = useConfirm();
  const [tab, setTab] = useState<SettingsTab>(() => (window.location.hash === '#reminders' ? 'audio' : 'general'));
  const [portfolioCode, setPortfolioCode] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (window.location.hash === '#reminders') {
      setTab('audio');
      setTimeout(() => document.getElementById('reminders')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    }
    db.getMyPortfolio().then(p => { if (p?.portfolio?.code) setPortfolioCode(p.portfolio.code); }).catch(() => {});
  }, []);

  // Reading Comfort / Accessibility
  const [comfort, setComfort] = useState<ReadingComfortPrefs>(() => loadReadingComfort());

  // Default Course Preferences & Daily Goal
  const [courseDefaults, setCourseDefaults] = useState<CourseDefaults>(() => loadCourseDefaults());
  const [dailyGoal, setDailyGoal] = useState<number>(() => loadDailyGoal());

  // Audio, TTS & Podcast Voices
  const [voices, setVoices] = useState<db.Voice[]>([]);
  const [listenVoice, setListenVoice] = useState<string>(() => {
    try { return localStorage.getItem(VOICE_KEY) || ''; } catch { return ''; }
  });
  const [listenRate, setListenRate] = useState<number>(() => {
    try {
      const r = Number(localStorage.getItem(RATE_KEY));
      return (SPEEDS as readonly number[]).includes(r) ? r : 1;
    } catch { return 1; }
  });
  const [podcastVoices, setPodcastVoices] = useState<{ A: string; B: string }>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(PODCAST_VOICE_KEY) || '{}');
      return { A: raw.A || '', B: raw.B || '' };
    } catch { return { A: '', B: '' }; }
  });

  // Notification Center preferences
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());

  // Live AI status (admin only)
  const [aiStatus, setAiStatus] = useState<db.AiStatus | null>(null);

  useEffect(() => {
    db.getVoices().then(r => setVoices(r.voices || [])).catch(() => undefined);
    if (user.isAdmin) {
      db.getAiStatus().then(setAiStatus).catch(() => undefined);
    }
  }, [user.isAdmin]);

  const updateComfort = (patch: Partial<ReadingComfortPrefs>) => {
    const next = { ...comfort, ...patch };
    setComfort(next);
    saveReadingComfort(next);
  };

  const updateCourseDefaults = (patch: Partial<CourseDefaults>) => {
    const next = { ...courseDefaults, ...patch };
    setCourseDefaults(next);
    try {
      const prev = JSON.parse(localStorage.getItem(PLAN_PREFS_KEY) || '{}');
      localStorage.setItem(PLAN_PREFS_KEY, JSON.stringify({ ...prev, ...next, goal: '' }));
    } catch { /* ignore */ }
    notify('Default course preferences saved.');
  };

  const updateDailyGoal = (goal: number) => {
    setDailyGoal(goal);
    try { localStorage.setItem(GOAL_KEY, String(goal)); } catch { /* ignore */ }
    notify(`Daily study goal set to ${goal} ${goal === 1 ? 'activity' : 'activities'}/day.`);
  };

  const updateListenVoice = (v: string) => {
    setListenVoice(v);
    try { localStorage.setItem(VOICE_KEY, v); } catch { /* ignore */ }
    notify('Default read-aloud voice updated.');
  };

  const updateListenRate = (r: number) => {
    setListenRate(r);
    try { localStorage.setItem(RATE_KEY, String(r)); } catch { /* ignore */ }
  };

  const updatePodcastVoice = (host: 'A' | 'B', id: string) => {
    const next = { ...podcastVoices, [host]: id };
    setPodcastVoices(next);
    try { localStorage.setItem(PODCAST_VOICE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    notify(`Podcast Host ${host} voice saved.`);
  };

  const toggleNotif = (kind: db.NotificationKind) => {
    const next = { ...notifPrefs, [kind]: !notifPrefs[kind] };
    setNotifPrefs(next);
    saveNotificationPrefs(next);
  };

  const clearLocalDrafts = () => {
    try {
      const removed: string[] = [];
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          k.startsWith('lwa:project-draft:') ||
          k.startsWith('lwa:project-check:') ||
          k === 'lwa:read-notifications' ||
          k === 'lwa:podcast-last-played'
        ) {
          localStorage.removeItem(k);
          removed.push(k);
        }
      }
      notify(removed.length ? `Cleared ${removed.length} local browser entries.` : 'Local browser caches are already clean.');
    } catch {
      notify('Could not clear local browser caches.');
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImportError('');
    setImportMessage('Importing…');

    const confirmation = await confirm({
      title: 'Replace your plans with this backup?',
      body: 'Importing overwrites all your current plans and progress with what’s in the file. This can’t be undone.',
      action: 'Import and replace',
      danger: true,
      backup: onExportData,
    });

    if (confirmation) {
      const result = await onImportData(file);
      if (result.success) {
        setImportMessage(result.message);
      } else {
        setImportError(result.message);
        setImportMessage('');
      }
    } else {
      setImportMessage('');
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const enabledNotifCount = Object.values(notifPrefs).filter(Boolean).length;

  return (
    <div className="page space-y-6">
      <PageHeader
        title="Settings"
        intro="Customize appearance, reading comfort, course defaults, voices, notifications, privacy, transcripts, and backups."
        onBack={onBack}
      >
        <Link to={paths.profile} className="btn-quiet px-3 py-1.5 text-xs">
          Edit profile →
        </Link>
      </PageHeader>

      {/* Clean Tab Bar */}
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-brand-surface-light p-0.5" role="tablist" aria-label="Settings sections">
        {([
          ['general', 'General & Reading'],
          ['audio', `Audio & Alerts (${enabledNotifCount}/6)`],
          ['privacy', 'Account & Privacy'],
          ['data', `Courses & Data (${learningPlans.length})`],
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

      {/* Tab 1: General, Reading Comfort, Course Defaults & AI Models */}
      {tab === 'general' && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Panel title="Appearance" intro="Light, dark or mixed, and ten accent colors saved to your account.">
              <AppearanceButton variant="text" />
            </Panel>

            <Panel
              title="Accessibility & reading comfort"
              intro="Tune typography, contrast, and column width across all lessons — synced live with the top bar Aa menu."
            >
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="row cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-brand-text">Dyslexia-friendly font</p>
                      <p className="text-xs text-brand-text-muted">Increases letter &amp; word spacing for easier scanning</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={comfort.dyslexia}
                      onChange={e => updateComfort({ dyslexia: e.target.checked })}
                      className="h-4 w-4 accent-brand-gold"
                    />
                  </label>
                  <label className="row cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-brand-text">High-contrast borders</p>
                      <p className="text-xs text-brand-text-muted">Sharper card outlines and stronger contrast</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={comfort.highContrast}
                      onChange={e => updateComfort({ highContrast: e.target.checked })}
                      className="h-4 w-4 accent-brand-gold"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-brand-text-muted">Lesson text size</p>
                    <div className="grid grid-cols-4 gap-1">
                      {(['sm', 'md', 'lg', 'xl'] as const).map(sz => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => updateComfort({ fontSize: sz })}
                          className={`rounded-md border py-1.5 text-xs font-medium uppercase transition ${
                            comfort.fontSize === sz
                              ? 'border-brand-gold bg-brand-gold text-brand-ink'
                              : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-brand-text-muted">Reading width</p>
                    <div className="grid grid-cols-3 gap-1">
                      {(['narrow', 'normal', 'wide'] as const).map(w => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => updateComfort({ width: w })}
                          className={`rounded-md border py-1.5 text-xs font-medium capitalize transition ${
                            comfort.width === w
                              ? 'border-brand-gold bg-brand-gold text-brand-ink'
                              : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    updateComfort(DEFAULT_READING_COMFORT);
                    notify('Reading comfort reset to defaults.');
                  }}
                  className="text-xs font-medium text-brand-text-muted hover:text-brand-gold-text"
                >
                  Reset reading comfort to defaults
                </button>
              </div>
            </Panel>
          </div>

          <div className="space-y-4">
            <Panel
              title="Default course & study goal"
              intro="Pre-fills new courses when you create them and sets your daily activity goal on the Dashboard."
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-brand-text-muted">Default course language</span>
                    <select
                      value={courseDefaults.language}
                      onChange={e => updateCourseDefaults({ language: e.target.value })}
                      className="field-sm w-full"
                    >
                      {db.COURSE_LANGUAGES.map(lang => (
                        <option key={lang} value={lang}>{lang}</option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-brand-text-muted">Default starting level</span>
                    <select
                      value={courseDefaults.level}
                      onChange={e => updateCourseDefaults({ level: e.target.value as PlanPreferences['level'] })}
                      className="field-sm w-full"
                    >
                      <option value="new">New to it</option>
                      <option value="some">Know some basics</option>
                      <option value="experienced">Experienced</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-brand-text-muted">Default course depth</span>
                    <select
                      value={courseDefaults.depth}
                      onChange={e => updateCourseDefaults({ depth: e.target.value as PlanPreferences['depth'] })}
                      className="field-sm w-full"
                    >
                      <option value="overview">Quick overview (3–4 modules)</option>
                      <option value="standard">Full course (6–8 modules)</option>
                      <option value="deep">In depth (9–12 modules)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-brand-text-muted">Default lesson length</span>
                    <select
                      value={courseDefaults.minutes}
                      onChange={e => updateCourseDefaults({ minutes: Number(e.target.value) as PlanPreferences['minutes'] })}
                      className="field-sm w-full"
                    >
                      <option value={10}>{LESSON_MINUTES[10]} minutes (short)</option>
                      <option value={20}>{LESSON_MINUTES[20]} minutes (in-depth)</option>
                      <option value={40}>{LESSON_MINUTES[40]} minutes (comprehensive)</option>
                    </select>
                  </label>
                </div>

                <div className="border-t border-brand-border/70 pt-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <label htmlFor="settings-daily-goal" className="font-medium text-brand-text-muted">
                      Daily study goal (Dashboard heatmap)
                    </label>
                    <span className="font-semibold tabular-nums text-brand-text">
                      {dailyGoal} {dailyGoal === 1 ? 'activity' : 'activities'}/day
                    </span>
                  </div>
                  <input
                    id="settings-daily-goal"
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={dailyGoal}
                    onChange={e => updateDailyGoal(Number(e.target.value))}
                    className="w-full accent-brand-gold"
                  />
                  <div className="mt-1 flex justify-between text-[10px] tabular-nums text-brand-text-muted">
                    <span>1 (Light)</span>
                    <span>3 (Steady)</span>
                    <span>6 (Focused)</span>
                    <span>10 (Intense)</span>
                  </div>
                </div>
              </div>
            </Panel>

            <Panel title="AI models" intro="Models currently powering course creation, tutoring, quizzes, and podcasts.">
              <dl className="space-y-2">
                <div className="row">
                  <dt className="text-sm">Lessons, quizzes &amp; tutor</dt>
                  <dd className="chip font-mono text-[11px]">{aiStatus?.modelMain || 'Main model'}</dd>
                </div>
                <div className="row">
                  <dt className="text-sm">Research, checks &amp; podcasts</dt>
                  <dd className="chip font-mono text-[11px]">{aiStatus?.modelFast || 'Fast model'}</dd>
                </div>
                {aiStatus?.provider && (
                  <div className="row">
                    <dt className="text-sm">Active provider</dt>
                    <dd className="chip capitalize">{aiStatus.provider}</dd>
                  </div>
                )}
              </dl>
              {user.isAdmin && (
                <Link to={paths.admin} className="mt-3 inline-flex text-xs font-medium text-brand-gold-text hover:underline">
                  Configure AI provider &amp; keys in Admin →
                </Link>
              )}
            </Panel>
          </div>
        </div>
      )}

      {/* Tab 2: Audio, Voices, Notification Center & Study Reminders */}
      {tab === 'audio' && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Panel
              title="Read-aloud & Podcast voices"
              intro="Set your default neural voice, playback speed, and Podcast Studio co-hosts."
            >
              <div className="space-y-4">
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-brand-text-muted">Default playback speed</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SPEEDS.map(sp => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => updateListenRate(sp)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium tabular-nums transition ${
                          listenRate === sp
                            ? 'border-brand-gold bg-brand-gold text-brand-ink'
                            : 'border-brand-border bg-brand-well text-brand-text-muted hover:text-brand-text'
                        }`}
                      >
                        {sp}×
                      </button>
                    ))}
                  </div>
                </div>

                {voices.length > 0 ? (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-brand-text-muted">Lesson &amp; Flashcard read-aloud voice</span>
                      <select
                        value={listenVoice}
                        onChange={e => updateListenVoice(e.target.value)}
                        className="field-sm w-full"
                      >
                        <option value="">Default server voice</option>
                        <option value="device">Browser built-in voice</option>
                        {voices.map(v => (
                          <option key={v.id} value={v.id}>{v.name}</option>
                        ))}
                      </select>
                    </label>

                    <div className="grid grid-cols-1 gap-3 border-t border-brand-border/70 pt-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-brand-text-muted">Podcast Host A</span>
                        <select
                          value={podcastVoices.A}
                          onChange={e => updatePodcastVoice('A', e.target.value)}
                          className="field-sm w-full"
                        >
                          <option value="">Auto (default)</option>
                          {voices.map(v => (
                            <option key={v.id} value={v.id}>{v.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-brand-text-muted">Podcast Host B (Teacher)</span>
                        <select
                          value={podcastVoices.B}
                          onChange={e => updatePodcastVoice('B', e.target.value)}
                          className="field-sm w-full"
                        >
                          <option value="">Auto (default)</option>
                          {voices.map(v => (
                            <option key={v.id} value={v.id}>{v.name}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-brand-text-muted">
                    Browser speech synthesis is active. Connect a TTS server to pick neural voices here.
                  </p>
                )}
              </div>
            </Panel>

            <div id="reminders" className="scroll-mt-6">
              <Panel title="Daily study reminders" intro="Get a gentle browser push nudge to keep your streak alive.">
                <ReminderSettings />
              </Panel>
            </div>
          </div>

          <Panel
            title="Notification Center alerts"
            intro="Choose which categories appear in the top-bar bell and unread badge."
          >
            <div className="space-y-2">
              {NOTIF_ITEMS.map(item => (
                <label key={item.key} className="row cursor-pointer">
                  <div className="min-w-0 pr-3">
                    <p className="text-sm font-medium text-brand-text">{item.label}</p>
                    <p className="text-xs text-brand-text-muted">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifPrefs[item.key]}
                    onChange={() => toggleNotif(item.key)}
                    className="h-4 w-4 flex-shrink-0 accent-brand-gold"
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setNotifPrefs(DEFAULT_NOTIF_PREFS);
                saveNotificationPrefs(DEFAULT_NOTIF_PREFS);
                notify('All notification categories enabled.');
              }}
              className="mt-3 text-xs font-medium text-brand-text-muted hover:text-brand-gold-text"
            >
              Enable all categories
            </button>
          </Panel>
        </div>
      )}

      {/* Tab 3: Account, Privacy, Transcripts & Keyboard Shortcuts */}
      {tab === 'privacy' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Panel title="Account overview" intro="Your signed-in identity, public handle, and quick profile links.">
              <div className="flex items-center gap-3.5">
                <Avatar avatar={user.avatar} className="h-12 w-12 flex-shrink-0 rounded-full" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-brand-text">{user.name}</p>
                    {user.isAdmin && <span className="chip text-[10px] font-semibold uppercase">Admin</span>}
                  </div>
                  <p className="truncate text-xs text-brand-text-muted">
                    {user.username ? `@${user.username} · ` : ''}{user.email}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={paths.profile} className="btn-quiet px-3.5 py-1.5 text-xs">
                  Edit profile &amp; avatar
                </Link>
                {portfolioCode && (
                  <Link to={paths.portfolio(portfolioCode)} className="btn-quiet px-3.5 py-1.5 text-xs">
                    View public portfolio →
                  </Link>
                )}
              </div>
            </Panel>

            <Panel title="Keyboard shortcuts" intro="Navigate faster across Flashcards, Podcast Studio, and global search.">
              <dl className="space-y-1.5">
                {SHORTCUTS.map(s => (
                  <div key={`${s.group}-${s.keys}`} className="flex items-center justify-between gap-2 rounded-md bg-brand-text/[.04] px-3 py-1.5 text-xs">
                    <span className="text-brand-text-muted">
                      <strong className="font-medium text-brand-text">{s.group}:</strong> {s.action}
                    </span>
                    <kbd className="flex-shrink-0 rounded border border-brand-border bg-brand-surface px-1.5 py-0.5 font-mono text-[11px] text-brand-text">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </dl>
            </Panel>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <PrivacyPanel user={user} onSave={onUpdateUser} />
            <TranscriptPanel />
          </div>
        </div>
      )}

      {/* Tab 4: Courses, Backup & Local Storage */}
      {tab === 'data' && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Panel title={`Your courses (${learningPlans.length})`} intro="Manage or remove individual courses from your library.">
            {learningPlans.length === 0 ? (
              <p className="text-sm text-brand-text-muted">You have no courses yet.</p>
            ) : (
              <ul className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
                {learningPlans.map(plan => {
                  const pct = planPercent(plan);
                  return (
                    <li key={plan.id} className="row gap-3">
                      <div className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{shortTitle(plan.title)}</span>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-text/10">
                            <div className="h-full rounded-full bg-brand-gold" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-brand-text-muted">{pct}%</span>
                        </div>
                      </div>
                      <button onClick={() => onDeletePlan(plan.id)} className="icon-btn flex-shrink-0 hover:text-brand-bad" aria-label={`Delete ${plan.title}`}>
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {learningPlans.length > 0 && (
              <button onClick={onDeleteAllPlans} className="btn-danger mt-4 text-xs">Delete all courses</button>
            )}
          </Panel>

          <div className="space-y-4">
            <Panel title="Backup & restore" intro="Export all your courses, progress, and notes to a portable JSON file, or restore from one.">
              <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".json" className="hidden" />
              <div className="flex flex-wrap gap-2">
                <button onClick={onExportData} className="btn-quiet"><DownloadIcon className="h-4 w-4" />Export backup</button>
                <button onClick={handleImportClick} className="btn-quiet"><UploadIcon className="h-4 w-4" />Import backup</button>
              </div>
              <p className="mt-3 text-xs text-brand-text-muted">Importing replaces your current courses and progress.</p>
              {importMessage && <p className="notice-good mt-3">{importMessage}</p>}
              {importError && <p className="notice-bad mt-3">{importError}</p>}
            </Panel>

            <Panel
              title="Local browser drafts & caches"
              intro="Clear unsaved project drafts, notification read markers, and last-played podcast state stored only in this browser."
            >
              <button type="button" onClick={clearLocalDrafts} className="btn-quiet text-xs">
                Clear local drafts &amp; read markers
              </button>
              <p className="mt-2 text-xs text-brand-text-muted">
                Does not affect your account, courses, notes, or server data.
              </p>
            </Panel>

            {user.isAdmin && (
              <Panel title="Danger zone · Reset server" intro="Deletes every user, course, and post on the server for everyone. Cannot be undone.">
                <button onClick={onClearDatabase} className="btn-danger text-xs">Reset everything</button>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
