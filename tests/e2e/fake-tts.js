// Stands in for the Kokoro speech service (tts/) in the test copy: two voices, 0.2 s of silence as 24 kHz WAV for
// any text. /break makes it fail until /mend; /slow makes each answer take 0.4 s until /fast. /stats says how many
// were made, the most at once, how many the asker gave up on, and the texts in the order asked; /count is the first.
const http = require('http');
let count = 0, broken = false, slow = false, inFlight = 0, maxInFlight = 0, aborted = 0, log = [];
const VOICES = [{ id: 'af_heart', name: 'Heart', accent: 'US' }, { id: 'bm_george', name: 'George', accent: 'UK' }];
const n = 4800, wav = Buffer.alloc(44 + n * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVE', 8); wav.write('fmt ', 12); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
const json = (r, code, v) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)); };
http.createServer((q, r) => {
  if (q.url === '/count') return r.end(String(count));
  if (q.url === '/stats') { const s = { count, maxInFlight, aborted, log }; if (q.method === 'DELETE') { maxInFlight = inFlight; aborted = 0; log = []; } return json(r, 200, s); }
  if (q.url === '/break' || q.url === '/mend') { broken = q.url === '/break'; r.writeHead(204); return r.end(); }
  if (q.url === '/slow' || q.url === '/fast') { slow = q.url === '/slow'; r.writeHead(204); return r.end(); }
  if (q.url === '/voices') return broken ? json(r, 503, {}) : json(r, 200, { voices: VOICES });
  if (q.url === '/speak' && q.method === 'POST') {
    let b = ''; q.on('data', d => { b += d; });
    q.on('end', () => {
      if (broken) return json(r, 503, { message: 'down' });
      const p = JSON.parse(b || '{}');
      if (!VOICES.some(v => v.id === p.voice)) return json(r, 400, { message: 'Unknown voice.' });
      log.push(p.text); inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      let done = false;
      r.on('close', () => { if (!done) { aborted++; inFlight--; } }); // the asker gave up first
      setTimeout(() => { if (r.destroyed) return; done = true; inFlight--; count++; r.writeHead(200, { 'content-type': 'audio/wav', 'x-cache': 'miss' }); r.end(wav); }, slow ? 400 : 0);
    });
    return;
  }
  json(r, 404, {});
}).listen(8880);
