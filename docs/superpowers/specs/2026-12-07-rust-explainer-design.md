# Rust explainer renderer — design

Approved 2026-12-07 ("Approve design").

## Why

The ▶ Explainer used Manim: the AI wrote Python and a sidecar ran it behind an
AST allowlist. That allowlist was bypassable (`from manim.utils.file_ops import os`),
so the live Explainer was switched off. The user asked for both Python sidecars
to become Rust. Goal: the same narrated explainer videos, with **no AI-written
code ever executed**.

## Approaches

1. **Rust renderer from a scene description (chosen).** The AI returns data
   (a list of timed steps); a Rust service validates it and draws every frame.
   Nothing the AI writes is run.
2. Harden the Python sandbox (seccomp, no network, per-render container). Still
   runs AI code; rejected by the user.
3. Render in the browser (canvas + MediaRecorder). No server cost, but no
   narration muxing, inconsistent across devices, and the video can't be cached.

## Scene format (what the AI returns)

`{ title, narration, steps: Step[] }`. Canvas is 16 × 9 units, origin in the
centre, y up (Manim-like). Each step: `at` (seconds), `dur` (seconds, default
0.8), `do`, `id`, plus fields used by that action:

- `do: "add"` with `kind` one of `circle` (x, y, r), `rect` (x, y, w, h),
  `dot` (x, y), `line` / `arrow` (x, y, x2, y2), `text` (x, y, text, size),
  `axes` (x, y, w, h, xmin, xmax, ymin, ymax), `graph` (`on` = an axes id,
  `expr`). Optional `color` (one of a fixed palette name: cyan, amber, white,
  emerald, rose, violet) and `fill` (bool).
- `do: "move"` (x, y), `"fade_out"`, `"recolor"` (color), `"highlight"`.

Expressions: numbers, `x`, `pi`, `e`, `+ - * / ^`, parentheses, unary minus,
`sin cos tan exp sqrt abs ln`. Parsed by a small Rust parser; anything else is
rejected. Non-finite values leave gaps in the graph.

## Renderer (`explainer/`, Rust)

- tiny_http, same API as the Manim service: `GET /health`,
  `POST /render {scene, audio_b64?, audio_ext?}` → `video/mp4`.
- Validates: ≤ 80 steps, ≤ 40 objects, `at` in 0..40 s, `dur` in 0..5 s,
  coordinates within ±20, text ≤ 80 chars, expr ≤ 120 chars, ids unique and
  referenced ids exist, request body ≤ 16 MB. Invalid → 422 with a plain message.
- Draws 854 × 480 frames at 24 fps with tiny-skia; text with fontdue and
  DejaVu Sans. Dark background `#111318`, brand accents, eased (smoothstep)
  animation; "add" draws strokes on progressively and fades fills/text in.
- ffmpeg (fixed arguments, frames on stdin) encodes H.264; with narration the
  timeline is stretched to fit the audio (at most 2×) and audio muxed as AAC.
- One render at a time, small queue (busy → 503), 120 s timeout kills ffmpeg,
  SHA-256 disk cache with LRU pruning (as in the depth service).
- Container: read-only, cap_drop ALL, no-new-privileges, non-root, internal
  `render` network, pids/memory limits.

## App changes

- Backend: `services/manim.ts` → `services/explainer.ts` (`EXPLAINER_URL`),
  AI schema returns steps; stored in `lesson_explainers.code` as
  `{"v":1,"steps":[...]}`. Rows that don't parse as v1 (old Python) are
  treated as not generated and regenerated on open.
- Frontend: modal says "Animated explainer", and shows the scene steps as a
  readable list instead of Python.
- `manim/` deleted; compose service `explainer` replaces `manim`.

## Left to the builder

Exact easing curves, stroke widths, font sizes per `size` value, palette hex
values beyond the existing four, and the step-list wording in the modal.
