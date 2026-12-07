"""Sandboxed Manim Community Edition renderer for Learning with AI's Narrated Explainer Videos.

Accepts a validated Manim Python scene (defining `class ExplainerScene(Scene):`) and optional
base64-encoded Kokoro narration audio, renders a 480p 24fps MP4 on CPU, muxes audio via ffmpeg,
and caches finished MP4s on disk (MANIM_CACHE, capped at MANIM_CACHE_MB).

  GET  /health          {"ok": true, "engine": "manim"}
  POST /render          {"code": "...", "audio_b64"?: "...", "audio_ext"?: "mp3"|"wav"} -> video/mp4
"""
import ast
import base64
import hashlib
import json
import os
import resource
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CACHE = os.environ.get('MANIM_CACHE', '/cache')
LIMIT = int(os.environ.get('MANIM_CACHE_MB', '1024')) * 1024 * 1024
QUEUE = int(os.environ.get('MANIM_QUEUE', '2'))
MAX_CODE = 16_000
MAX_AUDIO_B64 = 12 * 1024 * 1024
RENDER_TIMEOUT = int(os.environ.get('MANIM_TIMEOUT_SEC', '90'))

ALLOWED_IMPORTS = {'manim', 'math', 'numpy', 'random'}
BLOCKED_CALLS = {
    '__import__', 'eval', 'exec', 'compile', 'open', 'input', 'breakpoint',
    'getattr', 'setattr', 'delattr', 'globals', 'locals', 'vars', 'dir',
}
BLOCKED_NAMES = {
    '__builtins__', '__loader__', '__spec__', '__file__', '__import__',
    '__subclasses__', '__globals__', '__code__', '__closure__', '__dict__',
    '__class__', '__bases__', '__mro__',
}

lock = threading.Lock()
admit = threading.BoundedSemaphore(QUEUE + 1)
prune_lock = threading.Lock()
last_prune = 0.0


class Busy(Exception):
    pass


class UnsafeScene(Exception):
    pass


def validate_scene_code(code: str) -> None:
    if not code or len(code) > MAX_CODE:
        raise UnsafeScene('Scene code must be between 1 and 16,000 characters.')
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        raise UnsafeScene(f'Invalid Python syntax: {exc.msg}') from exc

    has_scene = False
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split('.')[0]
                if root not in ALLOWED_IMPORTS:
                    raise UnsafeScene(f'Import "{root}" is not allowed.')
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or '').split('.')[0]
            if root not in ALLOWED_IMPORTS:
                raise UnsafeScene(f'Import from "{root}" is not allowed.')
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith('__') or node.attr in BLOCKED_NAMES:
                raise UnsafeScene(f'Access to "{node.attr}" is not allowed.')
        elif isinstance(node, ast.Name):
            if node.id in BLOCKED_NAMES or node.id in BLOCKED_CALLS:
                raise UnsafeScene(f'Use of "{node.id}" is not allowed.')
        elif isinstance(node, ast.ClassDef) and node.name == 'ExplainerScene':
            has_scene = True

    if not has_scene:
        raise UnsafeScene('Scene must define class ExplainerScene(Scene).')


def limit_child():
    # Cap CPU time and child processes so a runaway scene cannot starve the host.
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (RENDER_TIMEOUT, RENDER_TIMEOUT + 5))
    except Exception:
        pass


