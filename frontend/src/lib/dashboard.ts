import type { HeatmapData } from '../services/db';
import type { LearningPlan } from '../types';

export const labels = {
  today: 'Today and continue learning', week: 'Daily goal and week', courses: 'Your plans',
  coach: 'Study coach and review', mastery: 'Module mastery', achievements: 'Achievements',
  activity: 'Study activity', community: 'Trending discussions', scores: 'Best quiz scores',
};
export type Widget = keyof typeof labels;
export interface Tile { id: Widget; hidden: boolean; wide: boolean }
export const defaults = (): Tile[] => (Object.keys(labels) as Widget[]).map(id => ({
  id, hidden: false, wide: id === 'courses' || id === 'community',
}));

// Reorder only the displayed slots so hidden sections keep their saved positions.
export function reorderTiles(items: Tile[], from: Widget, to: Widget, includeHidden: boolean) {
  const slots = includeHidden ? [...items] : items.filter(tile => !tile.hidden);
  const start = slots.findIndex(tile => tile.id === from);
  const end = slots.findIndex(tile => tile.id === to);
  if (start < 0 || end < 0 || start === end) return items;
  slots.splice(end, 0, ...slots.splice(start, 1));
  let index = 0;
  return includeHidden ? slots : items.map(tile => tile.hidden ? tile : slots[index++]);
}

// Ignore stale IDs and duplicates and append widgets introduced after a layout was saved.
export function readLayout(raw: string | null): Tile[] {
  let entries: unknown;
  try { entries = JSON.parse(raw || 'null'); } catch { return defaults(); }
  if (!Array.isArray(entries)) return defaults();
  const remaining = new Map(defaults().map(tile => [tile.id, tile]));
  const result: Tile[] = [];
  for (const item of entries) {
    const original = remaining.get(item?.id);
    if (!original) continue;
    result.push({ ...original, hidden: item.hidden === true, wide: typeof item.wide === 'boolean' ? item.wide : original.wide });
    remaining.delete(original.id);
  }
  // Before scores had their own tile, hiding mastery also hid the chart.
  if (remaining.has('scores') && result.some(t => t.id === 'mastery' && t.hidden)) {
    remaining.get('scores')!.hidden = true;
  }
  result.push(...remaining.values());
  return result.some(item => !item.hidden) ? result : defaults();
}

// Keep a saved chart preference even if the learner temporarily has too few scores.
export function availableLayout(layout: Tile[], hasScores: boolean) {
  if (hasScores) return layout;
  const available = layout.filter(t => t.id !== 'scores');
  return available.some(t => !t.hidden) ? available : defaults().filter(t => t.id !== 'scores');
}

export function compareWeeks(cells: HeatmapData['cells']) {
  const recent = cells.slice(-7);
  const previous = cells.slice(-14, -7);
  const sum = (days: typeof cells) => days.reduce((total, cell) => total + cell.count, 0);
  const total = sum(recent);
  return { recent, total, change: previous.length === 7 ? total - sum(previous) : null, peak: Math.max(1, ...recent.map(c => c.count)) };
}

export function milestones(plans: LearningPlan[]) {
  const modules = plans.flatMap(p => p.modules);
  const lessons = modules.reduce((n, m) => n + (m.lessons || []).filter(l => l.completed).length, 0);
  const passed = modules.filter(m => m.quizPassed).length;
  const completed = plans.filter(p => p.modules.length && p.modules.every(m => m.quizPassed)).length;
  return {
    xp: lessons * 10 + passed * 25, lessons, passed, completed,
    badges: [
      { title: 'First lesson', count: lessons, goal: 1, unit: 'lesson' },
      { title: 'Quiz ace', count: modules.filter(m => m.quizPassed && m.quizScore === 100).length, goal: 1, unit: 'perfect quiz' },
      { title: 'Deep dive', count: passed, goal: 5, unit: 'modules passed' },
      { title: 'Finisher', count: completed, goal: 1, unit: 'course completed' },
    ],
  };
}

// Resume the first unfinished module. Generated lessons in a later module may still be locked.
export function nextStep(plan: LearningPlan, savedLessonId?: string) {
  const module = plan.modules.find(m => !m.quizPassed);
  const lessons = module?.lessons || [];
  const lesson = lessons.find(l => l.id === savedLessonId && !l.completed) || lessons.find(l => !l.completed);
  const quiz = !lesson && !!module && (lessons.length > 0 || (module.quiz?.length ?? module.quizCount ?? 0) > 0);
  return { module, lesson, quiz };
}
