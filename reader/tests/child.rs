//! The child process limits, with a debug build (READER_TEST_MISBEHAVE only works there): run with plain `cargo test`.
use lwa_reader::ReadError;
use lwa_reader::child::{Kind, TOO_SLOW, failed, run_with};
use std::path::Path;
use std::time::{Duration, Instant};

const PROGRAM: &str = env!("CARGO_BIN_EXE_reader");
const SMALL_PDF: &[u8] = include_bytes!("small.pdf");

/// Each test sets the variable for its own children only, via a lock (tests run in parallel threads).
fn with_misbehave<T>(how: &str, f: impl FnOnce() -> T) -> T {
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    unsafe { std::env::set_var("READER_TEST_MISBEHAVE", how) };
    let out = f();
    unsafe { std::env::remove_var("READER_TEST_MISBEHAVE") };
    out
}

fn no_children_left() -> bool {
    // Any process still running our binary as `--one` shows here (call it while holding the lock in with_misbehave).
    let me = std::process::id().to_string();
    std::fs::read_dir("/proc").unwrap().flatten().all(|e| {
        let status = std::fs::read_to_string(e.path().join("status")).unwrap_or_default();
        let cmd = std::fs::read(e.path().join("cmdline")).unwrap_or_default();
        !(status.contains(&format!("PPid:\t{me}\n")) && cmd.windows(5).any(|w| w == b"--one"))
    })
}

#[test]
#[cfg_attr(not(debug_assertions), ignore = "the misbehaving hook is in debug builds only")]
fn hang_is_killed_at_limit() {
    let start = Instant::now();
    // Checked while still holding the lock: once it's let go, the next test may start a child of its own.
    let (r, none_left) = with_misbehave("hang", || {
        let r = run_with(Path::new(PROGRAM), Kind::Pdf, SMALL_PDF, Duration::from_secs(1));
        (r, no_children_left())
    });
    assert_eq!(r, Err(TOO_SLOW));
    assert!(start.elapsed() < Duration::from_secs(3), "took {:?}", start.elapsed());
    assert!(none_left, "the killed child is gone");
}

#[test]
#[cfg_attr(not(debug_assertions), ignore = "the misbehaving hook is in debug builds only")]
fn crash_is_could_not_read() {
    let r = with_misbehave("crash", || run_with(Path::new(PROGRAM), Kind::Docx, b"x", Duration::from_secs(10)));
    assert_eq!(r, Err(failed(Kind::Docx)));
}

#[test]
#[cfg_attr(not(debug_assertions), ignore = "the misbehaving hook is in debug builds only")]
fn oom_is_refused() {
    let r = with_misbehave("oom", || run_with(Path::new(PROGRAM), Kind::Zip, b"x", Duration::from_secs(20)));
    assert_eq!(r, Err(failed(Kind::Zip)));
}

#[test]
#[cfg_attr(not(debug_assertions), ignore = "the misbehaving hook is in debug builds only")]
fn partial_output_is_rejected() {
    let r = with_misbehave("partial", || run_with(Path::new(PROGRAM), Kind::Pdf, SMALL_PDF, Duration::from_secs(10)));
    assert_eq!(r, Err(failed(Kind::Pdf)));
}

#[test]
fn good_pdf_round_trip() {
    if std::env::var_os("PDFIUM_DIR").is_none() {
        return eprintln!("skipped: set PDFIUM_DIR");
    }
    let out = with_misbehave("", || run_with(Path::new(PROGRAM), Kind::Pdf, SMALL_PDF, Duration::from_secs(10))).unwrap();
    let v: serde_json::Value = serde_json::from_slice(&out).unwrap();
    assert_eq!(v["pages"].as_array().unwrap().len(), 3);
}

#[test]
fn a_refusal_passes_through() {
    let r = with_misbehave("", || run_with(Path::new(PROGRAM), Kind::Docx, b"not a zip", Duration::from_secs(10)));
    assert_eq!(r, Err(ReadError::bad("That Word file could not be read.")));
}

/// The real work fits in the limits: the corpus's biggest files read through a child within 30 s and 640 MB.
#[test]
fn corpus_reads_within_limits() {
    let Some(dir) = std::env::var_os("LWA_READER_CORPUS").map(std::path::PathBuf::from) else {
        return eprintln!("skipped: set LWA_READER_CORPUS");
    };
    for (name, kind) in [("irs-p17.pdf", Kind::Pdf), ("us-constitution.pdf", Kind::Pdf), ("wiki-ja-photosynthesis.pdf", Kind::Pdf), ("gen-docx-long.docx", Kind::Docx)] {
        let bytes = std::fs::read(dir.join(name)).unwrap();
        let start = Instant::now();
        let r = with_misbehave("", || run_with(Path::new(PROGRAM), kind, &bytes, Duration::from_secs(30)));
        assert!(r.is_ok(), "{name}: {r:?}");
        println!("{name}: {:?} through a child", start.elapsed());
    }
    let pages = std::fs::read(dir.join("gen-pages-1001.pdf")).unwrap();
    let r = with_misbehave("", || run_with(Path::new(PROGRAM), Kind::Pdf, &pages, Duration::from_secs(30)));
    assert_eq!(r, Err(ReadError::bad("That PDF has too many pages (limit is 1000).")));
}
