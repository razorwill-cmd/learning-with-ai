# Natural voices for Listen: Kokoro-82M on the server

Asked 2026-12-02: "https://huggingface.co/hexgrad/Kokoro-82M get this running for reading the lessons", then
"Yes, build it" to the design below (Kokoro as a speech service on the server; the downloads listed were approved).

## Design
- **`tts/` — the speech service.** A small Python server (stdlib `http.server`, threaded) around the official `kokoro` package. It loads Kokoro-82M once, has one American and one British pipeline sharing the model, and makes speech one request at a time (a lock), with 4 threads.
  - The image (`python:3.12-slim`) holds espeak-ng, CPU-only PyTorch, `kokoro`/`misaki[en]`, the spaCy English model misaki needs, and the model and six voices from `hexgrad/Kokoro-82M`. Everything is fetched at build time; at run time it works offline (`HF_HUB_OFFLINE=1`), as a non-root user, with no published port.
  - `GET /voices` → `{ voices: [{ id, name, accent }] }`. The voices are Heart, Bella and Michael (US), and Emma, George and Fable (UK).
  - `POST /speak {text, voice}` → MP3 at 24 kHz (WAV if this libsndfile can't write MP3). The answer is cached on disk in the `tts-cache` volume, keyed by voice and text, and capped at `TTS_CACHE_MB` (default 1024; oldest removed first). The `X-Cache: hit|miss` header says which.
- **Compose:** service `tts`, under profile `tts`, so it is optional. Other self-hosters build it only if they want it (`docker compose --profile tts up -d --build`). The backend finds it at `TTS_URL` (default `http://tts:8880`). With no service, there are no Kokoro voices and nothing else changes.
- **Backend:**
  - `GET /api/tts/voices` (signed in) returns the service's voices, cached for 60 s (30 s when unreachable, as `[]`).
  - `POST /api/tts {text, voice}` (signed in) passes the request to the service and streams the audio back.
    - The voice must be one of the service's voices.
    - Text is 1–3000 characters.
    - Each person gets 300 requests per 15 minutes.
    - 503 if the service is unreachable.
- **Listen bar:**
  - A voice menu (`#listen-voice`) lists the Kokoro voices ("Heart · US" …) and "Device voice". The choice is remembered per browser (`listen-voice`). The default is the first Kokoro voice if there is one, otherwise the device voice.
  - With a Kokoro voice:
    - Each paragraph's audio is fetched and played in one `<audio>` element (unlocked in the Listen tap, for iPhones).
    - The next paragraph is fetched while one plays.
    - Speed is `playbackRate`.
    - Pause and resume carry on in the paragraph.
    - The passage being read is marked and kept in view, as now.
  - If Kokoro fails partway, the player switches to the device voice and says so. If there's no device voice either, it says that.
  - The Listen button shows when there's a device voice **or** a Kokoro voice.

## Tests (written first)
- `tests/tts/run.sh`, the real service:
  - The image builds.
  - The container runs with no network.
  - It lists its voices (13 since 2026-12-02: the English voices graded C or better), and every one speaks.
  - `/speak` gives audio longer than a second for a sentence.
  - The same request again is a cache hit.
  - It runs as a non-root user.
- The click-through uses `tests/e2e/fake-tts.js` (voices; 0.2 s of silent WAV; `/count`, `/break`, `/mend`), proxied as `/tts-count`, `/tts-break`, `/tts-mend`.
  - The existing Listen step chooses "Device voice" first.
  - A new step checks:
    - Kokoro is the default voice and the menu lists it.
    - Pressing Listen fetches the first paragraph, plays it (audio stood in for), and moves on.
    - The next paragraph is fetched ahead.
    - A paragraph heard again isn't fetched again.
    - Speed sets `playbackRate`.
    - Pause and Play resume the same audio.
    - When the service breaks, it switches to the device voice and says so.
    - With no device voice, Listen still shows and the menu has no "Device voice".
- `tests/security.py`: `/api/tts` needs sign-in; an unknown voice and over-long text are refused; the voices are listed; the 301st request in 15 minutes is refused.

## Deploying to the running app
- Build `learning-with-ai-tts:latest` from main.
- Add the `tts` service and `tts-cache` volume to the app folder's own `compose.yaml` (backed up first), and start it.
- Then `scripts/update.sh` as usual for the backend and frontend.

## Rulings
- **Any text, not only lessons.** `/api/tts` reads any text a signed-in person sends, within the limits above, rather than only lesson text. Cost if wrong: someone on the site could use it as a free reader for other text, which only costs CPU on this server.
- **Per-browser voice choice**, like the speed. Cost if wrong: a person picks it again on another device.
- **Six English voices.** Kokoro has 54 voices in 8 languages; lessons are in English. Cost if wrong: more can be added to the list later.
- **No GPU.** A CPU is enough for an 82M model. Cost if wrong: the first read of each paragraph takes a few seconds.
- **Voices.** More English voices were added on request (2026-12-02): all those graded C or better in VOICES.md, 13 in all. The voices graded D and F are left out, because they had too little training audio. Cost if wrong: someone misses a particular low-graded voice.
