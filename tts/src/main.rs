//! The voices service: GET /voices, GET /health, POST /speak {text, voice} → MP3. One speech at a time; up to
//! TTS_QUEUE more may wait, the rest get 503. Lesson text is never logged.
use lwa_tts::cache::Cache;
use lwa_tts::http::{self, Request};
use lwa_tts::speech::{self, Device, Engine, RATE};
use lwa_tts::{mp3, voices::VOICES};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

struct Service {
    engine: Engine,
    cache: Cache,
    speaking: Mutex<()>,
    waiting: AtomicUsize,
    queue: usize,
}

/// A place in the line: given back when dropped.
struct Admitted<'a>(&'a AtomicUsize);

impl Drop for Admitted<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

impl Service {
    /// One speaking plus `queue` waiting may be in the line at once.
    fn admit(&self) -> Option<Admitted<'_>> {
        let limit = self.queue + 1;
        self.waiting
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |n| (n < limit).then_some(n + 1))
            .ok()
            .map(|_| Admitted(&self.waiting))
    }

    fn speak(&self, stream: &mut TcpStream, text: &str, voice: &str) {
        let key = Cache::key(voice, text);
        if let Some(data) = self.cache.get(&key) {
            return reply_mp3(stream, &data, true);
        }
        let Some(_place) = self.admit() else {
            return http::write_error(stream, 503, "Busy: too many waiting.");
        };
        let _turn = self.speaking.lock().unwrap_or_else(|e| e.into_inner());
        // Someone else may have asked for the same words while this one waited.
        if let Some(data) = self.cache.get(&key) {
            return reply_mp3(stream, &data, true);
        }
        if http::gone(stream) {
            return; // the asker left while waiting: don't spend the time
        }
        match self.engine.speak(text, voice).and_then(|samples| mp3::encode(&samples, RATE)) {
            Ok(data) => {
                self.cache.put(&key, &data);
                reply_mp3(stream, &data, false);
            }
            Err(e) => {
                eprintln!("[tts] {e}");
                http::write_error(stream, 500, "The speech could not be made.");
            }
        }
    }

    fn handle(&self, mut stream: TcpStream) {
        let req = match http::read_request(&mut stream) {
            Ok(r) => r,
            Err((status, message)) => return http::write_error(&mut stream, status, message),
        };
        let Request { method, path, body } = req;
        match (method.as_str(), path.as_str()) {
            ("GET", "/voices") => {
                let list: Vec<_> = VOICES.iter().map(|(id, name, accent)| serde_json::json!({ "id": id, "name": name, "accent": accent })).collect();
                json(&mut stream, serde_json::json!({ "voices": list }));
            }
            ("GET", "/health") => json(&mut stream, serde_json::json!({ "ok": true, "device": self.engine.device() })),
            ("POST", "/speak") => match http::validate(&body) {
                Ok((text, voice)) => self.speak(&mut stream, &text, &voice),
                Err((status, message)) => http::write_error(&mut stream, status, &message),
            },
            _ => http::write_error(&mut stream, 404, "Not found."),
        }
    }
}

fn json(stream: &mut TcpStream, value: serde_json::Value) {
    http::write_response(stream, 200, "application/json", &[], value.to_string().as_bytes());
}

fn reply_mp3(stream: &mut TcpStream, data: &[u8], hit: bool) {
    let headers = [("X-Cache", if hit { "hit" } else { "miss" }), ("Cache-Control", "private, max-age=86400")];
    http::write_response(stream, 200, "audio/mpeg", &headers, data);
}

fn env_or(name: &str, default: usize) -> usize {
    std::env::var(name).ok().and_then(|v| v.trim().parse().ok()).unwrap_or(default)
}

fn main() {
    let assets = PathBuf::from(std::env::var("TTS_ASSETS").unwrap_or_else(|_| "/opt/kokoro".into()));
    let engine = Engine::load(&assets, Device::from_env()).unwrap_or_else(|e| {
        eprintln!("[tts] could not load the voices from {}: {e}", assets.display());
        std::process::exit(1);
    });

    if std::env::args().any(|a| a == "--smoke") {
        for (voice, text) in [
            ("af_heart", "Spaced practice beats cramming."),
            ("am_mentor", "Warm studio blends sound natural too."),
            ("bm_george", "Teach it back: Kubernetes, copied."),
        ] {
            let start = std::time::Instant::now();
            match engine.speak(text, voice).and_then(|s| mp3::encode(&s, RATE).map(|m| (s.len(), m.len()))) {
                Ok((samples, bytes)) => println!(
                    "{voice}: {:.2} s of speech, {bytes} bytes of mp3, made in {:.2} s on the {}",
                    samples as f32 / RATE as f32,
                    start.elapsed().as_secs_f32(),
                    engine.device()
                ),
                Err(e) => {
                    eprintln!("[tts] smoke test failed for {voice}: {e}");
                    std::process::exit(1);
                }
            }
        }
        return;
    }

    let cache_dir = PathBuf::from(std::env::var("TTS_CACHE").unwrap_or_else(|_| "/cache".into()));
    let _ = std::fs::create_dir_all(&cache_dir);
    let cache = Cache::new(cache_dir, env_or("TTS_CACHE_MB", 1024) as u64 * 1024 * 1024);
    let queue = env_or("TTS_QUEUE", 8);
    let port = env_or("PORT", 8880);
    let service = Arc::new(Service { engine, cache, speaking: Mutex::new(()), waiting: AtomicUsize::new(0), queue });

    let listener = TcpListener::bind(("0.0.0.0", port as u16)).unwrap_or_else(|e| {
        eprintln!("[tts] could not listen on {port}: {e}");
        std::process::exit(1);
    });
    println!(
        "Kokoro speech ready on {port} ({} voices, mp3, on the {}, {} threads, {queue} may wait)",
        VOICES.len(),
        service.engine.device(),
        speech::threads()
    );
    for stream in listener.incoming().flatten() {
        let service = Arc::clone(&service);
        std::thread::spawn(move || service.handle(stream));
    }
}
