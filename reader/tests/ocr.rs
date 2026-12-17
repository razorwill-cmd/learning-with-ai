//! Scanned pages, through the running service, with a stand-in for Tesseract (a shell script named by
//! READER_TESSERACT) so each way a page can go wrong can be made to happen. The real one is in the smoke check.
//! Needs PDFIUM_DIR, and a debug build for the shorter time limits.
#![cfg(debug_assertions)]
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::unix::fs::PermissionsExt;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

/// A PDF with one page per letter: p a picture, t text, b blank.
fn pdf(pages: &str) -> Vec<u8> {
    let mut objs = vec![
        b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
        format!("<< /Type /Pages /Count {} /Kids [{}] >>", pages.len(), (0..pages.len()).map(|i| format!("{} 0 R", 7 + i)).collect::<Vec<_>>().join(" ")).into_bytes(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_vec(),
        b"<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 4 >>\nstream\n\x10\xf0\xf0\x10\nendstream".to_vec(),
        b"<< /Length 31 >>\nstream\nq 500 0 0 700 50 50 cm /I Do Q  \nendstream".to_vec(),
        b"<< /Length 69 >>\nstream\nBT /F 12 Tf 72 700 Td (A page with plenty of real text on it) Tj ET  \nendstream".to_vec(),
    ];
    for kind in pages.chars() {
        let contents = match kind { 'p' => "/Contents 5 0 R", 't' => "/Contents 6 0 R", _ => "" };
        objs.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] {contents} /Resources << /Font << /F 3 0 R >> /XObject << /I 4 0 R >> >> >>").into_bytes());
    }
    let mut out = b"%PDF-1.4\n".to_vec();
    let mut offsets = vec![];
    for (i, o) in objs.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n", i + 1).as_bytes());
        out.extend_from_slice(o);
        out.extend_from_slice(b"\nendobj\n");
    }
    let xref = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", objs.len() + 1).as_bytes());
    for off in offsets {
        out.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(format!("trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n", objs.len() + 1).as_bytes());
    out
}

