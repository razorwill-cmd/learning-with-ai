# Voices in Rust Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Python Kokoro service in `tts/` with a Rust service that has the same HTTP contract, the same voices and the same pronunciation.

**Architecture:**
- **Pronunciation:** misaki-rs turns text into phonemes, with espeak-ng for unknown words.
- **Speech:** Kokoro-82M v1.0 (ONNX) runs on ort and makes 24 kHz samples; LAME encodes them as MP3.
- **Server:** a small std-only HTTP/1.1 server on raw TCP sockets, so a waiting request can check whether its asker has gone (the Python service used `MSG_PEEK`). It keeps the disk cache, the queue limit and the single speech lock.

**Tech Stack:**
- Rust (edition 2024)
- misaki-rs 0.11.0 (default `espeak` feature; its build needs cmake and clang)
- ort `=2.0.0-rc.15` (as depth; a `cuda` feature)
- mp3lame-encoder
- sha2, serde_json

**Spec:** docs/superpowers/specs/2026-12-07-rust-voices-design.md

## Global Constraints
- HTTP:
  - `GET /voices` returns `{"voices":[{"id","name","accent"}]}`.
  - `GET /health` returns `{"ok":true,"device":"cpu"|"cuda"}`.
  - `POST /speak {"text","voice"}` returns `audio/mpeg` with `X-Cache: hit|miss` and `Cache-Control: private, max-age=86400`.
  - Errors are JSON `{"message"}`: 400 (unknown voice, bad JSON or not an object, text not 1–500 characters after trimming, missing or bad Content-Length), 413 (body over 64 KB), 404, 503 (`Busy: too many waiting.`), 500 (`The speech could not be made.`).
- Port 8880.
- Environment: `TTS_CACHE` (default /cache), `TTS_CACHE_MB` (default 1024), `TTS_QUEUE` (default 8), `TTS_THREADS`, and `TTS_DEVICE` (cpu|cuda; the default is cuda when built with it and a card answers).
- Cache: the key is sha256(`voice + "\n" + text`), stored as `<hex>.mp3`. A hit touches the file's mtime. The prune runs at most once per 60 s, removes the oldest files once the total is over the limit, and goes down to 90%. A failed write only logs `[tts] not cached: <error>`.
- Lesson text is never logged.
- The voices are exactly `tts/voices.py`'s 13, in order; Heart is first.
- Container:
  - user uid 10001;
  - read-only and offline at run time;
  - the model and voices are fetched at build time, pinned by sha256.
- Commits are by razorwill-cmd <razorwill@icloud.com> and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `tests/e2e/driver.js`.

## Review Focus
1. Text that phonemizes to more than 510 ids (500 characters of numbers or symbols): it must still speak, split at punctuation, and not crash ort. This is pinned in Task 2.
2. Text made only of punctuation or emoji (the phonemes are empty): the result is 0.2 s of silence, not a 500. Pinned in Task 2.
3. An asker who disconnects while queued: the speech is never made, and the next identical request is a cache `miss`. Pinned in Task 4 and run in Task 5.
4. A cache directory that is read-only or full: speech is still returned every time, never a 500. Pinned in Task 3 and run in Task 5.
5. A body that is smaller than its Content-Length, or a slow client: the read times out after 30 s and frees the worker; other requests are still served. Pinned in Task 4.

---

### Task 1: Crate, phonemes and ids, with a parity check against today's Python

**Files:**
- Create: `tts/Cargo.toml` (package `lwa-tts`, binary `lwa-tts`).
- Create: `tts/src/lib.rs`, `tts/src/phonemes.rs`, `tts/src/voices.rs`.
- Create: `tts/tests/parity/corpus.txt`, `tts/tests/parity/us.txt`, `tts/tests/parity/gb.txt`.
- Create: `tts/tests/parity.rs`.
- The Python files stay until Task 5.

**Interfaces:**
- Produces:
  - `voices::VOICES: [(&str, &str, &str); 13]`, copied from voices.py.
  - `voices::is_british(id: &str) -> bool`: the first letter is `b`.
  - `phonemes::Phonemizer::new() -> Phonemizer`: it holds one misaki `G2P` for US and one for GB.
  - `Phonemizer::phonemes(&self, text: &str, british: bool) -> String`: the result of misaki `g2p().0`, or an empty string on error.
  - `phonemes::Vocab::from_config(json: &str) -> Vocab`: reads the `vocab` object of Kokoro `config.json`.
  - `Vocab::ids(&self, ps: &str) -> Vec<i64>`: unknown characters are dropped.
  - `phonemes::chunks(ids: &[i64], vocab: &Vocab, max: usize) -> Vec<Vec<i64>>`, with `max` = 510.

