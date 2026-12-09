// Search across what the app already has in the browser: courses, every lesson's text, and notes.
// The index is built when search opens (and again only if the plans or notes change while it is open); each
// keystroke only scans it.
import { LearningPlan, Lesson, Note } from '../types';
import { lessonLock, planPercent, shortTitle } from './progress';
export { lessonLock };

export type Kind = 'course' | 'lesson' | 'note';
export interface Entry {
  kind: Kind;
  key: string;
  title: string;
  text: string; // what is searched besides the title, as plain text
  sub: string; // the line under the title: "Course · Module 2", "40% complete", a date
  low: string; // title, text and context, lower case, for matching
  lowOwn: string; // title and text only: at least one word must be here
  lowTitle: string;
  lock: string | null; // why a lesson can't be opened yet (the course page's wording)
  plan?: LearningPlan;
  lesson?: Lesson;
  note?: Note;
}
export interface Hit { entry: Entry; titleMatch: boolean; snippet: string }
export interface Results { courses: Hit[]; lessons: Hit[]; notes: Hit[]; more: { courses: number; lessons: number; notes: number } }

export const LIMITS = { courses: 5, lessons: 8, notes: 5 };
export const MIN_QUERY = 2;

// Markdown marks and link targets would match nonsense ("http", "**"), so only the words a reader sees count.
// Marks are removed only where Markdown puts them, so snake_case, C# and 2*3 keep their characters.
const plain = (s = '') => s
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links and images keep their text
  .replace(/^[ \t]{0,3}(#{1,6}|>|[-*+]|\d+\.)[ \t]+/gm, '') // header, quote and list marks at line starts
  .replace(/(^|[^\w])(\*\*|__|~~|`|\*|_)(?=\S)([^\n]*?\S)\2(?!\w)/gm, '$1$3') // emphasis and inline code around words (not __init__)
  .replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();

// Lessons can come from hand-edited backups, so nothing here trusts a part's shape: anything that isn't text
// is skipped, and one odd lesson can never break search (or the page around it).
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((o): o is string => typeof o === 'string') : []);
const partText = (p: unknown): string[] => {
  if (!p || typeof p !== 'object') return [];
  const x = p as Record<string, unknown>;
  const body = x.type === 'explanation' || x.type === 'exercise' ? plain(str(x.content)) : x.type === 'code' ? str(x.content) : '';
  const media = (v: unknown, k: string) => (v && typeof v === 'object' ? str((v as Record<string, unknown>)[k]) : '');
  return [str(x.header), body, str(x.question), ...strings(x.options), str(x.caption), media(x.image, 'caption'), media(x.video, 'title')];
};

// Title aside: description, section headers, explanation text, code, and the questions and options of exercises
// (in the lesson's text and its separate knowledge-check exercises).
export const lessonText = (lesson: Lesson): string => {
  const parts: unknown[] = [...(Array.isArray(lesson.contentParts) ? lesson.contentParts : []), ...(Array.isArray(lesson.exercises) ? lesson.exercises : [])];
  return [str(lesson.description), ...parts.flatMap(partText)].filter(Boolean).join(' · ');
};
const safeText = (lesson: Lesson): string => { try { return lessonText(lesson); } catch { return ''; } };

// `context` is searched but never shown in a snippet: a lesson's course and module names, so "rust ownership" narrows.
const entry = (e: Omit<Entry, 'low' | 'lowOwn' | 'lowTitle'>, context = ''): Entry => {
  const lowOwn = `${e.title}\n${e.text}`.toLowerCase();
  return { ...e, lowTitle: e.title.toLowerCase(), lowOwn, low: context ? `${lowOwn}\n${context.toLowerCase()}` : lowOwn };
};

export const buildIndex = (plans: LearningPlan[], notes: Note[]): Entry[] => {
  const out: Entry[] = [];
  for (const plan of plans) out.push(entry({ kind: 'course', key: plan.id, title: plan.title, text: plan.topic || '', sub: `${planPercent(plan)}% complete`, lock: null, plan }));
  for (const plan of plans) plan.modules.forEach((m, mi) => (m.lessons || []).forEach((lesson, li) =>
    out.push(entry({ kind: 'lesson', key: lesson.id, title: str(lesson.title), text: safeText(lesson), sub: `${shortTitle(plan.title)} · Module ${mi + 1}${lesson.contentParts?.length || lesson.hasContent ? '' : ' · Not written yet'}`, lock: lessonLock(plan, mi, li), plan, lesson }, `${plan.title}\n${m.title}`))));
  for (const note of [...notes].sort((a, b) => b.createdAt - a.createdAt))
    out.push(entry({ kind: 'note', key: note.id, title: str(note.title), text: str(note.content), sub: new Date(note.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }), lock: null, note }));
  return out;
};

export const termsOf = (query: string): string[] => [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];

// A short piece of text around the first match, cut at word edges.
export const snippet = (text: string, terms: string[], width = 140): string => {
  const low = text.toLowerCase();
  const at = Math.min(...terms.map(t => low.indexOf(t)).filter(i => i >= 0), Infinity);
  let start = at === Infinity ? 0 : Math.max(0, at - 40);
  let end = Math.min(text.length, start + width);
  if (start > 0) { const sp = text.indexOf(' ', start); if (sp > -1 && sp < (at === Infinity ? end : at)) start = sp + 1; }
  if (end < text.length) { const sp = text.lastIndexOf(' ', end); if (sp > start + 40) end = sp; }
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
};

// Every word must appear (in the title or the text); results whose title has every word come first.
export const searchIndex = (index: Entry[], query: string): Results | null => {
  const terms = termsOf(query);
  if (query.trim().length < MIN_QUERY || !terms.length) return null;
  const found: Record<Kind, Hit[]> = { course: [], lesson: [], note: [] };
  for (const e of index) {
    if (!terms.every(t => e.low.includes(t)) || !terms.some(t => e.lowOwn.includes(t))) continue; // a course name alone lists the course, not every lesson in it
    const titleMatch = terms.every(t => e.lowTitle.includes(t));
    found[e.kind].push({ entry: e, titleMatch, snippet: '' });
  }
  // Snippets only for what is shown: a common word can match most of a large library.
  const take = (hits: Hit[], n: number) => [...hits].sort((a, b) => Number(b.titleMatch) - Number(a.titleMatch)).slice(0, n)
    .map(h => ({ ...h, snippet: h.entry.kind === 'note' || !h.titleMatch ? snippet(h.entry.text, terms) : '' }));
  return {
    courses: take(found.course, LIMITS.courses), lessons: take(found.lesson, LIMITS.lessons), notes: take(found.note, LIMITS.notes),
    more: { courses: Math.max(0, found.course.length - LIMITS.courses), lessons: Math.max(0, found.lesson.length - LIMITS.lessons), notes: Math.max(0, found.note.length - LIMITS.notes) },
  };
};

// Splits text into plain and matched pieces for highlighting; the words are used as plain text, never as patterns.
export const pieces = (text: string, terms: string[]): { text: string; hit: boolean }[] => {
  if (!terms.length || !text) return [{ text, hit: false }];
  const escaped = [...terms].sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.split(new RegExp(`(${escaped.join('|')})`, 'gi')).filter(Boolean).map(p => ({ text: p, hit: terms.includes(p.toLowerCase()) }));
};
