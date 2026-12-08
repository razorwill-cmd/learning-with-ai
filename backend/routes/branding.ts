import express from 'express';
import { AssetError, AssetName, assetVersions, buildManifest, decodeAsset, deleteAllAssets, parseIconBackground, readAsset, saveAssets } from '../services/brandAssets';
import { getBranding, setBranding } from '../services/settings';
import { adminMiddleware, authMiddleware } from './shared';

// White-label branding: the name and tagline, and the uploaded logo with its favicon and phone icons.
const ASSET_FILE = /^(logo|logo-dark|favicon|icon-192|icon-512)\.png$/;
const notFound = (res: express.Response) => res.status(404).json({ message: 'Not found.' });

const sendPng = (res: express.Response, data: Buffer, cacheControl: string) => {
  res.set({
    'Content-Type': 'image/png',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
    'Cache-Control': cacheControl,
  });
  res.send(data);
};

// The fixed addresses index.html links to: revalidated on each load, so a new logo shows without a new build.
const stableIcon = (name: AssetName): express.RequestHandler => async (req, res, next) => {
  try {
    const asset = await readAsset(name);
    if (!asset) return res.redirect(302, '/icon.svg');
    const etag = `"${asset.updatedAt}"`;
    res.set('ETag', etag);
    const sent = (req.get('If-None-Match') || '').split(',').map(t => t.trim().replace(/^W\//, ''));
    if (sent.includes(etag)) return res.set('Cache-Control', 'no-cache').status(304).end();
    sendPng(res, asset.data, 'no-cache');
  } catch (error) {
    next(error);
  }
};

export const mountBrandingRoutes = (app: express.Express) => {
  app.get('/api/branding', async (_req, res, next) => {
    try { res.json(await getBranding()); } catch (error) { next(error); }
  });
  app.put('/api/admin/branding', authMiddleware, adminMiddleware, async (req, res, next) => {
    try { res.json(await setBranding(req.body || {})); } catch (error) { next(error); }
  });

  app.put('/api/admin/branding/logo', authMiddleware, adminMiddleware, async (req, res, next) => {
    try {
      const body = req.body || {};
      const assets: Partial<Record<AssetName, Buffer | null>> = {
        logo: decodeAsset('logo', body.logo),
        favicon: decodeAsset('favicon', body.favicon),
        'icon-192': decodeAsset('icon-192', body.icon192),
        'icon-512': decodeAsset('icon-512', body.icon512),
      };
      if (body.logoDark === null) assets['logo-dark'] = null;
      else if (body.logoDark !== undefined) assets['logo-dark'] = decodeAsset('logo-dark', body.logoDark);
      await saveAssets(assets, parseIconBackground(body.iconBackground));
      res.json(await getBranding());
    } catch (error) {
      if (error instanceof AssetError) return res.status(400).json({ message: error.message });
      next(error);
    }
  });
  app.delete('/api/admin/branding/logo', authMiddleware, adminMiddleware, async (_req, res, next) => {
    try {
      await deleteAllAssets();
      res.json(await getBranding());
    } catch (error) {
      next(error);
    }
  });

  // Before /api/branding/:file, so these names are never read as files.
  app.get('/api/branding/favicon', stableIcon('favicon'));
  app.get('/api/branding/apple-touch-icon', stableIcon('icon-192'));
  app.get('/api/branding/manifest.webmanifest', async (_req, res, next) => {
    try {
      const [branding, versions] = await Promise.all([getBranding(), assetVersions()]);
      res.set({ 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.send(JSON.stringify(buildManifest(branding.appName, versions, branding.iconBackground)));
    } catch (error) {
      next(error);
    }
  });

  // Versioned addresses (?v=<updatedAt>): a new upload gets a new address, so these can be cached for good.
  app.get('/api/branding/:file', async (req, res, next) => {
    try {
      const m = ASSET_FILE.exec(req.params.file);
      const asset = m ? await readAsset(m[1] as AssetName) : null;
      if (!asset) return notFound(res);
      sendPng(res, asset.data, 'public, max-age=31536000, immutable');
    } catch (error) {
      next(error);
    }
  });
};
