//! Learning with AI explainer video service. The AI writes a scene description (data,
//! never code); this validates it, draws every frame in Rust and pipes them to ffmpeg,
//! muxing the Kokoro narration. Finished videos are cached on disk (EXPLAINER_CACHE).
//!
//!   GET  /health   {"ok": true, "engine": "lwa-explainer"}
//!   POST /render   {"scene": {...}, "audio_b64"?: "...", "audio_ext"?: "mp3"|"wav"} -> video/mp4

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::Engine;
use lwa_explainer::draw::{HEIGHT, Renderer, WIDTH};
use lwa_explainer::scene::{Scene, Timeline, validate};
use sha2::{Digest, Sha256};
use tiny_http::{Header, Method, Request, Response, Server};

const MAX_BODY: usize = 16 * 1024 * 1024;
const FPS: f64 = 24.0;
const MAX_STRETCH: f64 = 2.0;
const MAX_SECONDS: f64 = 90.0;
const RENDER_VERSION: &str = "lwa-explainer-1";

fn env_or(name: &str, default: &str) -> String {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| default.to_string())
}

struct State {
    font: Vec<u8>,
    render_lock: Mutex<()>,
    cache: PathBuf,
    limit: u64,
    queue: usize,
    timeout: Duration,
    admitted: AtomicUsize,
    last_prune: AtomicU64,
    prune_lock: Mutex<()>,
    jobs: AtomicU64,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// A scratch folder under /tmp, removed when dropped.
struct Scratch(PathBuf);

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn audio_seconds(path: &Path, ext: &str) -> Option<f64> {
    let out = Command::new("ffprobe")
        .args(["-v", "error", "-f", ext, "-show_entries", "format=duration", "-of", "csv=p=0"])
        .arg(path)
        .stdin(Stdio::null())
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout).trim().parse::<f64>().ok().filter(|s| s.is_finite() && *s > 0.0)
}

