# Voices in Rust: design

Approved 2026-12-07 ("Approve design").

## Why
The voice service (`tts/`, Python + PyTorch) is the last Python service. Its image is 2.8 GB on the processor and
9.9 GB built for an NVIDIA card. Rust is the project's default language, and depth and explainer already moved.
The goals:
- a much smaller image;
- faster start;
- one language for all the services.

## Goals
- **Same voices, same pronunciation:** Kokoro-82M, the same 13 English voices (`tts/voices.py`), and
  pronunciation that matches today's misaki 0.9.4 output.
- **Same HTTP contract,** so the backend and frontend do not change:
  - `GET /voices` returns `{"voices":[{"id","name","accent"}]}`.
  - `GET /health` returns `{"ok":true,"device":"cpu"|"cuda"}`.
  - `POST /speak {"text","voice"}` returns audio (MP3) with header `X-Cache: hit|miss` and `Cache-Control: private, max-age=86400`.
  - Errors are JSON `{"message"}`:
    - 400 for unknown voice, bad JSON, or text not 1–500 characters after trimming;
    - 400 when there is no Content-Length;
    - 413 for a body over 64 KB;
    - 404 for any other path;
    - 503 when busy;
    - 500 when speech fails.
- **Same behaviour:**
  - The disk cache in `TTS_CACHE` (default /cache) is keyed by sha256 of `voice\ntext`. It is capped by `TTS_CACHE_MB` (default 1024), with the oldest files going first, down to 90%.
  - One speech job runs at a time, with `TTS_QUEUE` (default 8) allowed to wait; more get a 503.
  - A request whose asker has gone is not spoken.
  - `TTS_THREADS` and `TTS_DEVICE` are honoured.
  - No lesson text is ever logged.
- **Graphics card:** an image built for CUDA uses the card when the container is given one, and the processor otherwise. The build choice stays a build argument, so `update.sh`'s KEEP_ARGS keeps it.

## Non-goals
- New voices or languages.
- Streaming audio.
- Changes to the backend, frontend or compose contract.

## Approach (chosen: A)
- **A (chosen).** Text to phonemes with **misaki-rs**, a Rust port of misaki 0.9.4 with the same lexicons and POS tagger, and espeak-ng for unknown words. Speech from the official ONNX export of Kokoro-82M v1.0 on **ort**, the same runtime as depth.
- B. espeak-ng for all phonemes. Rejected: noticeably worse stress and names.
- C. Rust server around the Python G2P. Rejected: keeps most of the size.

## Design
- **Phonemes:** misaki-rs with US or GB by the voice's first letter (`a` or `b`).
  - Phoneme strings are mapped to ids with Kokoro's `config.json` vocab; unknown symbols are dropped.
  - More than 510 ids are split at sentence or clause punctuation into pieces of at most 510, and the audio is joined, as KPipeline does.
  - Empty output gives 0.2 s of silence.
- **Model:** the full-precision `onnx/model.onnx` from onnx-community/Kokoro-82M-v1.0-ONNX, pinned by commit and sha256.
  - Inputs: `input_ids` int64 `[1, n+2]` (0 padding at both ends), `style` float32 `[1,256]` (row `n` of the voice's 510×256 table), and `speed` 1.0.
  - Output: 24 kHz float samples.
- **Voices:** the 13 voice tables are fetched at build time, pinned by sha256, and loaded at start.
- **Audio:** MP3 via LAME (`mp3lame-encoder`), mono, 24 kHz.
- **Device:** a `cuda` cargo feature builds with ort's CUDA provider on an NVIDIA CUDA runtime base image. The Dockerfile's `ARG DEVICE=cpu|cuda` replaces `TORCH_INDEX`, and `update.sh`'s KEEP_ARGS gets `DEVICE`.
  - For the images already built with `TORCH_INDEX` (cu126), the first update maps cu126 to `DEVICE=cuda`.
- **Container:** the same as today: non-root, read-only, offline at run time, reachable only from the backend.

## Proof before switching
1. A phoneme-parity test: a few hundred sentences from real lesson text, turned into phonemes by Python misaki (today's image) and by the Rust service. They must match exactly, or any difference must be listed and accepted.
2. The user listens to the same passages from both, side by side.
3. A timing comparison on the processor and on the card against today's service, and the image sizes.

## Rollout
- The new image replaces `learning-with-ai-tts`; the Python one is kept as `:python-previous`.
- `tests/tts/run.sh`, install.sh and README are updated, and the update path is tested.
