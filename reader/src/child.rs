//! Each read runs in its own short-lived process (this program, `--one <kind>`), limited in time and memory, so a
//! hostile file can only crash or stall that one process: the service and the backend carry on.
use crate::ReadError;
use std::io::{Read, Write};
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Pdf,
    Docx,
    Zip,
    /// Scanned pages (ocr.rs), which answers line by line.
    Ocr,
}

impl Kind {
    pub fn word(self) -> &'static str {
        match self {
            Kind::Pdf => "pdf",
            Kind::Docx => "docx",
            Kind::Zip => "zip",
            Kind::Ocr => "ocr",
        }
    }
    pub fn parse(w: &str) -> Option<Kind> {
        match w {
            "pdf" => Some(Kind::Pdf),
            "docx" => Some(Kind::Docx),
            "zip" => Some(Kind::Zip),
            "ocr" => Some(Kind::Ocr),
            _ => None,
        }
    }
}

pub const TOO_SLOW: ReadError = ReadError::bad("That file took too long to read.");

/// The most address space a child may use.
pub const CHILD_MEMORY: u64 = 640 * 1024 * 1024;
/// Maximum bytes accepted from a child's stdout so a misbehaving child cannot OOM the parent.
const MAX_CHILD_OUT: usize = 70 * 1024 * 1024;

/// A child of `program` for one read. It (and whatever it starts) gets 640 MB of address space, is first in line for
/// the out-of-memory killer, and runs in its own process group, which can be killed outright.
pub fn command(program: &Path, kind: Kind) -> Command {
    let mut cmd = Command::new(program);
    cmd.args(["--one", kind.word()]).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit());
    // SAFETY: only async-signal-safe calls between fork and exec.
    unsafe {
        cmd.pre_exec(|| {
            libc::setsid();
            let lim = libc::rlimit { rlim_cur: CHILD_MEMORY, rlim_max: CHILD_MEMORY };
            libc::setrlimit(libc::RLIMIT_AS, &lim);
            let fd = libc::open(c"/proc/self/oom_score_adj".as_ptr(), libc::O_WRONLY);
            if fd >= 0 {
                libc::write(fd, b"1000".as_ptr().cast(), 4);
                libc::close(fd);
            }
            Ok(())
        });
    }
    cmd
}

/// Reads `bytes` as `kind` in a child of `program`; its validated result (JSON, or a zip frame). The child is killed
/// when `limit` passes. Anything but a clean, valid answer is the kind's "could not be read".
pub fn run_with(program: &Path, kind: Kind, bytes: &[u8], limit: Duration) -> Result<Vec<u8>, ReadError> {
    let mut cmd = command(program, kind);
    let mut child = cmd.spawn().map_err(|e| {
        eprintln!("[reader] could not start a reader process: {}", e.kind());
        failed(kind)
    })?;
    let pid = child.id() as i32;
    let mut stdin = child.stdin.take().expect("piped");
    let stdout = child.stdout.take().expect("piped");
    // Scoped threads: the file is written to the child straight from the caller's buffer, never copied.
    let (status, out) = std::thread::scope(|scope| {
        let writer = scope.spawn(move || {
            let _ = stdin.write_all(bytes); // a child that stops reading just gets a broken pipe here
        });
        let reader = scope.spawn(move || {
            let mut out = Vec::new();
            let _ = stdout.take(MAX_CHILD_OUT as u64 + 1).read_to_end(&mut out);
            out
        });
        let deadline = Instant::now() + limit;
        let status = loop {
            match child.try_wait() {
                Ok(Some(st)) => break Some(st),
                Ok(None) if Instant::now() >= deadline => break None,
                Ok(None) => std::thread::sleep(Duration::from_millis(10)),
                Err(_) => break None,
            }
        };
        if status.is_none() {
            // SAFETY: plain kill(2) of the child's own process group.
            unsafe { libc::kill(-pid, libc::SIGKILL) };
            let _ = child.wait();
        }
        let _ = writer.join();
        (status, reader.join().unwrap_or_default())
    });
    let Some(status) = status else { return Err(TOO_SLOW) };
    if out.len() > MAX_CHILD_OUT {
        return Err(failed(kind));
    }
    match status.code() {
        Some(0) if valid(kind, &out) => Ok(out),
        Some(3) => Err(refusal(&out).unwrap_or_else(|| failed(kind))),
        _ => Err(failed(kind)),
    }
}

/// A clean answer must be whole: JSON of the right shape, or a frame that adds up exactly.
fn valid(kind: Kind, out: &[u8]) -> bool {
    match kind {
        Kind::Zip => crate::frame::read(out).is_ok(),
        Kind::Pdf => serde_json::from_slice::<serde_json::Value>(out).is_ok_and(|v| v["pages"].is_array()),
        Kind::Docx => serde_json::from_slice::<serde_json::Value>(out).is_ok_and(|v| v["text"].is_string()),
        Kind::Ocr => false, // read line by line instead (ocr::run)
    }
}

/// "400 <message>" or "413 <message>" from a child that refused the file.
pub(crate) fn refusal(out: &[u8]) -> Option<ReadError> {
    let s = std::str::from_utf8(out).ok()?;
    let (code, msg) = s.split_once(' ')?;
    let msg = std::borrow::Cow::Owned(msg.to_string());
    match code {
        "400" => Some(ReadError::Bad(msg)),
        "413" => Some(ReadError::TooBig(msg)),
        _ => None,
    }
}

/// The same, with this program as the child.
pub fn run(kind: Kind, bytes: &[u8], limit: Duration) -> Result<Vec<u8>, ReadError> {
    let me = std::env::current_exe().map_err(|_| failed(kind))?;
    run_with(&me, kind, bytes, limit)
}

/// What a child that crashed, ran out of memory or answered nonsense means for the person who sent the file.
pub fn failed(kind: Kind) -> ReadError {
    match kind {
        Kind::Pdf => ReadError::bad("That PDF could not be read. It may be protected or damaged."),
        Kind::Docx => ReadError::bad("That Word file is too large or damaged."),
        Kind::Zip => ReadError::bad("That SCORM package could not be read. It may be too large or damaged."),
        Kind::Ocr => ReadError::bad("Those pages could not be read."),
    }
}
