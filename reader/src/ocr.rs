//! Scanned pages: which pages of a PDF are pictures of text, and reading those with Tesseract. PDFium draws a page in
//! grey, Tesseract gets it through a pipe (the container's disk is read-only) and its text goes out as one line of
//! JSON. A page that hangs or fails is marked and skipped; one that takes the whole process down costs that page only.
use crate::ReadError;
use crate::child::{Kind, command, failed};
use pdfium_render::prelude::*;
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{RecvTimeoutError, channel};
use std::time::{Duration, Instant};

/// The languages in the image, by Tesseract's names.
pub const LANGUAGES: [&str; 6] = ["eng", "spa", "fra", "deu", "ita", "por"];
/// A page with less text than this (not counting spaces) may be a scan: a page number or a stamp isn't its text.
const FEW: usize = 20;
/// 200 dpi (PDF sizes are in 1/72 inch), and never more than this along the longer side.
const SCALE: f32 = 200.0 / 72.0;
const LONGEST: f32 = 4000.0;
/// This many crashes in a row and the rest is given up.
const CRASHES: usize = 3;

fn millis(name: &str, usual: u64) -> Duration {
    let set = if cfg!(debug_assertions) { std::env::var(name).ok().and_then(|v| v.parse().ok()) } else { None };
    Duration::from_millis(set.unwrap_or(usual))
}

/// A picture on the page, also inside a form (a group many scanners wrap their picture in).
fn has_picture(objects: PdfPageObjectsIterator<'_>, depth: usize) -> bool {
    objects.into_iter().any(|o| {
        o.as_image_object().is_some() || (depth > 0 && o.as_x_object_form_object().is_some_and(|f| has_picture(f.iter(), depth - 1)))
    })
}

pub fn is_scan(page: &PdfPage<'_>, text: &str) -> bool {
    text.chars().filter(|c| !c.is_whitespace()).take(FEW).count() < FEW && has_picture(page.objects().iter(), 3)
}

/// What to read: `{"pages":[2,5],"lang":"eng"}` on a line of its own, then the PDF.
fn parse(body: &[u8]) -> Option<(Vec<u64>, &'static str, &[u8])> {
    let at = body.iter().take(64 * 1024).position(|b| *b == b'\n')?;
    let head: Value = serde_json::from_slice(&body[..at]).ok()?;
    let pages = head["pages"].as_array()?.iter().map(Value::as_u64).collect::<Option<Vec<u64>>>()?;
    let lang = LANGUAGES.into_iter().find(|l| Some(*l) == head["lang"].as_str())?;
    (!pages.is_empty() && !pages.contains(&0)).then_some((pages, lang, &body[at + 1..]))
}

/// In the child: checks the request, says `{"ok":true}`, then writes one line per page.
pub fn read(body: &[u8], out: &mut impl Write) -> Result<(), ReadError> {
    let (pages, lang, file) = parse(body).ok_or(failed(Kind::Ocr))?;
    let doc = crate::pdf::open(file)?;
    let count = doc.pages().len() as u64;
    if pages.iter().any(|p| *p > count) {
        return Err(failed(Kind::Ocr));
    }
    let mut say = |v: Value| writeln!(out, "{v}").and_then(|_| out.flush()).map_err(|_| failed(Kind::Ocr));
    say(json!({ "ok": true }))?;
    for n in pages {
        let text = draw(&doc, n).and_then(|picture| recognise(&picture, lang));
        // Built by hand so "page" always comes first.
        let line = match text {
            Some(t) => format!("{{\"page\":{n},\"text\":{}}}", Value::from(t.trim())),
            None => format!("{{\"page\":{n},\"failed\":true}}"),
        };
        writeln!(out, "{line}").and_then(|_| out.flush()).map_err(|_| failed(Kind::Ocr))?;
    }
    Ok(())
}

/// The page in grey, as a PGM file.
fn draw(doc: &PdfDocument<'_>, n: u64) -> Option<Vec<u8>> {
    let page = doc.pages().get((n - 1).try_into().ok()?).ok()?;
    let (w, h) = (page.width().value, page.height().value);
    let scale = SCALE.min(LONGEST / w.max(h).max(1.0));
    // Drawn in colour and greyed here: pdfium-render leaves pictures out of a bitmap that is itself grey.
    let bitmap = page.render_with_config(&PdfRenderConfig::new().scale_page_by_factor(scale)).ok()?;
    let (w, h, bytes) = (bitmap.width() as usize, bitmap.height() as usize, bitmap.as_raw_bytes());
    if w == 0 || h == 0 || bytes.len() < w * h * 4 {
        return None;
    }
    let mut out = format!("P5\n{w} {h}\n255\n").into_bytes();
    for row in bytes.chunks(bytes.len() / h).take(h) {
        // Blue, green, red, alpha; a row can be padded.
        out.extend(row[..w * 4].as_chunks::<4>().0.iter().map(|[b, g, r, _]| ((u32::from(*r) * 77 + u32::from(*g) * 150 + u32::from(*b) * 29) >> 8) as u8));
    }
    Some(out)
}

/// Tesseract with its own libraries and languages, if they are beside this program; else the machine's own.
fn tesseract() -> Command {
    if let Some(p) = std::env::var_os("READER_TESSERACT") {
        return Command::new(p);
    }
    let dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("tesseract"))).unwrap_or_else(|| PathBuf::from("tesseract"));
    if !dir.join("tesseract").exists() {
        return Command::new("tesseract");
    }
    let mut cmd = Command::new(dir.join("tesseract"));
    cmd.env("LD_LIBRARY_PATH", dir.join("lib")).env("TESSDATA_PREFIX", dir.join("tessdata"));
    cmd
}

