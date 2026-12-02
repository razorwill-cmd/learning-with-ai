import { PlanPreferences } from '../types';

const LEVEL = { new: 'New to the subject. Assume no prior knowledge and define every term.', some: 'Knows some basics. Recap briefly, then build on them.', experienced: 'Experienced. Skip introductions and focus on advanced, less obvious material.' };
const MODULES = { overview: '3-4', standard: '6-8', deep: '9-12' };
const LESSONS = { overview: '3-4', standard: '6-8', deep: '6-8' };
// Stored as 10, 20 or 40 (short, standard, long); lessons now take about twice that to work through.
const WORDS = { 10: '2,500-3,500', 20: '5,000-6,000', 40: '7,000-8,000' };
const MINUTES = { 10: 20, 20: 40, 40: 60 };
// The low end of the length asked for, in words (5,000 without preferences, as in the lesson instructions).
export const lessonWords = (v: unknown): number => ({ 10: 2500, 20: 5000, 40: 7000 }[cleanPreferences(v)?.minutes ?? 20]);

// Accepts only known answers. Anything else means "no preferences".
export const cleanPreferences = (v: any): PlanPreferences | null => {
  if (!v || typeof v !== 'object') return null;
  if (!Object.keys(LEVEL).includes(v.level) || !Object.keys(MODULES).includes(v.depth) || ![10, 20, 40].includes(v.minutes)) return null;
  return { level: v.level, minutes: v.minutes, depth: v.depth, goal: typeof v.goal === 'string' ? v.goal.replace(/[<>\r\n]+/g, ' ').trim().slice(0, 300) : '' };
};

// Added to a request so the course fits this learner.
export const profile = (v: unknown, part: 'plan' | 'lessons' | 'content' | 'practice'): string => {
  const p = cleanPreferences(v);
  if (!p) return '';
  const lines = [`Level: ${LEVEL[p.level]}`];
  if (p.goal) lines.push(`Their goal, in their own words: "${p.goal}"`);
  if (part === 'plan') lines.push(`Number of modules: ${MODULES[p.depth]}. Start at their level rather than always from the beginning.`);
  if (part === 'lessons') lines.push(`Number of lessons: ${LESSONS[p.depth]}, each taking about ${MINUTES[p.minutes]} minutes to work through.`);
  if (part === 'content') lines.push(`Length: about ${WORDS[p.minutes]} words in total, taking about ${MINUTES[p.minutes]} minutes to work through.`);
  return `\n\n<learner_profile>\nThis overrides any general length, count or difficulty guidance.\n${lines.join('\n')}\n</learner_profile>`;
};
