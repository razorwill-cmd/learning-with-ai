import crypto from 'crypto';
import { pool } from './database';

export interface MyPortfolio {
  code: string;
  headline: string;
  bio: string;
  showProjects: boolean;
  showCertificates: boolean;
  updatedAt: number;
}

const VALID_CODE = /^[A-Za-z0-9_-]{8,32}$/;
const parseJson = (v: any) => {
  if (!v) return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); } catch { return null; }
};

export const getMyPortfolio = async (userId: string): Promise<MyPortfolio | null> => {
  const [rows]: any[] = await pool.query(
    'SELECT code, headline, bio, showProjects, showCertificates, updatedAt FROM portfolios WHERE userId = ? LIMIT 1',
    [userId],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    code: r.code,
    headline: String(r.headline || ''),
    bio: String(r.bio || ''),
    showProjects: Boolean(r.showProjects),
    showCertificates: Boolean(r.showCertificates),
    updatedAt: Number(r.updatedAt),
  };
};

export const saveMyPortfolio = async (userId: string, body: any): Promise<MyPortfolio> => {
  const headline = String(body?.headline ?? '').trim().slice(0, 200);
  const bio = String(body?.bio ?? '').trim().slice(0, 1500);
  const showProjects = body?.showProjects !== false;
  const showCertificates = body?.showCertificates !== false;
  const updatedAt = Date.now();
  const existing = await getMyPortfolio(userId);
  if (existing) {
    await pool.query(
      'UPDATE portfolios SET headline = ?, bio = ?, showProjects = ?, showCertificates = ?, updatedAt = ? WHERE userId = ?',
      [headline, bio, showProjects, showCertificates, updatedAt, userId],
    );
    return { code: existing.code, headline, bio, showProjects, showCertificates, updatedAt };
  }
  const code = crypto.randomBytes(9).toString('base64url');
  try {
    await pool.query('INSERT INTO portfolios SET ?', [{ code, userId, headline, bio, showProjects, showCertificates, updatedAt }]);
    return { code, headline, bio, showProjects, showCertificates, updatedAt };
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      const raced = await getMyPortfolio(userId);
      if (raced) {
        await pool.query(
          'UPDATE portfolios SET headline = ?, bio = ?, showProjects = ?, showCertificates = ?, updatedAt = ? WHERE userId = ?',
          [headline, bio, showProjects, showCertificates, updatedAt, userId],
        );
        return { code: raced.code, headline, bio, showProjects, showCertificates, updatedAt };
      }
    }
    throw err;
  }
};

export const removeMyPortfolio = async (userId: string): Promise<void> => {
  await pool.query('DELETE FROM portfolios WHERE userId = ?', [userId]);
};

export const lookupPortfolio = async (code: string) => {
  if (!VALID_CODE.test(code)) return null;
  const [rows]: any[] = await pool.query(
    `SELECT p.code, p.userId, p.headline, p.bio, p.showProjects, p.showCertificates, p.updatedAt,
            u.name, u.avatar
     FROM portfolios p
     JOIN users u ON u.id = p.userId
     WHERE p.code = ? LIMIT 1`,
    [code],
  );
  if (!rows.length) return null;
  const row = rows[0];
  const userId = row.userId as string;

  const [certRows]: any[] = row.showCertificates
    ? await pool.query(
        'SELECT code, course, modules, score, issuedAt FROM certificates WHERE userId = ? ORDER BY issuedAt DESC LIMIT 50',
        [userId],
      )
    : [[]];

  const [courseRows]: any[] = await pool.query(
    `SELECT lp.id, lp.title,
            COUNT(DISTINCT pm.id) AS totalModules,
            SUM(CASE WHEN qp.passed = 1 THEN 1 ELSE 0 END) AS passedModules,
            ROUND(AVG(CASE WHEN qp.passed = 1 THEN qp.bestScore ELSE NULL END)) AS avgScore
     FROM learning_plans lp
     LEFT JOIN plan_modules pm ON pm.planId = lp.id
     LEFT JOIN quiz_progress qp ON qp.moduleId = pm.id AND qp.userId = ?
     WHERE lp.ownerId = ?
        OR JSON_CONTAINS(lp.collaborators, CAST(? AS JSON))
        OR EXISTS (SELECT 1 FROM cohorts c JOIN cohort_members cm ON cm.cohortId = c.id WHERE c.planId = lp.id AND cm.userId = ?)
     GROUP BY lp.id, lp.title
     HAVING passedModules > 0
     ORDER BY passedModules DESC
     LIMIT 30`,
    [userId, userId, JSON.stringify(userId), userId],
  );

  const projects: any[] = [];
  if (row.showProjects) {
    const [subRows]: any[] = await pool.query(
      `SELECT ps.id, ps.moduleId, ps.work, ps.feedback, ps.createdAt,
              pm.title AS moduleTitle, pm.project AS projectJson, lp.title AS courseTitle
       FROM project_submissions ps
       JOIN plan_modules pm ON pm.id = ps.moduleId
       JOIN learning_plans lp ON lp.id = pm.planId
       WHERE ps.userId = ?
       ORDER BY ps.createdAt DESC
       LIMIT 30`,
      [userId],
    );
    const seenMod = new Set<string>();
    for (const s of subRows) {
      if (seenMod.has(s.moduleId)) continue;
      const fb = parseJson(s.feedback);
      if (!fb || (fb.verdict !== 'great' && fb.verdict !== 'good')) continue;
      seenMod.add(s.moduleId);
      const proj = parseJson(s.projectJson);
      projects.push({
        id: s.id,
        courseTitle: String(s.courseTitle || ''),
        moduleTitle: String(s.moduleTitle || ''),
        projectTitle: String(proj?.title || s.moduleTitle || 'Module project'),
        verdict: fb.verdict,
        summary: String(fb.summary || ''),
        strengths: Array.isArray(fb.strengths) ? fb.strengths.slice(0, 4) : [],
        workExcerpt: String(s.work || '').slice(0, 800),
        createdAt: Number(s.createdAt),
      });
      if (projects.length >= 12) break;
    }
  }

  return {
    code: row.code as string,
    name: String(row.name || 'Learner'),
    avatar: String(row.avatar || 'avatar01'),
    headline: String(row.headline || ''),
    bio: String(row.bio || ''),
    updatedAt: Number(row.updatedAt),
    certificates: certRows.map((c: any) => ({
      code: c.code,
      course: c.course,
      modules: Number(c.modules),
      score: Number(c.score),
      issuedAt: Number(c.issuedAt),
    })),
    courses: courseRows.map((c: any) => ({
      id: c.id,
      title: c.title,
      totalModules: Number(c.totalModules) || 0,
      passedModules: Number(c.passedModules) || 0,
      avgScore: c.avgScore === null ? null : Number(c.avgScore),
    })),
    projects,
  };
};
