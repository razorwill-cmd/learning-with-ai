import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Panel } from './Page';
import { notify } from './Toast';
import * as db from '../services/db';
import { LogoCropper } from './branding/LogoCropper';
import { BrandPreview } from './branding/BrandPreview';
import { Crop, IconBackground, backgroundFill, fitCrop, rgbTripletToHex } from '../lib/logoGeometry';
import { ACCEPTED, LoadedImage, accentTriplet, loadImage, renderIcon, renderLogo, toPng } from '../lib/logoImage';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Toggle } from '@/src/components/ui/toggle';

const DEFAULT_NAME = 'Learning with AI';
const PREVIEW = 128;  // the preview tiles are small: drawing them at 128 px keeps dragging smooth; Save draws full size

interface Slot { source: LoadedImage | null; crop: Crop; removed: boolean; error: string }
const EMPTY: Slot = { source: null, crop: { zoom: 1, cx: 0, cy: 0 }, removed: false, error: '' };
const filled = (source: LoadedImage): Slot => ({ ...EMPTY, source, crop: fitCrop(source.size) });

const BACKGROUNDS: [IconBackground | 'custom', string][] = [['none', 'None'], ['white', 'White'], ['accent', 'Accent'], ['custom', 'Custom']];

// The stored logo, read back into its slot, so changing only the background or the dark version can redraw
// every image. Same-site addresses only (an old Logo URL on another site isn't loaded).
const loadStored = async (url: string): Promise<LoadedImage | null> => {
  if (!url.startsWith('/') || url.startsWith('//')) return null;
  const res = await fetch(url, { credentials: 'same-origin' });
  return res.ok ? loadImage(await res.blob()) : null;
};

const SlotView: React.FC<{
  id: 'logo' | 'logo-dark'; title: string; uploadLabel: string; cropLabel: string; slot: Slot; disabled?: boolean; canRemove: boolean;
  onFile: (file: File) => void; onCrop: (c: Crop) => void; onRemove: () => void;
}> = ({ id, title, uploadLabel, cropLabel, slot, disabled, canRemove, onFile, onCrop, onRemove }) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <div className="flex flex-wrap items-start gap-4">
        {slot.source ? (
          <LogoCropper source={slot.source} crop={slot.crop} onChange={onCrop} label={cropLabel} />
        ) : (
          <div className="grid h-[220px] w-[220px] place-items-center rounded-[10px] border border-dashed border-brand-border p-6 text-center text-xs text-brand-text-muted">
            {disabled ? 'Upload a logo first.' : 'PNG, JPEG, WebP, GIF or SVG, up to 10 MB. Square works best.'}
          </div>
        )}
        <div className="flex flex-col gap-2">
          <input
            ref={input}
            type="file"
            accept={ACCEPTED}
            data-slot={id}
            disabled={disabled}
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';  // choosing the same file again still counts
              if (file) onFile(file);
            }}
          />
          <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" disabled={disabled} onClick={() => input.current?.click()}>{uploadLabel}</Button>
          <Button variant="outline" className="px-3 py-1.5 text-xs" type="button" disabled={disabled || !canRemove} onClick={onRemove}>Remove</Button>
        </div>
      </div>
      {slot.error && <p role="alert" className="mt-2 text-sm text-brand-bad">{slot.error}</p>}
    </div>
  );
};

