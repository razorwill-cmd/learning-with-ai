// Depth Anything V2 Small (ONNX) depth maps for the 3D Depth Explorer, from the optional depth
// service (depth/, compose profile "depth"), at DEPTH_URL. Unset, it is off: LessonImage hides
// the "View in 3D" button. (No default address: with the service not running, a bare hostname
// could resolve to another machine on the network.)
const DEPTH_URL = (process.env.DEPTH_URL || '').trim().replace(/\/+$/, '');

let known: { at: number; ok: boolean } = { at: 0, ok: false };

// Check whether the depth service is reachable, cached for 60s when healthy (30s when down).
export const available = async (): Promise<boolean> => {
  if (!DEPTH_URL) return false;
  if (Date.now() - known.at < (known.ok ? 60_000 : 30_000)) return known.ok;
  let ok = false;
  try {
    const r = await fetch(`${DEPTH_URL}/health`, { signal: AbortSignal.timeout(2000) });
    const j: any = r.ok ? await r.json() : null;
    ok = Boolean(j?.ok);
  } catch { /* not running: 3D depth explorer stays hidden */ }
  known = { at: Date.now(), ok };
  return ok;
};

// Estimate a grayscale depth map PNG from raw image bytes.
export const estimateDepth = async (
  image: Buffer,
  contentType: string,
  stop: AbortSignal,
): Promise<{ type: string; data: Buffer }> => {
  if (!DEPTH_URL) throw Object.assign(new Error('3D depth service is not enabled on this site.'), { status: 503 });
  try {
    const r = await fetch(`${DEPTH_URL}/depth`, {
      method: 'POST',
      headers: { 'Content-Type': contentType || 'application/octet-stream' },
      body: new Uint8Array(image),
      signal: AbortSignal.any([stop, AbortSignal.timeout(60_000)]),
    });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/png')) {
      await r.body?.cancel().catch(() => undefined);
      throw Object.assign(new Error('Could not build a 3D depth map right now.'), { status: r.status === 400 ? 400 : 503 });
    }
    return { type: 'image/png', data: Buffer.from(await r.arrayBuffer()) };
  } catch (e: any) {
    if (e?.status) throw e;
    if (stop.aborted) throw Object.assign(new Error('Stopped.'), { status: 499 });
    known = { at: 0, ok: false };
    throw Object.assign(new Error('3D depth service is not answering right now.'), { status: 503 });
  }
};