- [ ] **Step 1: Make the fixtures.**
  - `corpus.txt`: the prose sentences of `backend/services/sampleCourse.ts` and `demo.ts`. Exclude lines that look like code or web addresses: any of ``= ( ) { } [ ] < > / \ _ ` $ # @``, `:` followed by a non-space, `http`, or a dot between letters. Expect about 164 lines.
  - `us.txt` and `gb.txt`: each line through Python `misaki.en.G2P(trf=False, british=…, fallback=espeak.EspeakFallback(british=…))(line)[0]`. Run inside `learning-with-ai-tts:latest` with `--network none`.
- [ ] **Step 2: Write the failing tests** in `tts/tests/parity.rs` and as unit tests in `phonemes.rs`:
  - `parity_us`: at least 99% of lines match `us.txt` exactly. Print every difference.
  - `parity_gb`: at least 98% match `gb.txt`. ("runnable" is a known espeak-version difference.)
  - `ids_drop_unknown`: `Vocab` with `{"a":1,"b":2}`; `ids("a?b")` returns `[1,2]`.
  - `chunks_split_at_punctuation`: 1,200 ids with a `.` id every 100 give chunks of at most 510, each ending at a `.` where one exists, and their concatenation equals the input.
  - `chunks_hard_split`: 1,200 ids without punctuation give chunks of at most 510 that concatenate to the input.
  - `empty_text`: `phonemes("🙂 …", false)` gives ids that are empty or only punctuation, without a panic.
- [ ] **Step 3: Run `cargo test` in a `rust:1-trixie` container with cmake and clang.**
  Expected: FAIL to compile (the functions are missing).
- [ ] **Step 4: Implement.** `chunks` scans back from `max` for the last id of `.!?;:,—…` and splits after it. If there is none, it splits at `max`.
- [ ] **Step 5: Run the tests again.** Expected: PASS. Record the parity numbers.
- [ ] **Step 6: Commit** with the message "Voices in Rust: phonemes and ids, matching today's pronunciation".

### Task 2: Speech: model, voices, chunked synthesis, MP3

**Files:**
- Create: `tts/src/speech.rs`, `tts/src/mp3.rs`, `tts/fetch.sh` (build-time download, checked by sha256).
- Test: unit tests in those files, plus `tts/tests/speech.rs`. It is `#[ignore]` unless `LWA_TTS_ASSETS` points at the downloaded files.

