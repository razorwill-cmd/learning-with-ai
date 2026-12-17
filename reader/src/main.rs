//! The file reader: POST /pdf, /docx and /zip → the text of a PDF's pages, a Word file's text, or a SCORM
//! package's files; POST /ocr → the text of a PDF's scanned pages, one line each as they are read; GET /health. Each read runs in its own limited child process (`reader --one <kind>`); a few run
//! at once and a few more may wait. No file contents or extracted text are ever logged.
use lwa_reader::child::{self, Kind};
use lwa_reader::http::{self, Head};
use lwa_reader::queue::Queue;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::time::Duration;

/// How long one read may take before its process is killed.
const READ_LIMIT: Duration = Duration::from_secs(280);
/// How long a request may wait for its turn.
const WAIT_LIMIT: Duration = Duration::from_secs(10);
const BUSY: &str = "Busy: try again in a moment.";
/// How long to wait after a connection could not be taken.
const ACCEPT_PAUSE: Duration = Duration::from_millis(100);

/// `reader --one <kind>`: read stdin as that kind, answer on stdout (exit 0), or "<status> <message>" (exit 3).
fn one(kind: Kind) -> ! {
    let mut bytes = Vec::new();
    if std::io::stdin().read_to_end(&mut bytes).is_err() {
        std::process::exit(2);
    }
    #[cfg(debug_assertions)]
    misbehave();
    let result = match kind {
        Kind::Pdf => lwa_reader::pdf::pages(&bytes).map(|(p, scanned)| serde_json::json!({ "pages": p, "scanned": scanned }).to_string().into_bytes()),
        Kind::Docx => lwa_reader::docx::text(&bytes).map(|t| serde_json::json!({ "text": t }).to_string().into_bytes()),
        Kind::Zip => lwa_reader::zipread::scorm(&bytes).map(|files| {
            let mut out = Vec::new();
            let _ = lwa_reader::frame::write(&files, &mut out);
            out
        }),
        Kind::Ocr => lwa_reader::ocr::read(&bytes, &mut std::io::stdout()).map(|_| Vec::new()),
    };
    finish(result)
}

fn finish(result: Result<Vec<u8>, lwa_reader::ReadError>) -> ! {
    let mut stdout = std::io::stdout().lock();
    match result {
        Ok(out) => {
            let _ = stdout.write_all(&out).and_then(|_| stdout.flush());
            std::process::exit(0)
        }
        Err(e) => {
            let _ = write!(stdout, "{} {}", e.status(), e.message());
            let _ = stdout.flush();
            std::process::exit(3)
        }
    }
}

/// Test builds only: READER_TEST_MISBEHAVE makes the child hang, crash, blow its memory, or answer half a result.
#[cfg(debug_assertions)]
fn misbehave() {
    match std::env::var("READER_TEST_MISBEHAVE").as_deref() {
        Ok("hang") => std::thread::sleep(std::time::Duration::from_secs(3600)),
        Ok("crash") => std::process::abort(),
        Ok("oom") => {
            let big = vec![1u8; 1 << 30];
            std::hint::black_box(&big);
        }
        Ok("partial") => {
            print!("{{\"pages\":[\"half");
            let _ = std::io::stdout().flush();
            std::process::exit(0);
        }
        _ => {}
    }
}

struct Service {
    queue: Queue,
    /// One scan at a time: it can take an hour, and the other place in `queue` stays free for ordinary files.
    scans: Queue,
    /// Open connections, waiting ones included: past this many, new ones are turned away at once.
    conns: Queue,
}

impl Service {
    /// A read: a place in the line and a turn come first, and only then is the file itself read in, so the files
    /// in memory are at most the ones being read now.
    fn read(&self, stream: &mut TcpStream, kind: Kind, head: Head) {
        let Some(place) = self.queue.admit() else { return http::refuse(stream, 503, BUSY) };
        let Some(_turn) = place.turn() else { return http::refuse(stream, 503, BUSY) };
        let body = match http::read_body(stream, head) {
            Ok(b) => b,
            Err((status, message)) => return http::write_error(stream, status, message),
        };
        if http::gone(stream) {
            return; // the asker left while waiting: don't spend the time
        }
        match child::run(kind, &body, READ_LIMIT) {
            Ok(out) => {
                drop(body);
                let mime = if kind == Kind::Zip { "application/octet-stream" } else { "application/json" };
                http::write_response(stream, 200, mime, &[], &out);
            }
            Err(e) => {
                eprintln!("[reader] a {} was refused ({})", kind.word(), e.status()); // the kind only, never the message
                http::write_error(stream, e.status(), e.message());
            }
        }
    }

    fn scan(&self, stream: &mut TcpStream, head: Head) {
        let Some(_scan) = self.scans.admit() else { return http::refuse(stream, 503, BUSY) };
        let Some(place) = self.queue.admit() else { return http::refuse(stream, 503, BUSY) };
        let Some(_turn) = place.turn() else { return http::refuse(stream, 503, BUSY) };
        let body = match http::read_body(stream, head) {
            Ok(b) => b,
            Err((status, message)) => return http::write_error(stream, status, message),
        };
        let Ok(program) = std::env::current_exe() else { return http::write_error(stream, 503, BUSY) };
        // The answer starts with the first page, so a request that makes no sense can still be refused.
        let mut started = false;
        let done = lwa_reader::ocr::run(&program, &body, |line| {
            let Some(line) = line else { return !http::gone(stream) };
            started = started || http::start_response(stream, "application/x-ndjson");
            started && stream.write_all(line.as_bytes()).and_then(|_| stream.write_all(b"\n")).is_ok()
        });
        match done {
            Ok(true) => {
                let _ = stream.write_all(b"{\"done\":true}\n");
            }
            Ok(false) => {}
            Err(e) if !started => http::write_error(stream, e.status(), e.message()),
            Err(_) => {}
        }
    }

