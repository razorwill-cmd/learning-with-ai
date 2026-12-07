"""Fetch Depth Anything V2 Small (ONNX) into /opt/hf during docker build and run a smoke inference."""
import os
import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download

REPO = os.environ.get('DEPTH_REPO', 'onnx-community/depth-anything-v2-small')
MODEL_FILE = os.environ.get('DEPTH_FILE', 'onnx/model_quantized.onnx')
FALLBACK_FILE = 'onnx/model.onnx'


def main():
    try:
        path = hf_hub_download(repo_id=REPO, filename=MODEL_FILE)
    except Exception:
        path = hf_hub_download(repo_id=REPO, filename=FALLBACK_FILE)
    print(f'Downloaded depth model to {path}')
    sess = ort.InferenceSession(path, providers=['CPUExecutionProvider'])
    inp_name = sess.get_inputs()[0].name
    dummy = np.zeros((1, 3, 518, 518), dtype=np.float32)
    out = sess.run(None, {inp_name: dummy})[0]
    print(f'Smoke test ok: input={inp_name} output={out.shape}')


if __name__ == '__main__':
    main()
