import React, { useState, useRef } from 'react';
import { PageHeader, Panel } from './Page';
import { shortTitle, planPercent } from '../lib/progress';
import { AppUser, LearningPlan } from '../types';
import { AppearanceButton } from './Appearance';
import { ReminderSettings } from './Streak';
import { DownloadIcon } from './icons/DownloadIcon';
import { UploadIcon } from './icons/UploadIcon';
import { TrashIcon } from './icons/TrashIcon';
import { useConfirm } from './Confirm';
import { TranscriptPanel } from './Transcript';
import { PrivacyPanel } from './PrivacyPanel';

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

type SettingsTab = 'preferences' | 'privacy' | 'data';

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
  const [tab, setTab] = useState<SettingsTab>('preferences');
  const [importMessage, setImportMessage] = useState('');
  const [importError, setImportError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  return (
    <div className="page space-y-6">
      <PageHeader title="Settings" intro="Customize appearance, reminders, privacy, official transcripts, and your local backups." onBack={onBack} />

      {/* Clean Tab Bar */}
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-brand-surface-light p-0.5" role="tablist" aria-label="Settings sections">
        {([
          ['preferences', 'Preferences & Reminders'],
          ['privacy', 'Privacy & Transcripts'],
          ['data', `Courses & Backup (${learningPlans.length})`],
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

      {/* Tab 1: Preferences & Reminders */}
      {tab === 'preferences' && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <Panel title="Appearance" intro="Light, dark or mixed, and ten accent colors saved to your account.">
              <AppearanceButton variant="text" />
            </Panel>
            <Panel title="AI models" intro="Models used for course creation, quizzes, and quick checks.">
              <dl className="space-y-2">
                <div className="row"><dt>Lessons, quizzes and tutor</dt><dd className="chip">Main model</dd></div>
                <div className="row"><dt>Research, answer checks and podcasts</dt><dd className="chip">Fast model</dd></div>
              </dl>
            </Panel>
          </div>
          <div id="reminders" className="scroll-mt-6">
            <Panel title="Daily study reminders" intro="Get a gentle browser push nudge to keep your streak alive.">
              <ReminderSettings />
            </Panel>
          </div>
        </div>
      )}

      {/* Tab 2: Privacy & Transcripts */}
      {tab === 'privacy' && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <PrivacyPanel user={user} onSave={onUpdateUser} />
          <TranscriptPanel />
        </div>
      )}

      {/* Tab 3: Courses & Backup */}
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
