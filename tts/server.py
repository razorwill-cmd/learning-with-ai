"""Kokoro-82M speech for Learning with AI's "Listen": a paragraph of a lesson in, MP3 out (WAV if this libsndfile
can't write MP3). One model, one American and one British pipeline; speech is made one request at a time.
Answers are kept on disk (TTS_CACHE, capped at TTS_CACHE_MB) so a paragraph is only made once.

  GET  /voices                      {"voices": [{"id", "name", "accent"}]}
  POST /speak {"text", "voice"}     audio; header X-Cache: hit | miss
"""
import hashlib, io, json, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from voices import REPO, VOICES  # noqa: E402  (fetched into the image while it is built: see fetch.py)

IDS = {v[0] for v in VOICES}
CACHE = os.environ.get('TTS_CACHE', '/cache')
LIMIT = int(os.environ.get('TTS_CACHE_MB', '1024')) * 1024 * 1024
MAX_TEXT, RATE = 3000, 24000

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
import torch  # noqa: E402
from kokoro import KModel, KPipeline  # noqa: E402

# All the processor's threads by default: speech is only made while someone listens. TTS_THREADS limits it.
torch.set_num_threads(int(os.environ.get('TTS_THREADS') or os.cpu_count() or 4))
model = KModel(repo_id=REPO).eval()
pipes = {lang: KPipeline(lang_code=lang, repo_id=REPO, model=model) for lang in ('a', 'b')}  # a: American, b: British
lock = threading.Lock()


def synth(text, voice):
    parts = [audio for _, _, audio in pipes[voice[0]](text, voice=voice) if audio is not None]
    if not parts:
        return np.zeros(RATE // 5, dtype=np.float32)
    return torch.cat([p if torch.is_tensor(p) else torch.from_numpy(p) for p in parts]).numpy()


def encoder():
    """MP3 if this libsndfile can write it (much smaller), else 16-bit WAV."""
    try:
        sf.write(io.BytesIO(), np.zeros(RATE // 10, dtype=np.float32), RATE, format='MP3')
        return 'mp3', 'audio/mpeg', {'format': 'MP3'}
    except Exception:
        return 'wav', 'audio/wav', {'format': 'WAV', 'subtype': 'PCM_16'}


EXT, MIME, KW = encoder()
last_prune = 0.0


def prune():
    """Oldest answers go first once the cache is over its size (down to 90%)."""
    global last_prune
    if time.time() - last_prune < 60:
        return
    last_prune = time.time()
    files = [(e.stat().st_mtime, e.stat().st_size, e.path) for e in os.scandir(CACHE) if e.is_file()]
    total = sum(f[1] for f in files)
    for _, size, path in sorted(files):
        if total <= LIMIT * 0.9:
            break
        try:
            os.remove(path)
            total -= size
        except OSError:
            pass


def speak(text, voice):
    path = os.path.join(CACHE, hashlib.sha256(f'{voice}\n{text}'.encode()).hexdigest() + '.' + EXT)
    for attempt in (1, 2):
        try:
            with open(path, 'rb') as f:
                data = f.read()
            os.utime(path)  # recently heard: kept longer
            return data, True
        except OSError:
            if attempt == 2:
                break
        with lock:  # one at a time; a request for the same text waiting here finds it in the cache
            if os.path.exists(path):
                continue
            buf = io.BytesIO()
            sf.write(buf, synth(text, voice), RATE, **KW)
            data = buf.getvalue()
            tmp = f'{path}.{threading.get_ident()}.tmp'
            with open(tmp, 'wb') as f:
                f.write(data)
            os.replace(tmp, path)
            prune()
            return data, False
    raise RuntimeError('the cache could not be read')


class Handler(BaseHTTPRequestHandler):
    server_version = 'kokoro-tts'

    def log_message(self, *args):  # quiet: lesson text stays out of the logs
        pass

    def reply(self, code, body, mime='application/json', headers=None):
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def error(self, code, message):
        self.reply(code, json.dumps({'message': message}).encode())

    def do_GET(self):
        if self.path == '/voices':
            self.reply(200, json.dumps({'voices': [{'id': i, 'name': n, 'accent': a} for i, n, a in VOICES]}).encode())
        elif self.path == '/health':
            self.reply(200, b'{"ok":true}')
        else:
            self.error(404, 'Not found.')

    def do_POST(self):
        if self.path != '/speak':
            return self.error(404, 'Not found.')
        size = int(self.headers.get('Content-Length') or 0)
        if size > 64 * 1024:
            return self.error(413, 'Too long.')
        try:
            body = json.loads(self.rfile.read(size) or b'{}')
        except ValueError:
            return self.error(400, 'Send JSON.')
        text, voice = str(body.get('text') or '').strip(), body.get('voice')
        if voice not in IDS:
            return self.error(400, 'Unknown voice.')
        if not text or len(text) > MAX_TEXT:
            return self.error(400, f'Send 1 to {MAX_TEXT} characters.')
        try:
            data, hit = speak(text, voice)
        except Exception as e:  # noqa: BLE001
            print('[tts]', type(e).__name__, e, file=sys.stderr)
            return self.error(500, 'The speech could not be made.')
        self.reply(200, data, MIME, {'X-Cache': 'hit' if hit else 'miss', 'Cache-Control': 'private, max-age=86400'})


if __name__ == '__main__':
    os.makedirs(CACHE, exist_ok=True)
    server = ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '8880'))), Handler)
    server.daemon_threads = True
    print(f'Kokoro speech ready on {server.server_address[1]} ({len(VOICES)} voices, {EXT}, {torch.get_num_threads()} threads)', flush=True)
    server.serve_forever()