export const BrandingPanel: React.FC = () => {
  const [appName, setAppName] = useState(DEFAULT_NAME);
  const [tagline, setTagline] = useState('');
  const [main, setMain] = useState<Slot>(EMPTY);
  const [dark, setDark] = useState<Slot>(EMPTY);
  const [storedLogo, setStoredLogo] = useState(false);  // a logo is saved (even one this page couldn't load)
  const [bg, setBg] = useState<IconBackground>('white');
  const [custom, setCustom] = useState('');
  const [logoChanged, setLogoChanged] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    db.getBranding().then(async b => {
      if (!live) return;
      setAppName(b.appName || DEFAULT_NAME);
      setTagline(b.tagline || '');
      setBg(b.iconBackground);
      if (b.iconBackground.startsWith('#')) setCustom(b.iconBackground);
      setStoredLogo(Boolean(b.logoUrl));
      const [m, d] = await Promise.all([b.logoUrl, b.logoDarkUrl].map(u => (u ? loadStored(u).catch(() => null) : null)));
      if (!live) return;
      // Leave a slot alone if the admin already chose or removed something while it loaded.
      if (m) setMain(s => (s.source || s.removed ? s : filled(m)));
      if (d) setDark(s => (s.source || s.removed ? s : filled(d)));
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  // A careful crop is work to lose: closing or reloading the tab asks first while the logo is unsaved.
  const unsaved = logoChanged && (Boolean(main.source) || main.removed);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const accent = accentTriplet();
  const preview = useMemo(() => {
    if (!main.source) return { logo: null, logoDark: null, favicon: null, phoneIcon: null };
    const logo = renderLogo(main.source, main.crop, PREVIEW);
    return {
      logo: toPng(logo),
      logoDark: dark.source ? toPng(renderLogo(dark.source, dark.crop, PREVIEW)) : null,
      favicon: toPng(renderLogo(main.source, main.crop, 64)),
      phoneIcon: toPng(renderIcon(logo, PREVIEW, backgroundFill(bg, accent))),
    };
  }, [main.source, main.crop, dark.source, dark.crop, bg, accent]);

  const choose = (setSlot: React.Dispatch<React.SetStateAction<Slot>>) => async (file: File) => {
    try {
      const source = await loadImage(file);
      setSlot(filled(source));
      setLogoChanged(true);
    } catch (err: any) {
      setSlot(s => ({ ...s, error: err?.message || 'That file isn’t an image this browser can read.' }));
    }
  };
  const recrop = (setSlot: React.Dispatch<React.SetStateAction<Slot>>) => (crop: Crop) => {
    setSlot(s => ({ ...s, crop }));
    setLogoChanged(true);
  };
  const changeBackground = (next: IconBackground) => {
    setBg(next);
    setLogoChanged(true);
  };

  const saveLogo = async () => {
    if (!main.source) {
      if (main.removed) await db.deleteBrandLogo();
      return;
    }
    const logo = renderLogo(main.source, main.crop, 512);
    const fill = backgroundFill(bg, accentTriplet());
    await db.saveBrandLogo({
      logo: toPng(logo),
      favicon: toPng(renderLogo(main.source, main.crop, 64)),
      icon192: toPng(renderIcon(logo, 192, fill)),
      icon512: toPng(renderIcon(logo, 512, fill)),
      logoDark: dark.source ? toPng(renderLogo(dark.source, dark.crop, 512)) : dark.removed ? null : undefined,
      iconBackground: bg,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (logoChanged) {
        try {
          await saveLogo();
        } catch (err: any) {
          setMain(s => ({ ...s, error: err?.message || 'Could not save the logo.' }));
          return;
        }
      }
      const saved = await db.saveBranding({ appName: appName.trim() || DEFAULT_NAME, tagline: tagline.trim() });
      setAppName(saved.appName);
      setTagline(saved.tagline);
      setStoredLogo(Boolean(saved.logoUrl));
      setLogoChanged(false);
      setMain(s => ({ ...s, removed: false, error: '' }));
      setDark(s => ({ ...s, removed: false, error: '' }));
      window.dispatchEvent(new CustomEvent('lwa:branding-changed', { detail: saved }));
      notify('Branding saved.');
    } catch (err: any) {
      notify(err?.message || 'Could not save branding.');
    } finally {
      setSaving(false);
    }
  };

  const customColour = custom || rgbTripletToHex(accent);
  const isCustom = bg.startsWith('#');

  return (
    <Panel title="White-label branding">
      <p className="mb-4 text-sm text-brand-text-muted">
        Customize the app name, logo, and login tagline for your school, team, or organization.
      </p>
      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="brand-name" className="mb-1 block text-xs font-medium text-brand-text-muted">App name</label>
            <Input
              id="brand-name"
              type="text"
              value={appName}
              onChange={e => setAppName(e.target.value)}
              placeholder={DEFAULT_NAME}
              maxLength={80}
            />
          </div>
          <div>
            <label htmlFor="brand-tagline" className="mb-1 block text-xs font-medium text-brand-text-muted">Login tagline (optional)</label>
            <Input
              id="brand-tagline"
              type="text"
              value={tagline}
              onChange={e => setTagline(e.target.value)}
              placeholder="Internal engineering academy"
              maxLength={140}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <SlotView
            id="logo"
            title="Logo"
            uploadLabel="Upload logo"
            cropLabel="Logo"
            slot={main}
            canRemove={Boolean(main.source) || (storedLogo && !main.removed)}
            onFile={choose(setMain)}
            onCrop={recrop(setMain)}
            onRemove={() => {
              setMain({ ...EMPTY, removed: true });
              setDark({ ...EMPTY, removed: true });  // a dark version needs a main logo
              setLogoChanged(true);
            }}
          />
          <SlotView
            id="logo-dark"
            title="For dark backgrounds (optional)"
            uploadLabel="Upload"
            cropLabel="Dark logo"
            slot={dark}
            disabled={!main.source}
            canRemove={Boolean(dark.source)}
            onFile={choose(setDark)}
            onCrop={recrop(setDark)}
            onRemove={() => {
              setDark({ ...EMPTY, removed: true });
              setLogoChanged(true);
            }}
          />
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Phone icon background</legend>
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-brand-text/[.06] p-0.5 text-xs">
              {BACKGROUNDS.map(([k, label]) => {
                const on = k === 'custom' ? isCustom : bg === k;
                return (
                  <Toggle variant="segmented" pressed={on} size="auto"
                    key={k}
                   
                   
                    onClick={() => changeBackground(k === 'custom' ? (customColour as IconBackground) : k)}
                    className="rounded-md px-3 py-1 font-medium text-brand-text-muted hover:text-brand-text"
                  >
                    {label}
                  </Toggle>
                );
              })}
            </div>
            {isCustom && (
              <input
                type="color"
                aria-label="Custom colour"
                value={bg}
                onChange={e => {
                  setCustom(e.target.value);
                  changeBackground(e.target.value as IconBackground);
                }}
                className="h-8 w-10 cursor-pointer rounded-md border border-brand-border bg-transparent p-0.5"
              />
            )}
          </div>
          <p className="mt-1.5 text-xs text-brand-text-muted">Behind the logo when someone adds the app to a phone home screen.</p>
        </fieldset>

        <div>
          <p className="mb-2 text-sm font-semibold">Preview</p>
          <BrandPreview appName={appName.trim() || DEFAULT_NAME} {...preview} />
        </div>

        <div className="flex justify-end">
          <Button className="text-xs" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save branding'}
          </Button>
        </div>
      </form>
    </Panel>
  );
};