def render_mp4(code: str, audio_bytes: bytes | None, audio_ext: str) -> bytes:
    with tempfile.TemporaryDirectory(prefix='manim_', dir='/tmp') as work:
        scene_py = os.path.join(work, 'scene.py')
        with open(scene_py, 'w', encoding='utf-8') as f:
            f.write(code)

        media_dir = os.path.join(work, 'media')
        cmd = [
            sys.executable, '-m', 'manim',
            '-ql', '--fps', '24', '--format', 'mp4',
            '--disable_caching',
            '--media_dir', media_dir,
            scene_py, 'ExplainerScene',
        ]
        env = {
            'PATH': os.environ.get('PATH', '/usr/local/bin:/usr/bin:/bin'),
            'HOME': work,
            'TMPDIR': work,
            'MPLCONFIGDIR': work,
            'MANIM_DISABLE_CACHING': '1',
        }
        proc = subprocess.run(
            cmd,
            cwd=work,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=RENDER_TIMEOUT,
            preexec_fn=limit_child,
        )
        if proc.returncode != 0:
            tail = (proc.stderr.decode('utf-8', errors='replace') or proc.stdout.decode('utf-8', errors='replace'))[-600:]
            raise RuntimeError(f'Manim render failed: {tail}')

        # Locate the rendered ExplainerScene.mp4
        video_path = None
        for root_dir, _, files in os.walk(media_dir):
            for name in files:
                if name == 'ExplainerScene.mp4':
                    video_path = os.path.join(root_dir, name)
                    break
            if video_path:
                break
        if not video_path:
            raise RuntimeError('Manim finished without producing ExplainerScene.mp4')

        final_path = video_path
        if audio_bytes:
            ext = 'wav' if audio_ext == 'wav' else 'mp3'
            audio_path = os.path.join(work, f'narration.{ext}')
            with open(audio_path, 'wb') as f:
                f.write(audio_bytes)
            muxed_path = os.path.join(work, 'final.mp4')
            mux_cmd = [
                'ffmpeg', '-y', '-loglevel', 'error',
                '-i', video_path,
                '-i', audio_path,
                '-c:v', 'copy',
                '-c:a', 'aac', '-b:a', '128k',
                '-movflags', '+faststart',
                muxed_path,
            ]
            mux = subprocess.run(mux_cmd, cwd=work, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
            if mux.returncode == 0 and os.path.exists(muxed_path):
                final_path = muxed_path

        with open(final_path, 'rb') as f:
            return f.read()


def prune():
    global last_prune
    if time.time() - last_prune < 60 or not prune_lock.acquire(blocking=False):
        return
    try:
        if time.time() - last_prune < 60:
            return
        files = []
        for e in os.scandir(CACHE):
            if not e.name.endswith('.mp4'):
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


def cached(path: str):
    try:
        with open(path, 'rb') as f:
            data = f.read()
    except OSError:
        return None
    try:
        os.utime(path)
    except OSError:
        pass
    return data


def keep(path: str, data: bytes):
    tmp = f'{path}.{threading.get_ident()}.tmp'
    try:
        with open(tmp, 'wb') as f:
            f.write(data)
        os.replace(tmp, path)
        prune()
    except OSError:
        try:
            os.remove(tmp)
        except OSError:
            pass


def render_or_get(code: str, audio_bytes: bytes | None, audio_ext: str):
    h = hashlib.sha256(code.encode('utf-8'))
    if audio_bytes:
        h.update(b'\0')
        h.update(audio_bytes)
    path = os.path.join(CACHE, f'{h.hexdigest()}.mp4')
    hit = cached(path)
    if hit is not None:
        return hit, 'hit'
    if not admit.acquire(blocking=False):
        raise Busy()
    try:
        with lock:
            hit = cached(path)
            if hit is not None:
                return hit, 'hit'
            data = render_mp4(code, audio_bytes, audio_ext)
        keep(path, data)
        return data, 'miss'
    finally:
        admit.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write(f'[manim] {fmt % args}\n')

    def send_json(self, code: int, obj: dict):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health':
            return self.send_json(200, {'ok': True, 'engine': 'manim'})
        return self.send_json(404, {'error': 'Not found'})

    def do_POST(self):
        if self.path != '/render':
            return self.send_json(404, {'error': 'Not found'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.send_json(400, {'error': 'Invalid Content-Length'})
        if length <= 0 or length > MAX_AUDIO_B64 + MAX_CODE + 1024:
            return self.send_json(400, {'error': 'Request body too large'})
        try:
            payload = json.loads(self.rfile.read(length).decode('utf-8'))
        except Exception:
            return self.send_json(400, {'error': 'Invalid JSON'})

        code = payload.get('code') if isinstance(payload, dict) else None
        if not isinstance(code, str):
            return self.send_json(400, {'error': 'Missing scene code'})
        try:
            validate_scene_code(code)
        except UnsafeScene as exc:
            return self.send_json(400, {'error': str(exc)})

        audio_bytes = None
        audio_b64 = payload.get('audio_b64')
        audio_ext = str(payload.get('audio_ext') or 'mp3')
        if isinstance(audio_b64, str) and audio_b64:
            if len(audio_b64) > MAX_AUDIO_B64:
                return self.send_json(400, {'error': 'Audio too large'})
            try:
                audio_bytes = base64.b64decode(audio_b64, validate=True)
            except Exception:
                return self.send_json(400, {'error': 'Invalid base64 audio'})

        try:
            mp4, cache_state = render_or_get(code, audio_bytes, audio_ext)
        except Busy:
            return self.send_json(503, {'error': 'Explainer renderer is busy'})
        except subprocess.TimeoutExpired:
            return self.send_json(504, {'error': 'Animation render timed out'})
        except Exception as exc:
            sys.stderr.write(f'[manim] render error: {exc}\n')
            return self.send_json(422, {'error': str(exc)[:400]})

        self.send_response(200)
        self.send_header('Content-Type', 'video/mp4')
        self.send_header('Content-Length', str(len(mp4)))
        self.send_header('X-Cache', cache_state)
        self.end_headers()
        self.wfile.write(mp4)


def main():
    os.makedirs(CACHE, exist_ok=True)
    port = int(os.environ.get('PORT', '8882'))
    server = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    sys.stderr.write(f'[manim] listening on :{port} (ffmpeg={bool(shutil.which("ffmpeg"))})\n')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