struct Reader {
    child: Child,
    port: u16,
    dir: std::path::PathBuf,
}
impl Drop for Reader {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// The service with `script` as its Tesseract; $N counts its runs, from 1. Pages get 1 s, silence 2 s. None without PDFium.
fn start(name: &str, script: &str) -> Option<Reader> {
    if std::env::var_os("PDFIUM_DIR").is_none() {
        eprintln!("skipped: set PDFIUM_DIR");
        return None;
    }
    let dir = std::env::temp_dir().join(format!("reader-ocr-{}-{name}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let fake = dir.join("tesseract");
    let d = dir.display();
    std::fs::write(&fake, format!("#!/bin/sh\necho x >> {d}/runs\nN=$(wc -l < {d}/runs)\nhead -c 3 > {d}/head\ncat > /dev/null\necho \"$@\" > {d}/args\n{script}\n")).unwrap();
    std::fs::set_permissions(&fake, std::fs::Permissions::from_mode(0o755)).unwrap();
    let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let mut child = Command::new(env!("CARGO_BIN_EXE_reader"))
        .env("PORT", port.to_string())
        .env("READER_TESSERACT", &fake)
        .env("READER_TEST_PAGE_MS", "1000")
        .env("READER_TEST_SILENCE_MS", "2000")
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut line = String::new();
    BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
    assert!(line.starts_with("Reader ready"), "{line:?}");
    Some(Reader { child, port, dir })
}

impl Reader {
    fn send(&self, path: &str, body: &[u8]) -> TcpStream {
        let mut s = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
        s.write_all(format!("POST {path} HTTP/1.1\r\nContent-Length: {}\r\n\r\n", body.len()).as_bytes()).unwrap();
        s.write_all(body).unwrap();
        s
    }
    /// The status, and the body's lines.
    fn ask(&self, path: &str, body: &[u8]) -> (u16, Vec<String>) {
        let mut got = String::new();
        self.send(path, body).read_to_string(&mut got).unwrap();
        let (head, rest) = got.split_once("\r\n\r\n").unwrap();
        (head[9..12].parse().unwrap(), rest.lines().map(String::from).collect())
    }
}

fn request(pages: &str, lang: &str, pdf: &[u8]) -> Vec<u8> {
    let mut b = format!("{{\"pages\":[{pages}],\"lang\":\"{lang}\"}}\n").into_bytes();
    b.extend_from_slice(pdf);
    b
}

#[test]
fn pictures_are_told_from_text_and_blank_pages() {
    let Some(r) = start("kinds", "exit 1") else { return };
    let (status, lines) = r.ask("/pdf", &pdf("tpbp"));
    assert_eq!(status, 200);
    let v: serde_json::Value = serde_json::from_str(&lines[0]).unwrap();
    assert_eq!(v["scanned"], serde_json::json!([2, 4]));
    assert_eq!(v["pages"].as_array().unwrap().len(), 4);
}

#[test]
fn each_page_comes_as_a_line_of_its_own() {
    let Some(r) = start("lines", "echo \"run $N says \\\"hi\\\"\"") else { return };
    let (status, lines) = r.ask("/ocr", &request("2,4", "fra", &pdf("tpbp")));
    assert_eq!(status, 200);
    assert_eq!(lines, [r#"{"page":2,"text":"run 1 says \"hi\""}"#, r#"{"page":4,"text":"run 2 says \"hi\""}"#, r#"{"done":true}"#]);
    assert_eq!(std::fs::read_to_string(r.dir.join("head")).unwrap(), "P5\n", "a grey picture");
    assert_eq!(std::fs::read_to_string(r.dir.join("args")).unwrap().trim(), "stdin stdout -l fra");
}

#[test]
fn odd_requests_are_refused_before_anything_runs() {
    let Some(r) = start("odd", "echo hi") else { return };
    let file = pdf("pp");
    for body in [request("1", "xxx", &file), request("1", "../eng", &file), request("3", "eng", &file), request("0", "eng", &file), request("", "eng", &file), file.clone()] {
        assert_eq!(r.ask("/ocr", &body).0, 400);
    }
    assert!(!r.dir.join("runs").exists());
}

#[test]
fn a_page_that_hangs_fails_or_crashes_is_marked_and_the_next_still_comes() {
    for (name, script) in [("hang", "[ $N = 1 ] && exec sleep 60; echo ok"), ("fail", "[ $N = 1 ] && exit 3; echo ok"), ("crash", "[ $N = 1 ] && kill -9 $PPID; echo ok"), ("stuck", "[ $N = 1 ] && kill -STOP $PPID; echo ok")] {
        let Some(r) = start(name, script) else { return };
        let (status, lines) = r.ask("/ocr", &request("1,2", "eng", &pdf("pp")));
        assert_eq!((status, lines), (200, vec![r#"{"page":1,"failed":true}"#.into(), r#"{"page":2,"text":"ok"}"#.into(), r#"{"done":true}"#.into()]), "{name}");
    }
}

#[test]
fn it_gives_up_without_done_when_every_page_crashes_it() {
    let Some(r) = start("giveup", "kill -9 $PPID") else { return };
    let (_, lines) = r.ask("/ocr", &request("1,2,3,4,5", "eng", &pdf("ppppp")));
    assert_eq!(lines.len(), 3, "{lines:?}");
    assert!(!lines.iter().any(|l| l.contains("done")));
}

#[test]
fn during_a_scan_files_are_still_read_but_not_another_scan() {
    let Some(r) = start("beside", "sleep 0.8; echo ok") else { return };
    let file = pdf("ppt");
    let mut scan = r.send("/ocr", &request("1,2", "eng", &file));
    std::thread::sleep(Duration::from_millis(400));
    assert_eq!(r.ask("/pdf", &file).0, 200);
    assert_eq!(r.ask("/ocr", &request("1", "eng", &file)), (503, vec![r#"{"message":"Busy: try again in a moment."}"#.into()]));
    let mut rest = String::new();
    scan.read_to_string(&mut rest).unwrap();
    assert!(rest.ends_with("{\"done\":true}\n"));
    assert_eq!(r.ask("/ocr", &request("1", "eng", &file)).0, 200, "its place is free again");
}

#[test]
fn nothing_is_left_running_when_the_asker_hangs_up() {
    let Some(r) = start("gone", "echo $PPID > \"$(dirname \"$0\")/pid\"; sleep 0.9; echo ok") else { return };
    let scan = r.send("/ocr", &request(&vec!["1"; 60].join(","), "eng", &pdf("p")));
    std::thread::sleep(Duration::from_millis(500));
    let pid = std::fs::read_to_string(r.dir.join("pid")).unwrap();
    let alive = || std::path::Path::new(&format!("/proc/{}", pid.trim())).exists();
    assert!(alive());
    drop(scan);
    let t = Instant::now();
    while alive() && t.elapsed() < Duration::from_secs(5) {
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(!alive());
}
