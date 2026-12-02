"""Kokoro-82M speech for Learning with AI's "Listen": a part of a lesson (a sentence or two) in, MP3 out (WAV if
this libsndfile can't write MP3). One model, one American and one British pipeline; speech is made one request at a
time, with at most TTS_QUEUE waiting (more are refused at once), and not at all for someone who has stopped waiting.
Answers are kept on disk when it can (TTS_CACHE, capped at TTS_CACHE_MB) so a part is only made once.

  GET  /voices                      {"voices": [{"id", "name", "accent"}]}
  POST /speak {"text", "voice"}     audio; header X-Cache: hit | miss
"""
import hashlib, io, json, os, socket, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from voices import REPO, VOICES  # noqa: E402  (fetched into the image while it is built: see fetch.py)

IDS = {v[0] for v in VOICES}
CACHE = os.environ.get('TTS_CACHE', '/cache')
LIMIT = int(os.environ.get('TTS_CACHE_MB', '1024')) * 1024 * 1024
MAX_TEXT, RATE = 500, 24000
QUEUE = int(os.environ.get('TTS_QUEUE', '8'))

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
import torch  # noqa: E402
from kokoro import KModel, KPipeline  # noqa: E402

# All the processor's threads by default: speech is only made while someone listens. TTS_THREADS limits it.
torch.set_num_threads(int(os.environ.get('TTS_THREADS') or os.cpu_count() or 4))
# An NVIDIA card when the image was built for one and the container was given it; else the processor.
DEVICE = os.environ.get('TTS_DEVICE') or ('cuda' if torch.cuda.is_available() else 'cpu')
model = KModel(repo_id=REPO).to(DEVICE).eval()
pipes = {lang: KPipeline(lang_code=lang, repo_id=REPO, model=model) for lang in ('a', 'b')}  # a: American, b: British
lock = threading.Lock()
admit = threading.BoundedSemaphore(QUEUE + 1)
prune_lock = threading.Lock()


class Busy(Exception):
    pass


class GaveUp(Exception):
    pass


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
    if time.time() - last_prune < 60 or not prune_lock.acquire(blocking=False):
        return
    try:
        if time.time() - last_prune < 60:
            return
        suffix = '.' + EXT
        files = []
        for e in os.scandir(CACHE):
            if not e.name.endswith(suffix):
                continue
            try:
                if not e.is_file():
                    continue
                st = e.stat()
            except OSError:
                continue
            files.append((st.st_mtime, st.st_size, e.path))
        total = sum(f[1] for f in files)
        last_prune = time.time()
        if total <= LIMIT:
            return
        for _, size, path in sorted(files):
            if total <= LIMIT * 0.9:
                break
            try:
                os.remove(path)
                total -= size
            except OSError:
                pass
    finally:
        prune_lock.release()


def cached(path):
    try:
        with open(path, 'rb') as f:
            data = f.read()
    except OSError:
        return None
    try:
        os.utime(path)  # recently heard: kept longer
    except OSError:
        pass  # a read-only cache still serves what it has
    return data


def keep(path, data):
    """Best effort: a cache that can't be written (full, read-only) only means the part is made again next time."""
    tmp = f'{path}.{threading.get_ident()}.tmp'
    try:
        with open(tmp, 'wb') as f:
            f.write(data)
        os.replace(tmp, path)
        prune()
    except OSError as e:
        print('[tts] not cached:', e, file=sys.stderr)
        try:
            os.remove(tmp)
        except OSError:
            pass


def speak(text, voice, gone):
    """The audio for this text, and whether it came from the cache. Busy: too many waiting. GaveUp: the asker left."""
    path = os.path.join(CACHE, hashlib.sha256(f'{voice}\n{text}'.encode()).hexdigest() + '.' + EXT)
    data = cached(path)
    if data is not None:
        return data, True
    if not admit.acquire(blocking=False):
        raise Busy()
    try:
        with lock:
            data = cached(path)  # made while this one waited
            if data is not None:
                return data, True
            if gone():
                raise GaveUp()
            buf = io.BytesIO()
            sf.write(buf, synth(text, voice), RATE, **KW)
            data = buf.getvalue()
    finally:
        admit.release()
    keep(path, data)
    return data, False


class Handler(BaseHTTPRequestHandler):
    server_version = 'kokoro-tts'
    timeout = 30  # a client that stops sending doesn't hold a thread for ever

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

    def gone(self):
        """Whether the asker has closed the connection (a peek that doesn't wait)."""
        try:
            self.connection.setblocking(False)
            try:
                return self.connection.recv(1, socket.MSG_PEEK) == b''
            finally:
                self.connection.settimeout(self.timeout)
        except (BlockingIOError, InterruptedError):
            return False
        except OSError:
            return True

    def do_GET(self):
        if self.path == '/voices':
            self.reply(200, json.dumps({'voices': [{'id': i, 'name': n, 'accent': a} for i, n, a in VOICES]}).encode())
        elif self.path == '/health':
            self.reply(200, json.dumps({'ok': True, 'device': DEVICE}).encode())
        else:
            self.error(404, 'Not found.')

    def do_POST(self):
        if self.path != '/speak':
            return self.error(404, 'Not found.')
        try:
            size = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            size = -1
        if size < 0:
            self.close_connection = True
            return self.error(400, 'Send a Content-Length.')
        if size > 64 * 1024:
            self.close_connection = True
            return self.error(413, 'Too long.')
        try:
            body = json.loads(self.rfile.read(size) or b'{}')
        except (ValueError, OSError):
            return self.error(400, 'Send JSON.')
        if not isinstance(body, dict):
            return self.error(400, 'Send a JSON object.')
        raw_text, voice = body.get('text'), body.get('voice')
        if not isinstance(voice, str) or voice not in IDS:
            return self.error(400, 'Unknown voice.')
        text = raw_text.strip() if isinstance(raw_text, str) else ''
        if not text or len(text) > MAX_TEXT:
            return self.error(400, f'Send 1 to {MAX_TEXT} characters.')
        try:
            data, hit = speak(text, voice, self.gone)
        except Busy:
            return self.error(503, 'Busy: too many waiting.')
        except GaveUp:
            self.close_connection = True
            return
        except Exception as e:  # noqa: BLE001
            print('[tts]', type(e).__name__, e, file=sys.stderr)
            return self.error(500, 'The speech could not be made.')
        self.reply(200, data, MIME, {'X-Cache': 'hit' if hit else 'miss', 'Cache-Control': 'private, max-age=86400'})


if __name__ == '__main__':
    os.makedirs(CACHE, exist_ok=True)
    server = ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '8880'))), Handler)
    server.daemon_threads = True
    print(f'Kokoro speech ready on {server.server_address[1]} ({len(VOICES)} voices, {EXT}, on the {DEVICE}, {torch.get_num_threads()} threads, {QUEUE} may wait)', flush=True)
    server.serve_forever()
