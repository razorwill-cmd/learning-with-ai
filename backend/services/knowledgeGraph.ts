import { pool } from './database';
import * as plans from './planService';
import { isAbout } from './quickQuestions';
import { conceptKey, linkConcepts } from './conceptLinks';
import { lessonStrength, MemoryStrength, ModuleReview } from './memoryStrength';

export type { MemoryStrength } from './memoryStrength';

export interface GraphConcept {
  id: string;
  label: string;
  planId: string;
  planTitle: string;
  moduleId: string;
  moduleTitle: string;
  lessonId: string;
  lessonTitle: string;
  strength: MemoryStrength;
  completedAt: number | null;
}

export interface GraphModule {
  id: string;
  title: string;
  lessonsDone: number;
  lessonsTotal: number; // 0 until the module opens and its lessons are written
  passed: boolean;
  open: boolean;
  strength: MemoryStrength; // of the lessons studied so far, the one that needs the most attention
  lessons: { id: string; title: string; completedAt: number | null; strength: MemoryStrength }[];
}

export interface GraphCourse {
  id: string;
  title: string;
  percent: number;
  modules: GraphModule[];
  next: { kind: 'lesson' | 'quiz' | 'module'; id: string; title: string; moduleId: string } | null; // null once the course is finished
  concepts: GraphConcept[];
}

const DAY_MS = 86_400_000;
const NEEDS: MemoryStrength[] = ['weak', 'fading', 'strong', 'unstarted']; // most attention first

const isWeak = (card: any) => (Number(card.lapses) || 0) > 0 && (Number(card.stage) || 0) <= 1; // same rule as Review's weak spots
const sumCards = (cards: any[], now: number): ModuleReview | undefined => (cards.length ? {
  total: cards.length,
  due: cards.filter(c => Number(c.dueAt) <= now).length,
  overdue3d: cards.filter(c => Number(c.dueAt) <= now - 3 * DAY_MS).length,
  weak: cards.filter(isWeak).length,
  maxStage: Math.max(...cards.map(c => Number(c.stage) || 0)),
} : undefined);

export const getKnowledgeGraph = async (userId: string) => {
  const userPlans = await plans.getPlansForUser(userId);
  const [rcRows]: any[] = await pool.query(
    'SELECT moduleId, position, stage, dueAt, lapses FROM review_cards WHERE userId = ?',
    [userId],
  );
  const [lpRows]: any[] = await pool.query(
    'SELECT lessonId, completedAt FROM lesson_progress WHERE userId = ?',
    [userId],
  );

  const completedMap = new Map<string, number>();
  for (const r of lpRows) completedMap.set(r.lessonId, Number(r.completedAt));

  const modCards = new Map<string, any[]>();
  const now = Date.now();
  let dueQuestions = 0, weakQuestions = 0;
  for (const r of rcRows) {
    if (Number(r.dueAt) <= now) dueQuestions++;
    if (isWeak(r)) weakQuestions++;
    modCards.set(r.moduleId, [...(modCards.get(r.moduleId) ?? []), r]);
  }

  const courses: GraphCourse[] = [];
  const allConcepts: GraphConcept[] = [];
  let strong = 0, fading = 0, weak = 0;

  for (const p of userPlans) {
    const courseConcepts: GraphConcept[] = [];
    const modules: GraphModule[] = [];
    const seen = new Set<string>();
    let next: GraphCourse['next'] = null;
    let open = true; // a module opens when the one before passes its quiz

    for (const m of p.modules) {
      const cards = modCards.get(m.id) ?? [];
      const lessons: GraphModule['lessons'] = [];
      for (const [li, l] of m.lessons.entries()) {
        const mr = sumCards(cards.filter(c => isAbout(c.position, li)), now);
        const compAt = completedMap.get(l.id) ?? null;
        const strength: MemoryStrength = lessonStrength(mr, compAt, Boolean(m.quizPassed), now);
        lessons.push({ id: l.id, title: l.title, completedAt: compAt, strength });

        const list = Array.isArray(l.concepts) && l.concepts.length ? l.concepts : [l.title];
        for (const rawLabel of list) {
          const label = String(rawLabel || '').trim();
          const key = conceptKey(label);
          if (!key || seen.has(key)) continue;
          seen.add(key);
          if (strength === 'strong') strong++;
          else if (strength === 'fading') fading++;
          else if (strength === 'weak') weak++;
          const node: GraphConcept = {
            id: `${p.id}:${courseConcepts.length}`,
            label: label.slice(0, 80),
            planId: p.id,
            planTitle: p.title,
            moduleId: m.id,
            moduleTitle: m.title,
            lessonId: l.id,
            lessonTitle: l.title,
            strength,
            completedAt: compAt,
          };
          courseConcepts.push(node);
          allConcepts.push(node);
        }
      }

      const passed = Boolean(m.quizPassed);
      if (open && !passed && !next) {
        const lesson = m.lessons.find(l => !l.completed);
        if (lesson) next = { kind: 'lesson', id: lesson.id, title: lesson.title, moduleId: m.id };
        else next = { kind: m.lessons.length || m.quiz?.length ? 'quiz' : 'module', id: m.id, title: m.title, moduleId: m.id };
      }
      modules.push({
        id: m.id,
        title: m.title,
        lessonsDone: m.lessons.filter(l => l.completed).length,
        lessonsTotal: m.lessons.length,
        passed,
        open,
        strength: NEEDS.find(x => lessons.some(l => l.strength === x)) ?? 'unstarted',
        lessons,
      });
      open = passed;
    }

    // The course page's own rule (planPercent): lessons of modules that aren't open yet don't exist, so count modules.
    const progress = modules.reduce((sum, m) => sum + (m.passed ? 1 : m.lessonsTotal ? (m.lessonsDone / m.lessonsTotal) * 0.9 : 0), 0);
    const percent = modules.length ? Math.round((progress / modules.length) * 100) : 0;
    courses.push({ id: p.id, title: p.title, percent, modules, next, concepts: courseConcepts });
  }

  const connections = linkConcepts(allConcepts);

  return {
    summary: { totalConcepts: allConcepts.length, strong, fading, weak, courses: courses.length, dueQuestions, weakQuestions },
    courses,
    connections,
  };
};
