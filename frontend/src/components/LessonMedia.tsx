import React, { useEffect, useId, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { FormattedCodePart } from '../types';
import { depthAvailable, webglSupported } from '../lib/depth';
import { DepthViewer } from './DepthViewer';
import { Skeleton } from '@/src/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

// Theme colors as hex, which Mermaid needs for its own shading.
const token = (name: string, el: Element = document.documentElement) => '#' + getComputedStyle(el).getPropertyValue(`--${name}`).trim().split(/\s+/).map(n => Number(n).toString(16).padStart(2, '0')).join('');
const themeKey = () => `${document.documentElement.dataset.theme || ''}/${document.documentElement.dataset.accent || ''}`; // diagrams use both

// Re-renders when the light or dark theme changes.
const useThemeKey = () => {
  const [key, setKey] = useState(themeKey);
  useEffect(() => {
    const mo = new MutationObserver(() => setKey(themeKey()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    return () => mo.disconnect();
  }, []);
  return key;
};

const Caption: React.FC<{ children: React.ReactNode }> = ({ children }) => <figcaption className="mt-3 text-sm leading-relaxed text-brand-text-muted">{children}</figcaption>;

// Keep only Mermaid's own #id-scoped CSS rules and strip @import/url() so diagram directives cannot style the rest of the page.
const scopeSvgStyles = (svg: string, id: string): string => svg.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
  const safe = css
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/([^{}@]+)\{([^{}]*)\}/g, (_r, sel: string, body: string) => {
      const parts = sel.split(',').map(s => s.trim()).filter(s => s.startsWith(`#${id}`));
      return parts.length ? `${parts.join(', ')}{${body}}` : '';
    });
  return `<style>${safe}</style>`;
});

// Mermaid is large, so it loads only when a lesson has a diagram. A diagram that does not parse is left out.
export const Diagram: React.FC<{ code: string; caption?: string }> = ({ code, caption }) => {
  const id = 'd' + useId().replace(/[^\w]/g, '');
  const theme = useThemeKey();
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    let live = true;
    setFailed(false);
    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        const c = (name: string) => token(name, box.current ?? undefined); // the figure's own colors (light on the course book's paper)
        mermaid.initialize({
          startOnLoad: false, securityLevel: 'strict', theme: 'base', htmlLabels: false, // plain SVG text, which the sanitizer keeps fontFamily: 'Geist Variable, system-ui, sans-serif',
          flowchart: { htmlLabels: false, curve: 'basis' },
          themeVariables: {
            background: c('surface'), primaryColor: c('surface-2'), primaryTextColor: c('text'), primaryBorderColor: c('accent'),
            secondaryColor: c('well'), tertiaryColor: c('well'), lineColor: c('muted'), textColor: c('text'),
            edgeLabelBackground: c('surface'), clusterBkg: c('well'), clusterBorder: c('border'), fontSize: '15px',
            actorBkg: c('surface-2'), actorBorder: c('accent'), actorTextColor: c('text'), signalColor: c('muted'), signalTextColor: c('text'),
            noteBkgColor: c('well'), noteTextColor: c('text'), noteBorderColor: c('amber'),
            cScale0: c('accent'), cScaleLabel0: c('ink'), cScale1: c('amber'), cScaleLabel1: c('ink'), cScale2: c('surface-2'), cScaleLabel2: c('text'),
          },
        });
        if (!(await mermaid.parse(code, { suppressErrors: true }))) throw new Error('bad diagram');
        const out = await mermaid.render(id, code);
        if (live) setSvg(scopeSvgStyles(DOMPurify.sanitize(out.svg, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['style'] }), id));
      } catch {
        document.getElementById('d' + id)?.remove(); // Mermaid's leftover error box
        if (live) setFailed(true);
      }
    })();
    return () => { live = false; };
  }, [code, theme, id]);
  if (failed) return null;
  return (
    <figure ref={box} className="sheen rounded-xl border border-brand-border bg-brand-surface p-5">
      {svg ? <div role="img" aria-label={caption || 'Diagram'} className="flex justify-center overflow-x-auto [&_svg]:h-auto [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        : <Skeleton className="h-40 rounded-xl" aria-label="Loading diagram" />}
      {caption && <Caption>{caption}</Caption>}
    </figure>
  );
};

const allowedImage = (src: string) => /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(src);
const httpLink = (u: string) => /^https?:\/\//.test(u) ? u : undefined;

// eager: load now rather than when scrolled into view (the course book is printed without scrolling).
export const LessonImage: React.FC<{ image: NonNullable<FormattedCodePart['image']>; eager?: boolean }> = ({ image, eager = false }) => {
  const [broken, setBroken] = useState(false);
  const [can3d, setCan3d] = useState(false);
  const [view3d, setView3d] = useState(false);
  useEffect(() => { setBroken(false); setView3d(false); }, [image.src]);
  useEffect(() => {
    if (eager || !webglSupported()) return;
    let live = true;
    depthAvailable().then(ok => { if (live) setCan3d(ok); });
    return () => { live = false; };
  }, [eager]);
  if (broken || !allowedImage(image.src)) return null;
  const mediaUrl = `/api/media?u=${encodeURIComponent(image.src)}`;
  const depthUrl = `/api/depth?u=${encodeURIComponent(image.src)}`;
  return (
    <figure className="overflow-hidden rounded-xl border border-brand-border bg-brand-surface">
      {view3d ? (
        <DepthViewer imageUrl={mediaUrl} depthUrl={depthUrl} alt={image.caption} onClose={() => setView3d(false)} />
      ) : (
        <div className="relative">
          <img src={mediaUrl} alt={image.caption} loading={eager ? 'eager' : 'lazy'} onError={() => setBroken(true)} className="mx-auto max-h-[520px] w-auto max-w-full bg-white object-contain" />
          {can3d && (
            <Tooltip><TooltipTrigger asChild><button
              type="button"
              onClick={() => setView3d(true)}
              className="absolute right-3 top-3 rounded-lg border border-brand-border bg-brand-surface/90 px-2.5 py-1 text-xs font-medium text-brand-text shadow-sm backdrop-blur transition hover:border-brand-accent hover:text-brand-accent"
             
            >
              View in 3D
            </button></TooltipTrigger><TooltipContent>Explore this picture as an interactive 3D depth scene</TooltipContent></Tooltip>
          )}
        </div>
      )}
      <div className="px-5 pb-4"><Caption>{image.caption} <span className="whitespace-nowrap">From Wikipedia: <a href={httpLink(image.page)} target="_blank" rel="noopener noreferrer" className="underline decoration-brand-border underline-offset-2 hover:text-brand-text">{image.article}</a></span></Caption></div>
    </figure>
  );
};

export const LessonVideo: React.FC<{ video: NonNullable<FormattedCodePart['video']>; note?: string }> = ({ video, note }) => {
  if (!/^[\w-]{11}$/.test(video.id)) return null;
  return (
    <figure className="overflow-hidden rounded-xl border border-brand-border bg-brand-surface">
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