/// Draws the timeline and encodes it as H.264 MP4, with narration if given.
fn render(state: &State, tl: &Timeline, audio: Option<(&[u8], &str)>) -> Result<Vec<u8>, String> {
    let dir = std::env::temp_dir().join(format!("lwa-explainer-{}-{}", std::process::id(), state.jobs.fetch_add(1, Ordering::Relaxed)));
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let scratch = Scratch(dir);
    let out = scratch.0.join("out.mp4");

    // With narration, stretch the timeline to fit it (at most 2×), then hold the last frame.
    let mut stretch = 1.0;
    let mut seconds = tl.duration;
    let audio_path = match audio {
        Some((bytes, ext)) => {
            let ext = if ext == "wav" { "wav" } else { "mp3" };
            let path = scratch.0.join(format!("narration.{ext}"));
            fs::write(&path, bytes).map_err(|e| e.to_string())?;
            let len = audio_seconds(&path, ext).ok_or("could not read the narration audio")?;
            stretch = (len / tl.duration).clamp(1.0, MAX_STRETCH);
            seconds = (tl.duration * stretch).max(len + 0.5);
            Some((path, ext))
        }
        None => None,
    };
    let seconds = seconds.min(MAX_SECONDS);
    let frames = (seconds * FPS).ceil() as usize;

    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-nostdin", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba"])
        .args(["-s", &format!("{WIDTH}x{HEIGHT}"), "-r", "24", "-i", "pipe:0"]);
    if let Some((path, ext)) = &audio_path {
        cmd.args(["-f", ext, "-i"]).arg(path).args(["-c:a", "aac", "-b:a", "128k", "-af", "apad", "-shortest"]);
    }
    cmd.args(["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-threads", "4", "-pix_fmt", "yuv420p", "-movflags", "+faststart"])
        .arg(&out)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    let mut renderer = Renderer::new(&state.font)?;
    let mut child = cmd.spawn().map_err(|e| format!("could not start ffmpeg: {e}"))?;
    let mut stdin = child.stdin.take().ok_or("ffmpeg has no input")?;
    let mut stderr = child.stderr.take().ok_or("ffmpeg has no error output")?;
    let errors = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });

    // The watchdog kills ffmpeg at the deadline even if a frame or a pipe write stalls;
    // a killed ffmpeg makes the next write fail, which ends the frame loop.
    let deadline = Instant::now() + state.timeout;
    let child = Arc::new(Mutex::new(child));
    let finished = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let watchdog = {
        let (child, finished) = (Arc::clone(&child), Arc::clone(&finished));
        std::thread::spawn(move || {
            while !finished.load(Ordering::Relaxed) {
                if Instant::now() >= deadline {
                    let _ = child.lock().unwrap_or_else(|p| p.into_inner()).kill();
                    return;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        })
    };
    let mut failed = None;
    for i in 0..frames {
        if Instant::now() > deadline {
            failed = Some("rendering took too long".to_string());
            break;
        }
        let pix = renderer.frame(tl, i as f64 / FPS / stretch);
        if let Err(e) = stdin.write_all(pix.data()) {
            failed = Some(if Instant::now() >= deadline { "rendering took too long".to_string() } else { format!("ffmpeg stopped reading: {e}") });
            break;
        }
    }
    drop(stdin);
    let status = loop {
        let polled = child.lock().unwrap_or_else(|p| p.into_inner()).try_wait();
        match polled {
            Ok(Some(status)) => break Some(status),
            Ok(None) if Instant::now() < deadline && failed.is_none() => std::thread::sleep(Duration::from_millis(50)),
            _ => break None,
        }
    };
    {
        let mut c = child.lock().unwrap_or_else(|p| p.into_inner());
        if status.is_none() {
            let _ = c.kill();
        }
        let _ = c.wait();
    }
    finished.store(true, Ordering::Relaxed);
    let _ = watchdog.join();
    let log = errors.join().unwrap_or_default();
    if let Some(e) = failed {
        return Err(e);
    }
    match status {
        Some(s) if s.success() => fs::read(&out).map_err(|e| e.to_string()),
        Some(_) => Err(format!("ffmpeg failed: {}", log.trim())),
        None => Err("encoding took too long".into()),
    }
}

fn cached(path: &Path) -> Option<Vec<u8>> {
    let data = fs::read(path).ok()?;
    if let Ok(f) = fs::File::options().append(true).open(path) {
        let _ = f.set_modified(SystemTime::now()); // most recently used
    }
    Some(data)
}

fn prune(state: &State) {
    let t = now();
    if t.saturating_sub(state.last_prune.load(Ordering::Relaxed)) < 60 {
        return;
    }
    let Ok(_guard) = state.prune_lock.try_lock() else { return };
    state.last_prune.store(t, Ordering::Relaxed);
    let Ok(dir) = fs::read_dir(&state.cache) else { return };
    let mut files: Vec<(SystemTime, u64, PathBuf)> = dir
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|x| x == "mp4"))
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            m.is_file().then(|| (m.modified().unwrap_or(UNIX_EPOCH), m.len(), e.path()))
        })
        .collect();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    if total <= state.limit {
        return;
    }
    files.sort();
    for (_, size, path) in files {
        if total <= state.limit / 10 * 9 {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            total -= size;
        }
    }
}

fn keep(state: &State, path: &Path, data: &[u8]) {
    let tmp = path.with_extension(format!("{}.tmp", state.jobs.fetch_add(1, Ordering::Relaxed)));
    if fs::write(&tmp, data).and_then(|_| fs::rename(&tmp, path)).is_ok() {
        prune(state);
    } else {
        let _ = fs::remove_file(&tmp);
    }
}

enum Outcome {
    Video(Vec<u8>, &'static str),
    Invalid(String),
    Busy,
    Failed,
}

fn handle_render(state: &State, raw: &[u8]) -> Outcome {
    let body: serde_json::Value = match serde_json::from_slice(raw) {
        Ok(v) => v,
        Err(_) => return Outcome::Invalid("Request is not JSON.".into()),
    };
    let scene: Scene = match serde_json::from_value(body.get("scene").cloned().unwrap_or_default()) {
        Ok(s) => s,
        Err(e) => return Outcome::Invalid(format!("Scene is not in the expected format: {e}")),
    };
    let tl = match validate(&scene) {
        Ok(tl) => {
            if !tl.skipped.is_empty() {
                eprintln!("[explainer] skipped {} step(s): {}", tl.skipped.len(), tl.skipped.join("; "));
            }
            tl
        }
        Err(e) => return Outcome::Invalid(format!("Scene was rejected: {e}")),
    };
    let audio = match body.get("audio_b64").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        Some(b64) => match base64::engine::general_purpose::STANDARD.decode(b64) {
            Ok(bytes) => Some(bytes),
            Err(_) => return Outcome::Invalid("Narration audio is not valid base64.".into()),
        },
        None => None,
    };
    let ext = if body.get("audio_ext").and_then(|v| v.as_str()) == Some("wav") { "wav" } else { "mp3" };

