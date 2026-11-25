import { pool } from './database';

// Who may use a plan. Kept apart so that users and plans do not need to import each other.
export const parse = (v: any, fallback: any) => (v == null ? fallback : typeof v === 'string' ? JSON.parse(v) : v);

export interface PlanMeta { id: string; ownerId: string; title: string; collaborators: string[] }

export const getPlanMeta = async (planId: string): Promise<PlanMeta | null> => {
  const [rows]: any[] = await pool.query('SELECT id, ownerId, title, collaborators FROM learning_plans WHERE id = ?', [planId]);
  return rows.length ? { ...rows[0], collaborators: parse(rows[0].collaborators, []) } : null;
};
