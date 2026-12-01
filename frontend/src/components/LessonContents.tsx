import React, { useEffect, useRef, useState } from 'react';
import { FormattedCodePart as ContentPart } from '../types';
import { CheckIcon } from './icons/CheckIcon';
import { LightBulbIcon } from './icons/LightBulbIcon';
import { PencilIcon } from './icons/PencilIcon';
import { scrollBehavior } from '../lib/motion';

// Practice and example headings belong to the section before them.
const PRACTICE = /^(pause and think|try it( yourself)?|worked example|check your understanding|quick check|your turn)\b/i;
const PREFIX = new RegExp(PRACTICE.source + String.raw`\s*[:.\-–—]?\s*`, 'i');
const THINK = /^(pause and think|check your understanding|quick check)/i;

interface Practice { i: number; prefix: string; rest: string; think: boolean }
interface Section { i: number; title: string; practice: Practice[] }

// The prefix ("Worked example:") becomes an icon on screen; screen readers still hear it.
const practiceOf = (i: number, title: string): Practice => {
  const prefix = title.match(PREFIX)?.[0] || '', rest = title.slice(prefix.length).trim();
  return rest ? { i, prefix, rest, think: THINK.test(title) } : { i, prefix: '', rest: title, think: THINK.test(title) };
};

export const sectionsOf = (parts: ContentPart[]): Section[] => {
  const out: Section[] = [];
  parts.forEach((p, i) => {
    const title = typeof p?.header === 'string' ? p.header.trim() : '';
    if (!title) return;
    if (PRACTICE.test(title) && out.length) out[out.length - 1].practice.push(practiceOf(i, title));
    else out.push({ i, title, practice: [] });
  });
  return out;
};

const activities = (n: number) => `, ${n} ${n === 1 ? 'activity' : 'activities'}`;

// "On this page": the lesson's main sections on a rail, how far you've read, and the practice items of the section
// being read. "Read" means scrolled past; nothing is saved.
export const LessonContents: React.FC<{ parts: ContentPart[]; lessonId: string }> = ({ parts, lessonId }) => {
  const sections = sectionsOf(parts);
  const ids = sections.flatMap(s => [s.i, ...s.practice.map(p => p.i)]);
  // The entry being read: the last heading above the top third of the screen.
  const [reading, setReading] = useState<number | null>(null);
  const [scrolls, setScrolls] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (sections.length < 2) return;
    const update = () => {
      let at = ids[0];
      for (const i of ids) { const el = document.getElementById(`part-${i}`); if (el && el.getBoundingClientRect().top < window.innerHeight / 3) at = i; }
      setReading(at);
    };
    update();
    document.addEventListener('scroll', update, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', update, { capture: true });
  }, [lessonId, ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  // The entry being read stays in view, and the edges fade only when the list has more than it can show.
  useEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const fit = () => setScrolls(ul.scrollHeight > ul.clientHeight + 1);
    fit();
    const item = ul.querySelector<HTMLElement>(`[data-toc="${reading}"]`);
    if (item) {
      const r = item.getBoundingClientRect(), l = ul.getBoundingClientRect();
      if (r.top < l.top || r.bottom > l.bottom) ul.scrollTo({ top: ul.scrollTop + r.top - l.top - ul.clientHeight / 3 });
    }
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [reading]);

  if (sections.length < 2) return null;
  const at = Math.max(0, sections.findIndex(s => s.i === reading || s.practice.some(p => p.i === reading)));
  const jump = (i: number) => document.getElementById(`part-${i}`)?.scrollIntoView({ behavior: scrollBehavior() });

  return (
    <nav className="hidden max-h-[calc(100dvh-190px)] flex-col lg:sticky lg:top-0 lg:flex" aria-label="On this page">
      <div className="flex flex-shrink-0 items-baseline justify-between gap-3">
        <h2 className="text-sm text-brand-text-muted">On this page</h2>
        <p className="text-[13px] tabular-nums text-brand-text-muted"><span className="sr-only">Section </span>{at + 1} of {sections.length}</p>
      </div>
      <div aria-hidden="true" className="mt-2 h-[3px] flex-shrink-0 rounded-full bg-brand-border">
        <div className="h-full rounded-full bg-brand-gold transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((at + 1) / sections.length) * 100}%` }} />
      </div>
      <ul ref={list} className={`-mr-2 mt-3 min-h-0 overflow-y-auto pr-2 ${scrolls ? 'py-2 [mask-image:linear-gradient(to_bottom,transparent,black_10px,black_calc(100%-14px),transparent)]' : ''}`}>
        {sections.map((s, n) => {
          const done = n < at, current = n === at;
          return (
            <li key={s.i} className="relative">
              {/* The rail: from this dot down to the next one. */}
              <span aria-hidden="true" className={`absolute left-[13px] w-px bg-brand-border ${n === 0 ? 'top-[14px]' : 'top-0'} ${n === sections.length - 1 ? 'h-[14px]' : 'bottom-0'}`} />
              <button data-toc={s.i} aria-current={s.i === reading ? 'location' : undefined} onClick={() => jump(s.i)}
                className={`relative flex w-full items-start gap-2.5 rounded-lg py-1.5 pl-1.5 pr-2 text-left text-sm leading-snug ${current ? 'bg-brand-text/[.06] font-medium text-brand-text' : 'text-brand-text-muted hover:text-brand-text'}`}>
                <span aria-hidden="true" className={`mt-[2px] grid h-[15px] w-[15px] flex-shrink-0 place-items-center rounded-full ${done ? 'bg-brand-gold text-brand-ink' : current ? 'border-4 border-brand-gold bg-brand-bg' : 'border-[1.5px] border-brand-text-muted/50 bg-brand-bg'}`}>
                  {done && <CheckIcon className="h-2.5 w-2.5" />}
                </span>
                <span className="line-clamp-2 min-w-0 flex-1">{s.title}</span>
                {!current && s.practice.length > 0 && <span aria-hidden="true" className="mt-px flex flex-shrink-0 items-center gap-0.5 text-xs font-normal text-brand-text-muted"><PencilIcon className="h-3.5 w-3.5" />{s.practice.length}</span>}
                <span className="sr-only">{done ? ', read' : ''}{!current && s.practice.length ? activities(s.practice.length) : ''}</span>
              </button>
              {current && s.practice.length > 0 && (
                <ul className="mb-1 mt-0.5 space-y-0.5">
                  {s.practice.map(p => {
                    const Icon = p.think ? LightBulbIcon : PencilIcon;
                    return (
                      <li key={p.i}>
                        <button data-toc={p.i} aria-current={p.i === reading ? 'location' : undefined} onClick={() => jump(p.i)}
                          className={`flex w-full items-start gap-2 rounded-md py-1 pl-[30px] pr-2 text-left text-[13px] leading-snug ${p.i === reading ? 'text-brand-text' : 'text-brand-text-muted hover:text-brand-text'}`}>
                          <Icon className="mt-px h-4 w-4 flex-shrink-0 text-brand-gold-text" />
                          <span className="line-clamp-2 min-w-0"><span className="sr-only">{p.prefix}</span>{p.rest}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
