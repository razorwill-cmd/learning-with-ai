import React, { useEffect, useState } from 'react';
import { Panel } from './Page';
import { notify } from './Toast';
import * as db from '../services/db';

export const BrandingPanel: React.FC = () => {
  const [appName, setAppName] = useState('Learning with AI');
  const [logoUrl, setLogoUrl] = useState('');
  const [tagline, setTagline] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    db.getBranding().then(b => {
      setAppName(b.appName || 'Learning with AI');
      setLogoUrl(b.logoUrl || '');
      setTagline(b.tagline || '');
    }).catch(() => undefined);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await db.saveBranding({
        appName: appName.trim() || 'Learning with AI',
        logoUrl: logoUrl.trim(),
        tagline: tagline.trim(),
      });
      setAppName(saved.appName);
      setLogoUrl(saved.logoUrl);
      setTagline(saved.tagline);
      window.dispatchEvent(new CustomEvent('lwa:branding-changed', { detail: saved }));
      notify('Branding saved.');
    } catch (err: any) {
      notify(err?.message || 'Could not save branding.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="White-label branding">
      <p className="mb-4 text-sm text-brand-text-muted">
        Customize the app name, logo, and login tagline for your school, team, or organization.
      </p>
      <form onSubmit={handleSave} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="brand-name" className="mb-1 block text-xs font-medium text-brand-text-muted">App name</label>
            <input
              id="brand-name"
              type="text"
              value={appName}
              onChange={e => setAppName(e.target.value)}
              placeholder="Learning with AI"
              maxLength={80}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="brand-logo" className="mb-1 block text-xs font-medium text-brand-text-muted">Logo URL (https:// or /path)</label>
            <div className="flex items-center gap-2">
              <input
                id="brand-logo"
                type="text"
                value={logoUrl}
                onChange={e => setLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png"
                maxLength={500}
                className="field flex-1"
              />
              {logoUrl.trim() && (
                <img
                  src={logoUrl.trim()}
                  alt="Logo preview"
                  className="h-9 w-9 flex-shrink-0 rounded-md border border-brand-border object-contain bg-brand-surface-light p-0.5"
                />
              )}
            </div>
          </div>
        </div>
        <div>
          <label htmlFor="brand-tagline" className="mb-1 block text-xs font-medium text-brand-text-muted">Login tagline (optional)</label>
          <input
            id="brand-tagline"
            type="text"
            value={tagline}
            onChange={e => setTagline(e.target.value)}
            placeholder="Internal engineering academy"
            maxLength={140}
            className="field"
          />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary text-xs">
            {saving ? 'Saving…' : 'Save branding'}
          </button>
        </div>
      </form>
    </Panel>
  );
};
