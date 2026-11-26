import React, { useEffect, useId, useState } from 'react';
import DOMPurify from 'dompurify';
import { FormattedCodePart } from '../types';

// Theme colors as hex, which Mermaid needs for its own shading.
const token = (name: string) => '#' + getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().split(/\s+/).map(n => Number(n).toString(16).padStart(2, '0')).join('');
const themeKey = () => document.documentElement.dataset.theme || '';

// Re-renders when the light or dark theme changes.
const useThemeKey = () => {
  const [key, setKey] = useState(themeKey);
  useEffect(() => {
    const mo = new MutationObserver(() => setKey(themeKey()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return key;
};

const Caption: React.FC<{ children: React.ReactNode }> = ({ children }) => <figcaption className="mt-3 text-sm leading-relaxed text-brand-text-muted">{children}</figcaption>;

// Mermaid is large, so it loads only when a lesson has a diagram. A diagram that does not parse is left out.
export const Diagram: React.FC<{ code: string; caption?: string }> = ({ code, caption }) => {
  const id = 'd' + useId().replace(/[^\w]/g, '');
  const theme = useThemeKey();
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false, securityLevel: 'strict', theme: 'base', htmlLabels: false, // plain SVG text, which the sanitizer keeps fontFamily: 'Geist Variable, system-ui, sans-serif',
          flowchart: { htmlLabels: false, curve: 'basis' },
          themeVariables: {
            background: token('surface'), primaryColor: token('surface-2'), primaryTextColor: token('text'), primaryBorderColor: token('accent'),
            secondaryColor: token('well'), tertiaryColor: token('well'), lineColor: token('muted'), textColor: token('text'),
            edgeLabelBackground: token('surface'), clusterBkg: token('well'), clusterBorder: token('border'), fontSize: '15px',
            actorBkg: token('surface-2'), actorBorder: token('accent'), actorTextColor: token('text'), signalColor: token('muted'), signalTextColor: token('text'),
            noteBkgColor: token('well'), noteTextColor: token('text'), noteBorderColor: token('amber'),
            cScale0: token('accent'), cScaleLabel0: token('ink'), cScale1: token('amber'), cScaleLabel1: token('ink'), cScale2: token('surface-2'), cScaleLabel2: token('text'),
          },
        });
        if (!(await mermaid.parse(code, { suppressErrors: true }))) throw new Error('bad diagram');
        const out = await mermaid.render(id, code);
        if (live) setSvg(DOMPurify.sanitize(out.svg, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['style'] }));
      } catch {
        document.getElementById('d' + id)?.remove(); // Mermaid's leftover error box
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; };
  }, [code, theme, id]);
  if (failed) return null;
  return (
    <figure className="rounded-3xl border border-brand-border bg-brand-surface p-5">
      {svg ? <div role="img" aria-label={caption || 'Diagram'} className="flex justify-center overflow-x-auto [&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        : <div className="h-40 animate-pulse rounded-2xl bg-brand-well" aria-label="Loading diagram" />}
      {caption && <Caption>{caption}</Caption>}
    </figure>
  );
};

const allowedImage = (src: string) => /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(src);
const httpLink = (u: string) => /^https?:\/\//.test(u) ? u : undefined;

export const LessonImage: React.FC<{ image: NonNullable<FormattedCodePart['image']> }> = ({ image }) => {
  const [broken, setBroken] = useState(false);
  if (broken || !allowedImage(image.src)) return null;
  return (
    <figure className="overflow-hidden rounded-3xl border border-brand-border bg-brand-surface">
      <img src={`/api/media?u=${encodeURIComponent(image.src)}`} alt={image.caption} loading="lazy" onError={() => setBroken(true)} className="mx-auto max-h-[520px] w-auto max-w-full bg-white object-contain" />
      <div className="px-5 pb-4"><Caption>{image.caption} <span className="whitespace-nowrap">From Wikipedia: <a href={httpLink(image.page)} target="_blank" rel="noopener noreferrer" className="underline decoration-brand-border underline-offset-2 hover:text-brand-text">{image.article}</a></span></Caption></div>
    </figure>
  );
};

export const LessonVideo: React.FC<{ video: NonNullable<FormattedCodePart['video']>; note?: string }> = ({ video, note }) => {
  if (!/^[\w-]{11}$/.test(video.id)) return null;
  return (
    <figure className="overflow-hidden rounded-3xl border border-brand-border bg-brand-surface">
      <div className="aspect-video w-full bg-black">
        <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${video.id}?rel=0`} title={video.title} loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      </div>
      <div className="px-5 pb-4">
        <Caption><span className="font-medium text-brand-text">{video.title}</span>{video.channel && <> · {video.channel}</>}{note && <span className="mt-1 block">{note}</span>}</Caption>
      </div>
    </figure>
  );
};
