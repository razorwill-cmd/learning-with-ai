use lwa_reader::child::Kind;
use std::io::{Read, Write};

/// `reader --one <kind>`: read stdin as that kind, answer on stdout (exit 0), or "<status> <message>" (exit 3).
fn one(kind: Kind) -> ! {
    let mut bytes = Vec::new();
    if std::io::stdin().read_to_end(&mut bytes).is_err() {
        std::process::exit(2);
    }
    #[cfg(debug_assertions)]
    misbehave();
    let result = match kind {
        Kind::Pdf => lwa_reader::pdf::pages(&bytes).map(|p| serde_json::json!({ "pages": p }).to_string().into_bytes()),
        Kind::Docx => lwa_reader::docx::text(&bytes).map(|t| serde_json::json!({ "text": t }).to_string().into_bytes()),
        Kind::Zip => lwa_reader::zipread::scorm(&bytes).map(|files| {
            let mut out = Vec::new();
            let _ = lwa_reader::frame::write(&files, &mut out);
            out
        }),
    };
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

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() == 3 && args[1] == "--one" {
        match Kind::parse(&args[2]) {
            Some(k) => one(k),
            None => std::process::exit(2),
        }
    }
}
