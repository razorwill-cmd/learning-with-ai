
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
  onImportData: (file: File) => Promise<{ success: boolean, message: string }>;
  onClearDatabase: () => void;
  onUpdateUser: (updates: Partial<AppUser>) => Promise<{ success: boolean; message: string }>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ user, learningPlans, onBack, onDeleteAllPlans, onDeletePlan, onExportData, onImportData, onClearDatabase, onUpdateUser }) => {
  const confirm = useConfirm();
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
      setImportMessage('Importing...');

      const confirmation = await confirm({ title: 'Replace your plans with this backup?', body: 'Importing overwrites all your current plans and progress with what’s in the file. This can’t be undone.', action: 'Import and replace', danger: true, backup: onExportData });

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
    <div className="page">
      <PageHeader title="Settings" onBack={onBack} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Appearance" intro="Light, dark or mixed, and an accent color."><AppearanceButton variant="text" /></Panel>
          <PrivacyPanel user={user} onSave={onUpdateUser} />
          <div id="reminders" className="scroll-mt-6"><Panel title="Reminders"><ReminderSettings /></Panel></div>
          <Panel title="AI models"><dl className="space-y-2"><div className="row"><dt>Lessons, quizzes and tutor</dt><dd className="chip">Claude Sonnet</dd></div><div className="row"><dt>Research, answer checks and topic of the day</dt><dd className="chip">Claude Haiku</dd></div></dl></Panel>
          <Panel title="Backup" intro="Save your plans and profile to a file, or bring them back.">
            <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".json" className="hidden" />
            <div className="flex flex-wrap gap-2"><button onClick={onExportData} className="btn-quiet"><DownloadIcon className="h-4 w-4" />Export</button><button onClick={handleImportClick} className="btn-quiet"><UploadIcon className="h-4 w-4" />Import</button></div>
            <p className="mt-3 text-sm text-brand-text-muted">Importing replaces your current plans.</p>
            {importMessage && <p className="notice-good mt-3">{importMessage}</p>}{importError && <p className="notice-bad mt-3">{importError}</p>}
          </Panel>
        </div>
        <div className="space-y-4">
          <TranscriptPanel />
          <Panel title="Your plans">
            {learningPlans.length === 0 ? <p className="text-brand-text-muted">You have no plans yet.</p> : <ul className="max-h-[340px] space-y-2 overflow-y-auto">{learningPlans.map(plan => <li key={plan.id} className="row"><span className="min-w-0"><span className="block truncate">{shortTitle(plan.title)}</span><span className="block text-sm text-brand-text-muted">{planPercent(plan)}% complete</span></span><button onClick={() => onDeletePlan(plan.id)} className="icon-btn flex-shrink-0 hover:text-brand-bad" aria-label={`Delete ${plan.title}`}><TrashIcon className="h-4 w-4" /></button></li>)}</ul>}
            {learningPlans.length > 0 && <button onClick={onDeleteAllPlans} className="btn-danger mt-4">Delete all plans</button>}
          </Panel>
          {user.isAdmin && <Panel title="Reset the app" intro="Deletes every user, plan and post on the server, for everyone."><button onClick={onClearDatabase} className="btn-danger">Reset everything</button></Panel>}
        </div>
      </div>
    </div>
  );
};