    let mut h = Sha256::new();
    h.update(RENDER_VERSION);
    h.update(body["scene"].to_string());
    if let Some(a) = &audio {
        h.update(ext);
        h.update(a);
    }
    let digest: String = h.finalize().iter().map(|b| format!("{b:02x}")).collect();
    let path = state.cache.join(format!("{digest}.mp4"));
    if let Some(hit) = cached(&path) {
        return Outcome::Video(hit, "hit");
    }
    // One render at a time, with at most `queue` more waiting. RAII guard prevents slot leaks on panic.
    struct AdmitGuard<'a>(&'a AtomicUsize);
    impl Drop for AdmitGuard<'_> {
        fn drop(&mut self) {
            self.0.fetch_sub(1, Ordering::SeqCst);
        }
    }
    if state.admitted.fetch_add(1, Ordering::SeqCst) > state.queue {
        state.admitted.fetch_sub(1, Ordering::SeqCst);
        return Outcome::Busy;
    }
    let _admit = AdmitGuard(&state.admitted);
    let _turn = state.render_lock.lock().unwrap_or_else(|p| p.into_inner());
    match cached(&path) {
        Some(hit) => Outcome::Video(hit, "hit"),
        None => match render(state, &tl, audio.as_deref().map(|a| (a, ext))) {
            Ok(mp4) => {
                keep(state, &path, &mp4);
                Outcome::Video(mp4, "miss")
            }
            Err(e) => {
                eprintln!("[explainer] render failed: {e}");
                Outcome::Failed
            }
        },
    }
}

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("valid header")
}

fn json(req: Request, code: u16, body: serde_json::Value) {
    let _ = req.respond(Response::from_string(body.to_string()).with_status_code(code).with_header(header("Content-Type", "application/json")));
}

fn handle(state: &State, mut req: Request) {
    match (req.method(), req.url()) {
        (Method::Get, "/health") => json(req, 200, serde_json::json!({ "ok": true, "engine": "lwa-explainer" })),
        (Method::Post, "/render") => {
            let length = req.body_length().unwrap_or(0);
            if length == 0 || length > MAX_BODY {
                return json(req, 400, serde_json::json!({ "error": "Request must be between 1 byte and 16 MB" }));
            }
            let mut raw = Vec::with_capacity(length);
            if req.as_reader().take(length as u64).read_to_end(&mut raw).is_err() || raw.len() != length {
                return json(req, 400, serde_json::json!({ "error": "Truncated request" }));
            }
            match handle_render(state, &raw) {
                Outcome::Video(mp4, cache) => {
                    let _ = req.respond(Response::from_data(mp4).with_header(header("Content-Type", "video/mp4")).with_header(header("X-Cache", cache)));
                }
                Outcome::Invalid(msg) => json(req, 422, serde_json::json!({ "error": msg })),
                Outcome::Busy => json(req, 503, serde_json::json!({ "error": "The explainer renderer is busy. Try again in a minute." })),
                Outcome::Failed => json(req, 503, serde_json::json!({ "error": "Could not render this animation right now." })),
            }
        }
        _ => json(req, 404, serde_json::json!({ "error": "Not found" })),
    }
}

/// One second of silent 16-bit mono WAV, to test the narration path.
fn silent_wav() -> Vec<u8> {
    let (rate, n) = (16_000u32, 16_000u32);
    let mut w = Vec::new();
    w.extend(b"RIFF");
    w.extend((36 + n * 2).to_le_bytes());
    w.extend(b"WAVEfmt ");
    w.extend(16u32.to_le_bytes());
    w.extend(1u16.to_le_bytes());
    w.extend(1u16.to_le_bytes());
    w.extend(rate.to_le_bytes());
    w.extend((rate * 2).to_le_bytes());
    w.extend(2u16.to_le_bytes());
    w.extend(16u16.to_le_bytes());
    w.extend(b"data");
    w.extend((n * 2).to_le_bytes());
    w.extend(vec![0u8; (n * 2) as usize]);
    w
}