    fn handle(&self, mut stream: TcpStream) {
        let Some(_conn) = self.conns.admit() else { return http::refuse(&mut stream, 503, BUSY) };
        let head = match http::read_head(&mut stream, Duration::from_secs(30)) {
            Ok(h) => h,
            Err((status, message)) => return http::refuse(&mut stream, status, message),
        };
        match (head.method.as_str(), head.path.as_str()) {
            ("GET", "/health") => http::write_response(&mut stream, 200, "application/json", &[], br#"{"ok":true}"#),
            ("POST", "/pdf") => self.read(&mut stream, Kind::Pdf, head),
            ("POST", "/docx") => self.read(&mut stream, Kind::Docx, head),
            ("POST", "/zip") => self.read(&mut stream, Kind::Zip, head),
            ("POST", "/ocr") => self.scan(&mut stream, head),
            _ => http::refuse(&mut stream, 404, "Not found."),
        }
    }
}

/// `reader --smoke`: a small PDF, Word file and SCORM package read through child processes, as the service would.
fn smoke() -> ! {
    let checks: [(Kind, &[u8]); 3] =
        [(Kind::Pdf, include_bytes!("../tests/small.pdf")), (Kind::Docx, include_bytes!("../tests/small.docx")), (Kind::Zip, include_bytes!("../tests/small.zip"))];
    for (kind, bytes) in checks {
        let start = std::time::Instant::now();
        let out = child::run(kind, bytes, READ_LIMIT).unwrap_or_else(|e| {
            eprintln!("[reader] smoke test: the {} was refused: {}", kind.word(), e.message());
            std::process::exit(1);
        });
        let what = match kind {
            Kind::Zip => lwa_reader::frame::read(&out).map(|f| format!("{} files", f.len())).unwrap_or_default(),
            Kind::Pdf => serde_json::from_slice::<serde_json::Value>(&out).map(|v| format!("{} pages", v["pages"].as_array().map_or(0, |p| p.len()))).unwrap_or_default(),
            Kind::Ocr => String::new(), // checked below
            Kind::Docx => serde_json::from_slice::<serde_json::Value>(&out).map(|v| format!("{} characters", v["text"].as_str().map_or(0, str::len))).unwrap_or_default(),
        };
        let ok = matches!((kind, what.as_str()), (Kind::Pdf, "3 pages") | (Kind::Zip, "2 files")) || (kind == Kind::Docx && what != "0 characters" && !what.is_empty());
        if !ok {
            eprintln!("[reader] smoke test: the {} gave {what:?}", kind.word());
            std::process::exit(1);
        }
        println!("{}: {what} in {} ms", kind.word(), start.elapsed().as_millis());
    }
    let start = std::time::Instant::now();
    let mut body = b"{\"pages\":[1],\"lang\":\"eng\"}\n".to_vec();
    body.extend_from_slice(include_bytes!("../tests/small-scan.pdf"));
    let mut text = String::new();
    let program = std::env::current_exe().unwrap_or_default();
    let done = lwa_reader::ocr::run(&program, &body, |l| {
        text.push_str(l.unwrap_or_default());
        true
    });
    if done != Ok(true) || !text.contains("photosynthesis") {
        eprintln!("[reader] smoke test: the scanned page gave {text:?}");
        std::process::exit(1);
    }
    println!("ocr: 1 page in {} ms", start.elapsed().as_millis());
    std::process::exit(0)
}

fn env_or(name: &str, default: usize) -> usize {
    std::env::var(name).ok().and_then(|v| v.trim().parse().ok()).unwrap_or(default)
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() == 3 && args[1] == "--one" {
        match Kind::parse(&args[2]) {
            Some(k) => one(k),
            None => std::process::exit(2),
        }
    }
    if args.len() == 2 && args[1] == "--smoke" {
        smoke();
    }
    let (jobs, waiting, port) = (env_or("READER_JOBS", 2).max(1), env_or("READER_QUEUE", 8), env_or("PORT", 8882));
    // Room for every read and waiter, plus a few health checks and refusals in flight.
    let service = Arc::new(Service { queue: Queue::new(jobs, waiting, WAIT_LIMIT), scans: Queue::new(1, 0, Duration::ZERO), conns: Queue::new(jobs + waiting + 8, 0, Duration::ZERO) });
    let listener = TcpListener::bind(("0.0.0.0", port as u16)).unwrap_or_else(|e| {
        eprintln!("[reader] could not listen on {port}: {e}");
        std::process::exit(1);
    });
    println!("Reader ready on {port} (pdf, docx, zip, ocr; {jobs} at once, {waiting} may wait)");
    let mut failing = false;
    for conn in listener.incoming() {
        match conn {
            Ok(stream) => {
                if std::mem::take(&mut failing) {
                    eprintln!("[reader] taking connections again");
                }
                let service = Arc::clone(&service);
                // A thread that can't be made (the system is out of them) drops that one connection, not the service.
                let _ = std::thread::Builder::new().spawn(move || service.handle(stream));
            }
            Err(e) => {
                // Out of file handles, say: trying again at once would fail again at once, so wait a little.
                if !std::mem::replace(&mut failing, true) {
                    eprintln!("[reader] could not take a connection ({e}); trying again every 0.1 s");
                }
                std::thread::sleep(ACCEPT_PAUSE);
            }
        }
    }
}
