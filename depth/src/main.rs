//! Depth Anything V2 Small (ONNX) service for Learning with AI's 3D Depth Explorer.
//!
//! Takes an image over HTTP and returns a normalised 8-bit grayscale depth map PNG
//! (bright = closer, dark = farther), cached on disk (DEPTH_CACHE, capped at DEPTH_CACHE_MB).
//!
//!   GET  /health   {"ok": true, "model": "..."}
//!   POST /depth    raw image bytes -> image/png depth map; header X-Cache: hit | miss

use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use image::imageops::FilterType;
use image::{DynamicImage, GrayImage, ImageDecoder, ImageFormat, ImageReader, Limits};
use lwa_depth::{INPUT_SIZE, normalize, output_size, to_chw};
use ort::session::Session;
use ort::session::builder::GraphOptimizationLevel;
use ort::value::Tensor;
use sha2::{Digest, Sha256};
use tiny_http::{Header, Method, Request, Response, Server};

const MAX_BYTES: usize = 10 * 1024 * 1024;
const MAX_PIXELS: u64 = 40_000_000; // guard against decompression bombs

fn env_or(name: &str, default: &str) -> String {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| default.to_string())
}

struct State {
    session: Mutex<Session>,
    model: String,
    cache: PathBuf,
    limit: u64,
    queue: usize,
    admitted: AtomicUsize,
    last_prune: AtomicU64,
    prune_lock: Mutex<()>,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn decode(raw: &[u8]) -> Result<DynamicImage, String> {
    let mut reader = ImageReader::new(Cursor::new(raw)).with_guessed_format().map_err(|e| e.to_string())?;
    if !matches!(reader.format(), Some(ImageFormat::Jpeg | ImageFormat::Png | ImageFormat::Gif | ImageFormat::WebP | ImageFormat::Bmp | ImageFormat::Tiff)) {
        return Err("unsupported image format".into());
    }
    let mut limits = Limits::default();
    limits.max_alloc = Some(512 * 1024 * 1024);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    let (w, h) = decoder.dimensions();
    if w == 0 || h == 0 || w as u64 * h as u64 > MAX_PIXELS {
        return Err("image is too large".into());
    }
    let orientation = decoder.orientation().map_err(|e| e.to_string())?;
    let mut img = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    img.apply_orientation(orientation);
    Ok(img)
}

fn estimate_depth(state: &State, raw: &[u8]) -> Result<Vec<u8>, String> {
    let img = decode(raw)?.to_rgb8();
    let (orig_w, orig_h) = img.dimensions();
    let resized = image::imageops::resize(&img, INPUT_SIZE, INPUT_SIZE, FilterType::CatmullRom);
    let side = INPUT_SIZE as usize;
    let input = Tensor::from_array(([1usize, 3, side, side], to_chw(resized.as_raw()))).map_err(|e| e.to_string())?;

    let (depth, dw, dh) = {
        let mut session = state.session.lock().unwrap_or_else(|p| p.into_inner());
        let outputs = session.run(ort::inputs![input]).map_err(|e| e.to_string())?;
        let (shape, data) = outputs[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
        let dims: Vec<i64> = shape.iter().copied().collect();
        let (h, w) = match dims.as_slice() {
            [.., h, w] => (*h as u32, *w as u32),
            _ => return Err("unexpected model output".into()),
        };
        (data.to_vec(), w, h)
    };
    if depth.len() != (dw * dh) as usize {
        return Err("unexpected model output size".into());
    }

    let map = GrayImage::from_raw(dw, dh, normalize(&depth)).ok_or("bad depth buffer")?;
    let (out_w, out_h) = output_size(orig_w, orig_h);
    let out = image::imageops::resize(&map, out_w, out_h, FilterType::CatmullRom);
    let mut png = Vec::new();
    DynamicImage::ImageLuma8(out).write_to(&mut Cursor::new(&mut png), ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(png)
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
        .filter(|e| e.path().extension().is_some_and(|x| x == "png"))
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
    let tmp = path.with_extension(format!("{:?}.tmp", std::thread::current().id()).replace(['(', ')'], ""));
    if fs::write(&tmp, data).and_then(|_| fs::rename(&tmp, path)).is_ok() {
        prune(state);
    } else {
        let _ = fs::remove_file(&tmp);
    }
}

enum Outcome {
    Png(Vec<u8>, &'static str),
    Busy,
    Bad,
}

struct AdmitGuard<'a>(&'a AtomicUsize);

impl Drop for AdmitGuard<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

fn compute_or_get(state: &State, raw: &[u8]) -> Outcome {
    let digest: String = Sha256::digest(raw).iter().map(|b| format!("{b:02x}")).collect();
    let path = state.cache.join(format!("{digest}.png"));
    if let Some(hit) = cached(&path) {
        return Outcome::Png(hit, "hit");
    }
    // One render at a time, with at most `queue` more waiting. RAII guard prevents slot leaks on panic.
    if state.admitted.fetch_add(1, Ordering::SeqCst) > state.queue {
        state.admitted.fetch_sub(1, Ordering::SeqCst);
        return Outcome::Busy;
    }
    let _admit = AdmitGuard(&state.admitted);
    match cached(&path) {
        Some(hit) => Outcome::Png(hit, "hit"),
        None => match estimate_depth(state, raw) {
            Ok(png) => {
                keep(state, &path, &png);
                Outcome::Png(png, "miss")
            }
            Err(e) => {
                eprintln!("[depth] error: {e}");
                Outcome::Bad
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
        (Method::Get, "/health") => {
            let model = state.model.clone();
            json(req, 200, serde_json::json!({ "ok": true, "model": model }))
        }
        (Method::Post, "/depth") => {
            let length = req.body_length().unwrap_or(0);
            if length == 0 || length > MAX_BYTES {
                return json(req, 400, serde_json::json!({ "error": "Image must be between 1 byte and 10 MB" }));
            }
            let mut raw = Vec::with_capacity(length);
            if req.as_reader().take(length as u64).read_to_end(&mut raw).is_err() || raw.len() != length {
                return json(req, 400, serde_json::json!({ "error": "Truncated upload" }));
            }
            match compute_or_get(state, &raw) {
                Outcome::Png(png, cache) => {
                    let _ = req.respond(Response::from_data(png).with_header(header("Content-Type", "image/png")).with_header(header("X-Cache", cache)));
                }
                Outcome::Busy => json(req, 503, serde_json::json!({ "error": "Depth service is busy" })),
                Outcome::Bad => json(req, 400, serde_json::json!({ "error": "Could not decode image" })),
            }
        }
        _ => json(req, 404, serde_json::json!({ "error": "Not found" })),
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let model = env_or("DEPTH_REPO", "onnx-community/depth-anything-v2-small");
    let model_path = env_or("DEPTH_MODEL", "/opt/model/model.onnx");
    let threads: usize = env_or("DEPTH_THREADS", "0").parse().unwrap_or(0);
    let threads = if threads == 0 { std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(4) } else { threads };

    let env = ort::init().build()?;
    let session = Session::builder(&env)?
        .with_optimization_level(GraphOptimizationLevel::All)
        .unwrap_or_else(|e| e.recover())
        .with_intra_threads(threads)
        .unwrap_or_else(|e| e.recover())
        .with_inter_threads(1)
        .unwrap_or_else(|e| e.recover())
        .commit_from_file(&model_path)?;

    let state = Arc::new(State {
        session: Mutex::new(session),
        model,
        cache: PathBuf::from(env_or("DEPTH_CACHE", "/cache")),
        limit: env_or("DEPTH_CACHE_MB", "512").parse::<u64>().unwrap_or(512) * 1024 * 1024,
        queue: env_or("DEPTH_QUEUE", "4").parse().unwrap_or(4),
        admitted: AtomicUsize::new(0),
        last_prune: AtomicU64::new(0),
        prune_lock: Mutex::new(()),
    });
    fs::create_dir_all(&state.cache)?;

    // `--smoke` runs one inference on a blank picture (used while building the image).
    if std::env::args().any(|a| a == "--smoke") {
        let mut blank = Vec::new();
        DynamicImage::new_rgb8(64, 48).write_to(&mut Cursor::new(&mut blank), ImageFormat::Png)?;
        let png = estimate_depth(&state, &blank)?;
        println!("smoke ok: {} byte depth map", png.len());
        return Ok(());
    }

    let port = env_or("PORT", "8881");
    let server = Server::http(format!("0.0.0.0:{port}")).map_err(|e| e.to_string())?;
    eprintln!("[depth] listening on :{port} ({})", state.model);
    for req in server.incoming_requests() {
        let state = Arc::clone(&state);
        std::thread::spawn(move || handle(&state, req));
    }
    Ok(())
}
