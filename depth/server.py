"""Depth Anything V2 Small (ONNX) sidecar for Learning with AI's 3D Depth Explorer.

Accepts an image over HTTP, estimates a normalized 8-bit grayscale depth map PNG (bright = closer,
dark = farther), and caches results on disk (DEPTH_CACHE, capped at DEPTH_CACHE_MB) so each image
is only computed once.

  GET  /health          {"ok": true, "model": "..."}
  POST /depth           raw image bytes -> image/png depth map; header X-Cache: hit | miss
"""
import hashlib
import io
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 40_000_000  # guard against decompression bombs

REPO = os.environ.get('DEPTH_REPO', 'onnx-community/depth-anything-v2-small')
MODEL_FILE = os.environ.get('DEPTH_FILE', 'onnx/model_quantized.onnx')
FALLBACK_FILE = 'onnx/model.onnx'
CACHE = os.environ.get('DEPTH_CACHE', '/cache')
LIMIT = int(os.environ.get('DEPTH_CACHE_MB', '512')) * 1024 * 1024
MAX_BYTES = 10 * 1024 * 1024
QUEUE = int(os.environ.get('DEPTH_QUEUE', '4'))
INPUT_SIZE = 518
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)


def load_session():
    try:
        path = hf_hub_download(repo_id=REPO, filename=MODEL_FILE, local_files_only=True)
    except Exception:
        path = hf_hub_download(repo_id=REPO, filename=FALLBACK_FILE, local_files_only=True)
    opts = ort.SessionOptions()
    threads = int(os.environ.get('DEPTH_THREADS') or min(os.cpu_count() or 4, 4))
    opts.intra_op_num_threads = max(1, threads)
    opts.inter_op_num_threads = 1
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return ort.InferenceSession(path, sess_options=opts, providers=['CPUExecutionProvider'])


session = load_session()
INPUT_NAME = session.get_inputs()[0].name
lock = threading.Lock()
admit = threading.BoundedSemaphore(QUEUE + 1)
prune_lock = threading.Lock()
last_prune = 0.0


class Busy(Exception):
    pass


def estimate_depth(raw: bytes) -> bytes:
    with Image.open(io.BytesIO(raw)) as im:
        im = ImageOps.exif_transpose(im).convert('RGB')
        orig_w, orig_h = im.size
        resized = im.resize((INPUT_SIZE, INPUT_SIZE), Image.Resampling.BICUBIC)
        arr = np.asarray(resized, dtype=np.float32) / 255.0
    chw = np.transpose(arr, (2, 0, 1))
    tensor = ((chw - MEAN) / STD)[None, :, :, :]

    pred = session.run(None, {INPUT_NAME: tensor})[0]
    depth = np.squeeze(pred).astype(np.float32)

    # Robust percentile normalization avoids stray outlier pixels flattening the 3D relief.
    lo = float(np.percentile(depth, 1.0))
    hi = float(np.percentile(depth, 99.0))
    if hi - lo < 1e-6:
        norm = np.zeros_like(depth, dtype=np.uint8)
    else:
        norm = np.clip((depth - lo) / (hi - lo), 0.0, 1.0)
        norm = (norm * 255.0).round().astype(np.uint8)

    # Match original aspect ratio (capped at 768px on the long edge for crisp, compact maps).
    scale = min(1.0, 768.0 / max(orig_w, orig_h))
    out_w = max(16, int(round(orig_w * scale)))
    out_h = max(16, int(round(orig_h * scale)))
    out_img = Image.fromarray(norm, mode='L').resize((out_w, out_h), Image.Resampling.BICUBIC)

    buf = io.BytesIO()
    out_img.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


def prune():
    global last_prune
    if time.time() - last_prune < 60 or not prune_lock.acquire(blocking=False):
        return
    try:
        if time.time() - last_prune < 60:
            return
        files = []
        for e in os.scandir(CACHE):
            if not e.name.endswith('.png'):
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


def compute_or_get(raw: bytes):
    digest = hashlib.sha256(raw).hexdigest()
    path = os.path.join(CACHE, f'{digest}.png')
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
            data = estimate_depth(raw)
        keep(path, data)
        return data, 'miss'
    finally:
        admit.release()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write(f'[depth] {fmt % args}\n')

    def send_json(self, code: int, obj: dict):
        body = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/health':
            return self.send_json(200, {'ok': True, 'model': REPO})
        return self.send_json(404, {'error': 'Not found'})

    def do_POST(self):
        if self.path != '/depth':
            return self.send_json(404, {'error': 'Not found'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            return self.send_json(400, {'error': 'Invalid Content-Length'})
        if length <= 0 or length > MAX_BYTES:
            return self.send_json(400, {'error': 'Image must be between 1 byte and 10 MB'})
        raw = self.rfile.read(length)
        if len(raw) != length:
            return self.send_json(400, {'error': 'Truncated upload'})
        try:
            png, cache_state = compute_or_get(raw)
        except Busy:
            return self.send_json(503, {'error': 'Depth service is busy'})
        except Exception as exc:
            sys.stderr.write(f'[depth] error: {exc}\n')
            return self.send_json(400, {'error': 'Could not decode image'})
        self.send_response(200)
        self.send_header('Content-Type', 'image/png')
        self.send_header('Content-Length', str(len(png)))
        self.send_header('X-Cache', cache_state)
        self.end_headers()
        self.wfile.write(png)


def main():
    os.makedirs(CACHE, exist_ok=True)
    port = int(os.environ.get('PORT', '8881'))
    server = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    sys.stderr.write(f'[depth] listening on :{port} ({REPO})\n')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
