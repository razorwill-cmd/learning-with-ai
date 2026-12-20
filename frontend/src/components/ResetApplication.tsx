
import React, { useState } from 'react';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { ExclamationTriangleIcon } from './icons/ExclamationTriangleIcon';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Alert } from '@/src/components/ui/alert';

interface ResetApplicationProps {
  onConfirmReset: () => Promise<void>;
  onCancel: () => void;
}

export const ResetApplication: React.FC<ResetApplicationProps> = ({ onConfirmReset, onCancel }) => {
  const [isResetting, setIsResetting] = useState(false);

  const handleReset = async () => {
    setIsResetting(true);
    try { await onConfirmReset(); } catch (error: any) { notify(error?.message || 'Reset failed.'); setIsResetting(false); }
    // The parent component will handle alerts and reloads.
  };

  return (
    <div className="auth-canvas relative flex h-dvh w-full flex-col items-center overflow-y-auto p-6">
      <div className="relative z-10 my-auto w-full max-w-md shrink-0">
        <div className="card page-banner p-6 sm:p-8">
          <div className="flex flex-col items-center mb-6">
            <SiteLogoIcon className="w-16 h-16 text-brand-gold mb-4" />
            <h1 className="text-3xl font-semibold text-brand-text tracking-tight">
              Reset the app
            </h1>
          </div>

          <Alert variant="destructive" className="block p-5 text-center">
            <ExclamationTriangleIcon className="mx-auto mb-3 size-12 text-brand-bad" />
            <h2 className="text-xl font-bold text-brand-bad">This cannot be undone</h2>
            <p className="text-brand-bad mt-2 text-sm">
              You are about to perform an irreversible action. This will delete <strong>ALL</strong> users, learning plans, settings, and stored data on the server, for everyone.
            </p>
            <p className="text-brand-bad mt-2 text-sm">
              Only proceed if you are sure you want to completely reset the application.
            </p>
          </Alert>
          
          <div className="mt-8 flex flex-col sm:flex-row gap-4">
            <Button variant="outline" className="w-full py-3"
              onClick={onCancel}
              disabled={isResetting}
            >
              Cancel
            </Button>
            <Button variant="destructive" className="w-full py-3"
              onClick={handleReset}
              disabled={isResetting}
            >
              {isResetting ? 'Resetting...' : 'Reset everything'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
