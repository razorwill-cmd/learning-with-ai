import type { ForumComment, LearningPlan } from '../types';

export const availability = (item: ForumComment) => {
  if (item.sharedPlanToken) return 'copy';
  if (item.sharedAsCopy) return 'closed';
  return item.sharedPlanTitle ? 'topic' : 'note';
};

export function findShares(items: ForumComment[], filters: {
  query: string; type: string; author: string; sort: string;
}) {
  const words = filters.query.trim().toLowerCase().split(/\s+/);
  return items.filter(item => {
    if (filters.author && filters.author !== item.userId) return false;
    if (filters.type && availability(item) !== filters.type) return false;
    const text = [item.userName, item.sharedPlanTitle, item.sharedPlanTopic, item.sharedPlanDescription, item.content].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a, b) => {
    const pin = Number(!!b.isPlanOfTheWeek) - Number(!!a.isPlanOfTheWeek);
    if (pin) return pin;
    if (filters.sort === 'oldest') return a.createdAt - b.createdAt;
    const delta = (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes);
    return (filters.sort === 'top' && delta) || b.createdAt - a.createdAt;
  });
}

// An editable starting point that doesn't need an AI provider or include learner progress.
export function describePlan(plan: Pick<LearningPlan, 'modules'>) {
  const modules = plan.modules;
  const lessons = modules.reduce((count, m) => count + (m.lessons?.length || 0), 0);
  const outline = modules.slice(0, 3).map(m => m.title).join(' · ');
  const size = [modules.length + (modules.length === 1 ? ' module' : ' modules'),
    lessons && lessons + (lessons === 1 ? ' lesson' : ' lessons')].filter(Boolean).join(' · ');
  return (outline ? size + ' — ' + outline + (modules.length > 3 ? '…' : '') : size).slice(0, 2000);
}
