// Kokoro voices for "Listen", from the optional speech service (tts/, compose profile "tts"), at TTS_URL. Unset, it
// is off: no Kokoro voices, and the Listen bar uses the device's own. (There is no default address: with the
// service not running, a name like "tts" could be answered by some other machine on the network.)
const TTS_URL = (process.env.TTS_URL || '').trim().replace(/\/+$/, '');

export interface Voice { id: string; name: string; accent: string }
let known: { at: number; voices: Voice[] } = { at: 0, voices: [] };

// The service's voices, asked for at most once a minute (every 30 s while it doesn't answer).
export const voices = async (): Promise<Voice[]> => {
  if (!TTS_URL) return [];
  if (Date.now() - known.at < (known.voices.length ? 60_000 : 30_000)) return known.voices;
  let list: Voice[] = [];
  try {
    const r = await fetch(`${TTS_URL}/voices`, { signal: AbortSignal.timeout(2000) });
    const j: any = r.ok ? await r.json() : null;
    if (Array.isArray(j?.voices)) list = j.voices
      .filter((v: any) => typeof v?.id === 'string' && /^[a-z]{2}_[a-z]{1,20}$/.test(v.id))
      .map((v: any) => ({ id: v.id, name: String(v.name || v.id).slice(0, 40), accent: String(v.accent || '').slice(0, 10) }));
  } catch { /* not running: no Kokoro voices */ }
  known = { at: Date.now(), voices: list };
  return list;
};

// A part of a lesson read aloud. Throws with a status: 400 when the service refuses the request, 503 when it can't
// answer (or is busy). `stop` gives up (the listener has gone): the service then doesn't make it.
export const speak = async (text: string, voice: string, stop: AbortSignal): Promise<{ type: string; data: Buffer }> => {
  try {
    const r = await fetch(`${TTS_URL}/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voice }), signal: AbortSignal.any([stop, AbortSignal.timeout(120_000)]) });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('audio/')) {
      await r.body?.cancel().catch(() => undefined);
      throw Object.assign(new Error('Kokoro couldn’t read this right now.'), { status: r.status === 400 ? 400 : 503 });
    }
    return { type, data: Buffer.from(await r.arrayBuffer()) };
  } catch (e: any) {
    if (e?.status) throw e;
    if (stop.aborted) throw Object.assign(new Error('Stopped.'), { status: 499 });
    known = { at: 0, voices: [] }; // ask again next time
    throw Object.assign(new Error('Kokoro voices aren’t answering right now.'), { status: 503 });
  }
};
