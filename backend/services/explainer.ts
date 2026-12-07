// Narrated explainer videos from the optional Rust renderer (explainer/, compose profile
// "explainer"), at EXPLAINER_URL. It draws a scene description (data, never code).
// Unset, it is off: LessonView hides the Explainer button.
import type { SceneStep } from './explainerScene';

const EXPLAINER_URL = (process.env.EXPLAINER_URL || '').trim().replace(/\/+$/, '');

let known: { at: number; ok: boolean } = { at: 0, ok: false };

export const available = async (): Promise<boolean> => {
  if (!EXPLAINER_URL) return false;
  if (Date.now() - known.at < (known.ok ? 60_000 : 30_000)) return known.ok;
  let ok = false;
  try {
    const r = await fetch(`${EXPLAINER_URL}/health`, { signal: AbortSignal.timeout(2000) });
    const j: any = r.ok ? await r.json() : null;
    ok = Boolean(j?.ok);
  } catch { /* not running */ }
  known = { at: Date.now(), ok };
  return ok;
};

export const renderScene = async (
  steps: SceneStep[],
  audio: { data: Buffer; type: string } | null,
  stop: AbortSignal,
): Promise<{ type: string; data: Buffer }> => {
  if (!EXPLAINER_URL) throw Object.assign(new Error('Explainer video renderer is not enabled on this site.'), { status: 503 });
  const payload: Record<string, unknown> = { scene: { steps } };
  if (audio?.data?.length) {
    payload.audio_b64 = audio.data.toString('base64');
    payload.audio_ext = audio.type.includes('wav') ? 'wav' : 'mp3';
  }
  try {
    const r = await fetch(`${EXPLAINER_URL}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.any([stop, AbortSignal.timeout(120_000)]),
    });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('video/mp4')) {
      let detail = 'Could not render this animation right now.';
      try {
        const j: any = await r.json();
        if (typeof j?.error === 'string' && j.error) {
          if (r.status === 422) console.warn('[explainer] scene rejected:', j.error);
          else detail = j.error;
        }
        if (r.status === 422) detail = 'This animation could not be drawn. Press Regenerate to make a new one.';
      } catch { /* ignore */ }
      throw Object.assign(new Error(detail), { status: r.status === 400 || r.status === 422 ? r.status : 503 });
    }
    return { type: 'video/mp4', data: Buffer.from(await r.arrayBuffer()) };
  } catch (e: any) {
    if (e?.status) throw e;
    if (stop.aborted) throw Object.assign(new Error('Stopped.'), { status: 499 });
    known = { at: 0, ok: false };
    throw Object.assign(new Error('Explainer video renderer is not answering right now.'), { status: 503 });
  }
};
