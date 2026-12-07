export type MemoryStrength = 'strong' | 'fading' | 'weak' | 'unstarted';

// A module's review cards, summed. weak counts cards that are weak spots right now: missed (in a quiz or in
// Review) and not yet answered right twice in a row since, the same rule as Review and Weak spots.
export interface ModuleReview {
  total: number;
  weak: number;
  due: number;
  overdue3d: number;
  maxStage: number;
}

const DAY_MS = 86_400_000;
export const WEAK_SHARE = 1 / 3;

// Cards belong to a module, so every lesson in it gets the same colour: one weak question out of ten marks the
// module as fading (review soon), not weak. Weak means a third or more of its questions, or reviews left 3+ days.
export const lessonStrength = (mr: ModuleReview | undefined, completedAt: number | null, quizPassed: boolean,
                               now: number): MemoryStrength => {
  if (mr && mr.total > 0 && (mr.overdue3d > 0 || mr.weak / mr.total >= WEAK_SHARE)) return 'weak';
  if (mr && (mr.weak > 0 || mr.due > 0)) return 'fading';
  if (completedAt && now - completedAt > 14 * DAY_MS && (!mr || mr.maxStage < 2)) return 'fading';
  if (completedAt || quizPassed) return 'strong';
  return 'unstarted';
};
