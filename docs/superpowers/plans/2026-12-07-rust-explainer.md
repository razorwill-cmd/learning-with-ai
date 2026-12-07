# Rust Explainer Renderer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline; chosen for this project). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the Manim Python sidecar with a Rust service that renders explainer videos from an AI-written scene description, so no AI code runs.

**Architecture:** `explainer/` Rust crate (lib: scene model, validation, expression parser, frame rasteriser; bin: HTTP server, ffmpeg pipe, cache). Backend asks the AI for steps, stores them as JSON, forwards to the service. Frontend lists steps instead of Python.

**Tech Stack:** Rust 2024 (serde, serde_json, tiny-skia, fontdue, tiny_http, sha2, base64), ffmpeg in the container, TypeScript backend/frontend.

**Spec:** docs/superpowers/specs/2026-12-07-rust-explainer-design.md

## Global Constraints

- 854 × 480, 24 fps, background `#111318`; canvas 16 × 9 units, origin centre, y up.
- Limits: ≤ 80 steps, ≤ 40 objects, at ∈ [0, 40], dur ∈ [0, 5], |coord| ≤ 20, text ≤ 80 chars, expr ≤ 120 chars, body ≤ 16 MB.
- Same HTTP API as Manim: `GET /health`, `POST /render {scene, audio_b64?, audio_ext?}` → video/mp4; 422 invalid scene, 503 busy.
- Stored form: `{"v":1,"steps":[...]}` in `lesson_explainers.code`; anything else = not generated.
- Commit as razorwill-cmd; never commit tests/e2e/driver.js.

## Review Focus

- AI returns a step referencing an id that was never added / already faded → 422, not a panic.
- Expression with division by zero or sqrt of negative → gaps, no NaN pixels or panic.
- Narration much longer than scene → timeline stretched at most 2×, then last frame held.
- Old Python row in DB → regenerated on open, not sent to the renderer.
- Client disconnect mid-render → ffmpeg killed, slot released.

---

### Task 1: Expression parser (`explainer/src/expr.rs`)

- Produces: `pub fn parse(src: &str) -> Result<Expr, String>`, `impl Expr { pub fn eval(&self, x: f64) -> f64 }`.
- [ ] Tests: `sin(pi/2)` → 1; `2^3^2` → 512 (right assoc); `-x^2` at 3 → −9; `sqrt(x)` at −1 → NaN; rejects `foo(x)`, `x;`, `1e999999` length > 120, nesting > 32.
- [ ] Implement recursive descent; run `cargo test --lib expr`.

### Task 2: Scene model + validation (`explainer/src/scene.rs`)

- Produces: `pub struct Step`, `pub struct Scene { pub steps: Vec<Step> }`, `pub fn validate(scene: &Scene) -> Result<Timeline, String>`, `Timeline { objects: Vec<Obj>, duration: f64 }` where each `Obj` holds its kind, base props and its sorted list of timed changes.
- [ ] Tests: valid sample scene passes; unknown `do`/`kind`/color rejected; dup id rejected; move on unknown id rejected; graph `on` must be an axes; limits from Global Constraints each rejected; duration = max(at+dur) + 1.0.

### Task 3: Rasteriser (`explainer/src/draw.rs`)

- Produces: `pub fn frame(tl: &Timeline, t: f64, font: &fontdue::Font) -> tiny_skia::Pixmap`.
- [ ] Tests (pixel checks): t=0 all background; filled cyan circle at centre after its add → centre pixel cyan; after fade_out → background; text draws non-background pixels in its box; move ends at new position; graph of `1/x` renders without panic.

### Task 4: Server (`explainer/src/main.rs`, Dockerfile, compose)

- Consumes Tasks 1–3. ffmpeg via `std::process::Command` with fixed args; ffprobe for audio length; stretch factor `min(audio/duration, 2)`.
- [ ] `--smoke` renders a sample scene with audio-less ffmpeg; Docker build runs `cargo test` and the smoke.
- [ ] compose.yaml: `explainer` service (profile `explainer`), `EXPLAINER_URL` on backend, pids_limit 64, mem_limit 1g.

### Task 5: Backend + frontend

- [ ] `backend/services/explainerScene.ts`: `parseStored(code: string): Step[] | null`, `toStored(steps): string`; tests: v1 round-trips; Python text → null.
- [ ] `services/explainer.ts` replaces manim.ts; routes use it; AI schema with steps; regenerate when `parseStored` is null.
- [ ] Modal: title "Animated explainer", step list; db types.
- [ ] Backend tests + tsc + frontend build pass. Delete `manim/`.

### Task 6: Test copy, review, deploy

- [ ] Test copy: generate + watch an explainer end to end (real AI).
- [ ] Fresh reviewer on the branch; fix Critical/Important.
- [ ] Deploy via update.sh; build `learning-with-ai-explainer:latest`; swap live compose `manim` → `explainer`; verify `/api/explainer/status` true and a video renders.
