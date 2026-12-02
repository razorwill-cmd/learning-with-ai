import { pool } from './database';
import * as plans from './planService';

export type MemoryStrength = 'strong' | 'fading' | 'weak' | 'unstarted';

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

export interface GraphCourse {
  id: string;
  title: string;
  percent: number;
  concepts: GraphConcept[];
}

const DAY_MS = 86_400_000;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

export const getKnowledgeGraph = async (userId: string) => {
  const userPlans = await plans.getPlansForUser(userId);
  const [rcRows]: any[] = await pool.query(
    'SELECT moduleId, stage, dueAt, lapses FROM review_cards WHERE userId = ?',
    [userId],
  );
  const [lpRows]: any[] = await pool.query(
    'SELECT lessonId, completedAt FROM lesson_progress WHERE userId = ?',
    [userId],
  );

  const completedMap = new Map<string, number>();
  for (const r of lpRows) completedMap.set(r.lessonId, Number(r.completedAt));

  const modReview = new Map<string, { due: number; overdue3d: number; lapses: number; maxStage: number; total: number }>();
  const now = Date.now();
  for (const r of rcRows) {
    const s = modReview.get(r.moduleId) ?? { due: 0, overdue3d: 0, lapses: 0, maxStage: 0, total: 0 };
    s.total++;
    const dueAt = Number(r.dueAt);
    if (dueAt <= now) s.due++;
    if (dueAt <= now - 3 * DAY_MS) s.overdue3d++;
    s.lapses += Number(r.lapses) || 0;
    s.maxStage = Math.max(s.maxStage, Number(r.stage) || 0);
    modReview.set(r.moduleId, s);
  }

  const courses: GraphCourse[] = [];
  const allConcepts: GraphConcept[] = [];
  let strong = 0, fading = 0, weak = 0;

  for (const p of userPlans) {
    const lessons = p.modules.flatMap(m => m.lessons);
    const doneLessons = lessons.filter(l => l.completed).length;
    const percent = lessons.length ? Math.round((doneLessons / lessons.length) * 100) : 0;
    const courseConcepts: GraphConcept[] = [];
    const seen = new Set<string>();

    for (const m of p.modules) {
      const mr = modReview.get(m.id);
      for (const l of m.lessons) {
        const compAt = completedMap.get(l.id) ?? null;
        let strength: MemoryStrength = 'unstarted';
        if (mr && (mr.lapses > 0 || mr.overdue3d > 0)) {
          strength = 'weak';
        } else if ((mr && mr.due > 0) || (compAt && now - compAt > 14 * DAY_MS && (!mr || mr.maxStage < 2))) {
          strength = 'fading';
        } else if (compAt || m.quizPassed) {
          strength = 'strong';
        }

        const list = Array.isArray(l.concepts) && l.concepts.length ? l.concepts : [l.title];
        for (const rawLabel of list.slice(0, 4)) {
          const label = String(rawLabel || '').trim();
          const key = norm(label);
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
          if (courseConcepts.length >= 16) break;
        }
        if (courseConcepts.length >= 16) break;
      }
      if (courseConcepts.length >= 16) break;
    }

    courses.push({ id: p.id, title: p.title, percent, concepts: courseConcepts });
  }

  // Cross-course links where two concepts share a meaningful 4+ letter keyword
  const connections: { from: string; to: string; sharedTerm: string }[] = [];
  const tokenBuckets = new Map<string, GraphConcept[]>();
  const STOP = new Set(['with', 'from', 'that', 'this', 'into', 'what', 'when', 'your', 'basics', 'introduction', 'overview', 'getting', 'started', 'using', 'understanding', 'working']);
  for (const c of allConcepts) {
    for (const tok of norm(c.label).split(' ')) {
      if (tok.length < 4 || STOP.has(tok)) continue;
      const arr = tokenBuckets.get(tok) ?? [];
      arr.push(c);
      tokenBuckets.set(tok, arr);
    }
  }
  const edgeKeys = new Set<string>();
  for (const [term, nodes] of tokenBuckets) {
    if (nodes.length < 2 || nodes.length > 6) continue;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].planId === nodes[j].planId) continue;
        const ek = [nodes[i].id, nodes[j].id].sort().join('|');
        if (edgeKeys.has(ek)) continue;
        edgeKeys.add(ek);
        connections.push({ from: nodes[i].id, to: nodes[j].id, sharedTerm: term });
        if (connections.length >= 40) break;
      }
      if (connections.length >= 40) break;
    }
    if (connections.length >= 40) break;
  }

  return {
    summary: { totalConcepts: allConcepts.length, strong, fading, weak, courses: courses.length },
    courses,
    connections,
  };
};