const SMOKE_SCENE: &str = r#"{ "steps": [
  { "at": 0, "do": "add", "id": "t", "kind": "text", "x": 0, "y": 3.4, "text": "y = x²  √  π", "size": 0.6 },
  { "at": 0.2, "dur": 1, "do": "add", "id": "ax", "kind": "axes", "x": 0, "y": -0.6, "w": 10, "h": 6, "xmin": -3, "xmax": 3, "ymin": -1, "ymax": 9 },
  { "at": 0.8, "dur": 1, "do": "add", "id": "g", "kind": "graph", "on": "ax", "expr": "x^2", "color": "amber" },
  { "at": 1.0, "do": "add", "id": "a", "kind": "arrow", "x": -6, "y": 2, "x2": -3.5, "y2": 0.5, "color": "rose" },
  { "at": 1.2, "do": "add", "id": "c", "kind": "circle", "x": 5.5, "y": 2, "r": 0.7, "fill": true, "color": "violet" },
  { "at": 1.6, "dur": 0.6, "do": "move", "id": "c", "x": 5.5, "y": -2 },
  { "at": 2.0, "do": "highlight", "id": "g" },
  { "at": 2.2, "do": "fade_out", "id": "a" }
]}"#;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let font_path = env_or("EXPLAINER_FONT", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf");
    let state = Arc::new(State {
        font: fs::read(&font_path).map_err(|e| format!("font {font_path}: {e}"))?,
        render_lock: Mutex::new(()),
        cache: PathBuf::from(env_or("EXPLAINER_CACHE", "/cache")),
        limit: env_or("EXPLAINER_CACHE_MB", "1024").parse::<u64>().unwrap_or(1024) * 1024 * 1024,
        queue: env_or("EXPLAINER_QUEUE", "2").parse().unwrap_or(2),
        timeout: Duration::from_secs(env_or("EXPLAINER_TIMEOUT_SEC", "120").parse().unwrap_or(120)),
        admitted: AtomicUsize::new(0),
        last_prune: AtomicU64::new(0),
        prune_lock: Mutex::new(()),
        jobs: AtomicU64::new(0),
    });
    Renderer::new(&state.font)?;

    let args: Vec<String> = std::env::args().collect();
    // `--still <scene.json> <seconds> <out.png>` draws one frame (for checking the look).
    if args.get(1).map(String::as_str) == Some("--still") && args.len() == 5 {
        let scene: Scene = serde_json::from_slice(&fs::read(&args[2])?)?;
        let tl = validate(&scene)?;
        Renderer::new(&state.font)?.frame(&tl, args[3].parse()?).save_png(&args[4])?;
        return Ok(());
    }
    // `--smoke` renders a sample scene with and without narration (used while building the image).
    if args.iter().any(|a| a == "--smoke") {
        let tl = validate(&serde_json::from_str(SMOKE_SCENE)?)?;
        let plain = render(&state, &tl, None)?;
        let voiced = render(&state, &tl, Some((&silent_wav(), "wav")))?;
        if plain.len() < 1000 || voiced.len() < 1000 || &plain[4..8] != b"ftyp" {
            return Err("smoke render produced no video".into());
        }
        println!("smoke ok: {} and {} byte videos", plain.len(), voiced.len());
        return Ok(());
    }

    fs::create_dir_all(&state.cache)?;
    let port = env_or("PORT", "8882");
    let server = Server::http(format!("0.0.0.0:{port}")).map_err(|e| e.to_string())?;
    eprintln!("[explainer] listening on :{port}");
    for req in server.incoming_requests() {
        let state = Arc::clone(&state);
        // A request is dropped (not the server) if no thread can be started for it.
        if let Err(e) = std::thread::Builder::new().spawn(move || handle(&state, req)) {
            eprintln!("[explainer] could not start a request thread: {e}");
        }
    }
    Ok(())
}