**Interfaces:**
- Consumes: from Task 1, `Phonemizer`, `Vocab`, `chunks`, `VOICES` and `is_british`.
- Produces:
  - `speech::Engine::load(dir: &Path, device: Device) -> Result<Engine, String>`. It loads `model.onnx`, `config.json` and `voices/<id>.bin`, where each voice is 510×256 little-endian f32.
  - `Engine::device(&self) -> &'static str`: `"cpu"` or `"cuda"`.
  - `Engine::speak(&self, text: &str, voice: &str) -> Result<Vec<f32>, String>`.
  - `speech::Device::from_env() -> Device`.
  - `mp3::encode(samples: &[f32], rate: u32) -> Result<Vec<u8>, String>`: mono, CBR 64 kbps, so the duration is bytes ÷ 8000 seconds (what Task 5's checks rely on).
- The model inputs are `input_ids` `[1, n+2]` int64 (0 at both ends), `style` `[1,256]` (row `n` of the voice, `n` = the chunk's id count), and `speed` `[1]` = 1.0.
- `fetch.sh` downloads from `onnx-community/Kokoro-82M-v1.0-ONNX` at a pinned commit: `onnx/model.onnx`, the 13 `voices/<id>.bin`, and `config.json` (from `hexgrad/Kokoro-82M`, pinned). It fails on any sha256 mismatch. Record the hashes from the first download.

- [ ] **Step 1: Write the failing tests:**
  - `mp3_length`: 24,000 samples (1 s) encode to MP3 that starts with an ID3 tag or a frame sync `0xFFE`, and the byte count ÷ 8000 is within 0.1 s of 1.0.
  - `speak_sentence` (ignored without assets): "Spaced practice beats cramming." with `af_heart` gives between 1.2 and 4 s of samples.
  - `speak_long`: 500 characters of "1234567890, " still speaks (more than 510 ids, so it is chunked), and the length is over 10 s.
  - `speak_empty`: "!!!" gives exactly 4,800 samples of silence.
  - `every_voice`: each of the 13 voices speaks "Hello, I can read your lessons." for at least 0.8 s.
- [ ] **Step 2: Run them.** Expected: FAIL (functions missing).
- [ ] **Step 3: Implement.** Use ort `Session` with intra-op threads from `TTS_THREADS` (default: the number of CPUs). Use the CUDA provider when `cfg(feature="cuda")` and the device is cuda; if CUDA fails to register, fall back to the CPU and report `"cpu"`.
- [ ] **Step 4: Run with the downloaded assets.** Expected: PASS. Note the time a sentence takes on the CPU.
- [ ] **Step 5: Commit** with the message "Voices in Rust: Kokoro on ort, MP3 out".

### Task 3: Disk cache

**Files:**
- Create: `tts/src/cache.rs`, with unit tests.

**Interfaces:**
- Produces:
  - `cache::Cache::new(dir: PathBuf, limit_bytes: u64) -> Cache`.
  - `Cache::key(voice: &str, text: &str) -> String`: the sha256 hex.
  - `Cache::get(&self, key: &str) -> Option<Vec<u8>>`: touches the mtime.
  - `Cache::put(&self, key: &str, data: &[u8])`: writes a unique tmp file, renames it, then runs `prune`; failures are logged without text.
  - `Cache::prune(&self, force: bool)`.

- [ ] **Step 1: Write the failing tests:**
  - `key_matches_python`: `key("af_heart","Hello")` equals sha256 of `"af_heart\nHello"` (the same files as the Python cache, so the live cache stays valid).
  - `put_then_get`.
  - `get_touches_mtime`.
  - `prune_oldest_to_90_percent`: a 1,000-byte limit with five 300-byte files of rising mtimes leaves the newest three or fewer, totalling 900 bytes or less.
  - `prune_once_a_minute`: a second non-forced prune within 60 s does nothing.
  - `readonly_dir_put_is_harmless`: `put` into a read-only directory doesn't panic, and `get` returns None.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Only `*.mp3` files count toward the total.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** with the message "Voices in Rust: disk cache".

### Task 4: HTTP server, queue, gone-check, main

**Files:**
- Create: `tts/src/http.rs`, `tts/src/main.rs`, with unit tests in `http.rs`.

**Interfaces:**
- Consumes: from Task 2, `Engine::speak`, `Engine::device` and `mp3::encode`; from Task 3, `Cache`.
- Produces:
  - `http::Request { method: String, path: String, body: Vec<u8> }`.
  - `http::read_request(stream: &mut TcpStream) -> Result<Request, (u16, &'static str)>`. It sets a 30 s read timeout. A missing or invalid Content-Length gives `(400,"Send a Content-Length.")`; over 64 KB gives `(413,"Too long.")`.
  - `http::write_response(stream, status, mime, extra_headers: &[(&str,&str)], body)`: always `Connection: close`.
  - `http::gone(stream: &TcpStream) -> bool`: a non-blocking `peek` of 1 byte, where `Ok(0)` or an error other than WouldBlock means gone.
- `main`:
  - Listen on 0.0.0.0:8880 and spawn a thread per connection.
  - An `admit` counter allows QUEUE+1 at once, with an RAII guard that decrements on drop.
  - One `Mutex` around speaking.
  - On a cache miss: take admit (or 503); lock; check the cache again; if `gone`, drop silently; speak, encode, `put`.
  - Print one start line: `Kokoro speech ready on 8880 (13 voices, mp3, on the <device>, <n> threads, <q> may wait)`.
  - `lwa-tts --smoke` speaks one sentence with `af_heart` and one with `bm_george`, prints their durations, and exits 0 (used at image build).

- [ ] **Step 1: Write the failing tests**, using a `TcpListener` on 127.0.0.1:0 within each test:
  - `bad_length_400`: Content-Length `abc` or `-5` gives 400 with a JSON message.
  - `too_long_413`.
  - `slow_client_times_out`: a Content-Length of 10 with 2 bytes sent returns an error within 31 s. Use a 1 s timeout in the test through a `read_request_with_timeout(stream, Duration)` variant that `read_request` calls.
  - `gone_detects_close`: a client connects and closes, then `gone` returns true. With the client still open, it returns false.
  - `validate`: a pure `fn validate(body:&[u8]) -> Result<(String,String),(u16,String)>`:
    - unknown voice → 400 "Unknown voice.";
    - `[1,2]` → 400 "Send a JSON object.";
    - `not json` → 400 "Send JSON.";
    - text that is only whitespace, or 501 characters → 400 "Send 1 to 500 characters.";
    - a valid body returns `(trimmed text, voice)`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** `http.rs`, `validate` (in `main.rs` or `lib.rs`) and `main`.
- [ ] **Step 4: Run them.** Expected: PASS. Then `cargo clippy -- -D warnings` is clean.
- [ ] **Step 5: Commit** with the message "Voices in Rust: HTTP server, queue, gone check".

### Task 5: Image, service test, install and update, switch

**Files:**
- Replace: `tts/Dockerfile`.
- Delete: `tts/server.py`, `tts/voices.py`, `tts/fetch.py`, `tts/requirements.txt`, `tts/constraints.txt`.
- Rewrite: `tests/tts/run.sh`.
- Modify: `scripts/update-lib.sh` (`KEEP_ARGS`, `kept_args`), `tests/update/run.sh` (a check of the TORCH_INDEX mapping), README.md (the GPU section and the stack table), and install.sh (the size in the `--tts` help).

- [ ] **Step 1: Dockerfile.**
  - `ARG DEVICE=cpu`.
  - Build stage: rust:1-trixie with cmake, clang and `libclang-dev`. It runs `cargo test --release --locked`, which includes the parity tests, then builds with `--features cuda` when DEVICE=cuda.
  - Fetch stage: `fetch.sh`.
  - Runtime: `debian:trixie-slim` for cpu, or `nvidia/cuda:12.6.3-cudnn-runtime-ubuntu24.04` for cuda, picked with a `FROM runtime-${DEVICE}` stage alias. It runs as user `tts` (uid 10001), creates `/cache` owned by tts, runs `RUN lwa-tts --smoke`, exposes 8880, and has `CMD ["lwa-tts"]`.
- [ ] **Step 2: Rewrite `tests/tts/run.sh`** with the same checks and names.
  - Requests come from a helper container that shares the service's network (`docker run --rm --network container:$NAME python:3.12-slim python -c …`). The service has no Python.
  - Audio duration is MP3 bytes ÷ 8000.
  - `GPU=1` uses an image built with `--build-arg DEVICE=cuda` and expects `device == cuda` and at least 3× faster than heard.
- [ ] **Step 3: update-lib.sh.**
  - `KEEP_ARGS=(TORCH_INDEX DEVICE)`.
  - `kept_args` turns `TORCH_INDEX=…/cu…` into `DEVICE=cuda`, and drops any other TORCH_INDEX value.
  - A test in `tests/update/run.sh` section (0): an image built with `TORCH_INDEX=https://example.invalid/cu126` gives `DEVICE=cuda`, and one built with `…/cpu` gives nothing.
- [ ] **Step 4: Run.**
  - `tests/tts/run.sh` on the CPU build: all PASS.
  - `GPU=1 IMAGE=<cuda build> tests/tts/run.sh`: all PASS.
  - `tests/update/run.sh`: all PASS.
  - shellcheck is clean.
  - Record the image sizes and the speed on each.
- [ ] **Step 5: Listening comparison.** Make the same three passages with the Python image and the Rust image into `/home/william/learning-with-ai-studio/docs/superpowers/voice-compare/`, which is git-ignored and not committed. Ask the user to listen before the live switch.
- [ ] **Step 6: Commit** with the message "Voices in Rust: the service replaces the Python one". Then do the final review, merge and push.
- [ ] **Step 7: Live switch, after the user's listening OK.**
  - Tag the current `learning-with-ai-tts:gpu` as `:python-previous`.
  - Run `scripts/update.sh` with the environment isolation (`env -u DB_PASSWORD -u JWT_SECRET -u LWA_TEST_PORT -u COMPOSE_PROFILES -u EXPLAINER_URL -u LWA_TEST_KEY`). It rebuilds tts with `DEVICE=cuda` from the kept build argument.
  - Check `/health` reports cuda and Listen speaks in the app.
