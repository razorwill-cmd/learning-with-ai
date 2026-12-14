import crypto from 'node:crypto';
import { pool } from './database';
import { IconBackground, assetUrl, assetVersions, parseIconBackground } from './brandAssets';

// App settings an admin changes from the Admin page. Secret values (API keys) are encrypted with a
// key derived from JWT_SECRET, so a database dump alone does not reveal them. If JWT_SECRET
// changes, saved secrets can no longer be read and have to be entered again.
const key = () => crypto.createHash('sha256').update(`app-settings:${process.env.JWT_SECRET}`).digest();

const seal = (text: string): string => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), body.toString('base64')].join('.');
};
const open = (stored: string): string | null => {
  try {
    const [v, iv, tag, body] = stored.split('.');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
};

export const getSecret = async (name: string): Promise<string | null> => {
  const [rows]: any[] = await pool.query('SELECT value FROM app_settings WHERE name = ?', [name]);
  if (!rows.length) return null;
  const value = open(rows[0].value);
  if (value === null) console.error(`[settings] ${name} could not be read (JWT_SECRET changed?); enter it again on the Admin page.`);
  return value;
};
export const setSecret = async (name: string, value: string): Promise<void> => {
  await pool.query('INSERT INTO app_settings (name, value, updatedAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updatedAt = VALUES(updatedAt)', [name, seal(value), Date.now()]);
};
export const deleteSetting = async (name: string): Promise<void> => { await pool.query('DELETE FROM app_settings WHERE name = ?', [name]); };

// Plain settings (not secret), such as who may sign up.
export const getSetting = async (name: string): Promise<string | null> => {
  const [rows]: any[] = await pool.query('SELECT value FROM app_settings WHERE name = ?', [name]);
  return rows.length ? String(rows[0].value) : null;
};
export const setSetting = async (name: string, value: string): Promise<void> => {
  await pool.query('INSERT INTO app_settings (name, value, updatedAt) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updatedAt = VALUES(updatedAt)', [name, value, Date.now()]);
};

// Live chat is off by default; admins can toggle it in the Admin panel or set LIVE_CHAT=on in .env.
export const isLiveChatEnabled = async (): Promise<boolean> => {
  const saved = await getSetting('live_chat');
  if (saved === 'on') return true;
  if (saved === 'off') return false;
  return (process.env.LIVE_CHAT || '').trim().toLowerCase() === 'on';
};

export const setLiveChatEnabled = async (enabled: boolean): Promise<void> => {
  await setSetting('live_chat', enabled ? 'on' : 'off');
};

// Learners may start Inbox conversations with admins unless an admin turns it off (on by default).
export const learnerConversationsAllowed = async (): Promise<boolean> => (await getSetting('learner_conversations')) !== 'off';
export const setLearnerConversationsAllowed = async (on: boolean): Promise<void> => {
  await setSetting('learner_conversations', on ? 'on' : 'off');
};

// Dev Mode HUD on the frontend is off by default; admins can toggle it on/off in the Admin Console.
export const isDevModeEnabled = async (): Promise<boolean> => (await getSetting('dev_mode')) === 'on';
export const setDevModeEnabled = async (enabled: boolean): Promise<void> => {
  await setSetting('dev_mode', enabled ? 'on' : 'off');
};

export interface BrandingConfig {
  appName: string;
  tagline: string;
  logoUrl: string;
  logoDarkUrl: string;
  iconBackground: IconBackground;
}

const DEFAULT_APP_NAME = 'Learning with AI';

// An old Logo URL setting (from before uploads), still honoured until a logo is uploaded.
const safeLogoUrl = (raw: unknown): string => {
  const s = typeof raw === 'string' ? raw.trim().slice(0, 500) : '';
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
};

const iconBackgroundOrWhite = (raw: string | null): IconBackground => {
  try {
    return parseIconBackground(raw);
  } catch {
    return 'white';
  }
};

export const getBranding = async (): Promise<BrandingConfig> => {
  const [name, legacyLogo, tagline, bg, versions] = await Promise.all([
    getSetting('brand_name'),
    getSetting('brand_logo_url'),
    getSetting('brand_tagline'),
    getSetting('brand_icon_bg'),
    assetVersions(),
  ]);
  const logo = versions.logo, dark = versions['logo-dark'];
  return {
    appName: (name || '').trim() || DEFAULT_APP_NAME,
    tagline: (tagline || '').trim(),
    logoUrl: logo ? assetUrl('logo', logo) : safeLogoUrl(legacyLogo),
    logoDarkUrl: logo && dark ? assetUrl('logo-dark', dark) : '',
    iconBackground: iconBackgroundOrWhite(bg),
  };
};

// Name and tagline. The logo has its own routes; an old client that still sends logoUrl sets the legacy address.
export const setBranding = async (input: { appName?: unknown; tagline?: unknown; logoUrl?: unknown }): Promise<BrandingConfig> => {
  const appName = (typeof input.appName === 'string' ? input.appName.trim().slice(0, 80) : '') || DEFAULT_APP_NAME;
  const tagline = typeof input.tagline === 'string' ? input.tagline.trim().slice(0, 160) : '';
  await Promise.all([
    setSetting('brand_name', appName),
    setSetting('brand_tagline', tagline),
    ...(typeof input.logoUrl === 'string' ? [setSetting('brand_logo_url', safeLogoUrl(input.logoUrl))] : []),
  ]);
  return getBranding();
};