/// The text in a picture; nothing if Tesseract fails or takes too long.
fn recognise(picture: &[u8], lang: &str) -> Option<String> {
    let mut child = tesseract()
        .args(["stdin", "stdout", "-l", lang])
        .env("OMP_THREAD_LIMIT", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| eprintln!("[reader] could not start Tesseract: {}", e.kind()))
        .ok()?;
    let (mut stdin, mut stdout) = (child.stdin.take()?, child.stdout.take()?);
    std::thread::scope(|scope| {
        scope.spawn(move || {
            let _ = stdin.write_all(picture);
        });
        let text = scope.spawn(move || {
            let mut out = Vec::new();
            let _ = stdout.read_to_end(&mut out);
            out
        });
        let deadline = Instant::now() + millis("READER_TEST_PAGE_MS", 60_000);
        let ok = loop {
            match child.try_wait() {
                Ok(Some(st)) => break st.success(),
                Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(10)),
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    break false;
                }
            }
        };
        if ok { Some(String::from_utf8_lossy(&text.join().ok()?).into_owned()) } else { None }
    })
}

/// In the service: reads the pages in child processes, handing each line on as it comes. `line` says whether anyone
/// is still listening, and is also asked (with nothing) every half second. `Ok(true)`: every page was dealt with.
pub fn run(program: &Path, body: &[u8], mut line: impl FnMut(Option<&str>) -> bool) -> Result<bool, ReadError> {
    let (mut pages, lang, file) = parse(body).ok_or(failed(Kind::Ocr))?;
    let silence = millis("READER_TEST_SILENCE_MS", 75_000);
    let (mut crashes, mut started) = (0, false);
    while !pages.is_empty() {
        let head = format!("{}\n", json!({ "pages": pages, "lang": lang }));
        let mut child = command(program, Kind::Ocr).spawn().map_err(|e| {
            eprintln!("[reader] could not start a reader process: {}", e.kind());
            failed(Kind::Ocr)
        })?;
        let (mut stdin, stdout) = (child.stdin.take().expect("piped"), child.stdout.take().expect("piped"));
        let pid = child.id() as i32;
        let (send, lines) = channel::<String>();
        let end = std::thread::scope(|scope| {
            scope.spawn(move || {
                let _ = stdin.write_all(head.as_bytes()).and_then(|_| stdin.write_all(file));
            });
            scope.spawn(move || {
                for l in BufReader::new(stdout).lines().map_while(Result::ok) {
                    if send.send(l).is_err() {
                        break;
                    }
                }
            });
            let mut heard = Instant::now();
            let end = loop {
                match lines.recv_timeout(Duration::from_millis(500)) {
                    Ok(l) => {
                        heard = Instant::now();
                        if l == r#"{"ok":true}"# {
                            continue;
                        }
                        // Anything but the page it should be on is a refusal ("400 message") or nonsense.
                        if !pages.first().is_some_and(|p| l.starts_with(&format!("{{\"page\":{p},"))) || !l.ends_with('}') {
                            break if started { End::Crashed } else { End::Refused(l) };
                        }
                        if !line(Some(&l)) {
                            break End::NobodyThere;
                        }
                        pages.remove(0);
                        (started, crashes) = (true, 0);
                    }
                    Err(RecvTimeoutError::Timeout) if !line(None) => break End::NobodyThere,
                    Err(RecvTimeoutError::Timeout) if heard.elapsed() < silence => {}
                    Err(_) => break End::Crashed, // silent too long, or gone
                }
                if pages.is_empty() {
                    break End::Done;
                }
            };
            // SAFETY: plain kill(2) of the child's own process group, Tesseract included.
            unsafe { libc::kill(-pid, libc::SIGKILL) };
            let _ = child.wait();
            end
        });
        match end {
            End::Done => {}
            End::NobodyThere => return Ok(false),
            End::Refused(l) => return Err(crate::child::refusal(l.as_bytes()).unwrap_or(failed(Kind::Ocr))),
            End::Crashed => {
                eprintln!("[reader] a scanned page stopped its process");
                crashes += 1;
                let failed = format!("{{\"page\":{},\"failed\":true}}", pages.remove(0));
                started = true;
                if !line(Some(&failed)) || crashes == CRASHES {
                    return Ok(false);
                }
            }
        }
    }
    Ok(true)
}

enum End {
    Done,
    NobodyThere,
    Refused(String),
    Crashed,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_drawn_page_has_its_ink() {
        if std::env::var_os("PDFIUM_DIR").is_none() {
            return eprintln!("skipped: set PDFIUM_DIR");
        }
        let doc = crate::pdf::open(include_bytes!("../tests/small-scan.pdf")).unwrap();
        let picture = draw(&doc, 1).unwrap();
        let head = b"P5\n1700 933\n255\n";
        assert!(picture.starts_with(head), "200 dpi");
        let pixels = &picture[head.len()..];
        assert_eq!(pixels.len(), 1700 * 933);
        let ink = pixels.iter().filter(|p| **p < 100).count();
        assert!((5_000..200_000).contains(&ink), "{ink} dark pixels");
    }
}
