//! A small HTTP/1.1 server layer on plain sockets (one request per connection), so a queued request can see
//! whether its asker has gone. Only the backend talks to this service, over a private network. (From the voices
//! service, with the body limit set per path.)

use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::time::{Duration, Instant};

const MAX_HEAD: usize = 16 * 1024;

/// The largest body each path takes: the backend's own limits (materials 100,000,000 bytes, and for scans the line
/// that says which pages; SCORM 25 MB).
pub fn max_body(path: &str) -> usize {
    match path {
        "/pdf" | "/docx" => 100_000_000,
        "/ocr" => 100_000_000 + 64 * 1024,
        "/zip" => 25 * 1024 * 1024,
        _ => 64 * 1024,
    }
}

#[derive(Debug)]
pub struct Request {
    pub method: String,
    pub path: String,
    pub body: Vec<u8>,
}

/// A request's first part: its method, path and declared length, plus whatever of the body came with it. The body
/// itself is read later (read_body), once there is room for it.
#[derive(Debug)]
pub struct Head {
    pub method: String,
    pub path: String,
    pub length: usize,
    rest: Vec<u8>,
    deadline: Instant,
}

/// One request, read within 30 seconds (a client that stops sending doesn't hold a thread for ever).
pub fn read_request(stream: &mut TcpStream) -> Result<Request, (u16, &'static str)> {
    read_request_with_timeout(stream, Duration::from_secs(30))
}

pub fn read_request_with_timeout(stream: &mut TcpStream, limit: Duration) -> Result<Request, (u16, &'static str)> {
    let head = read_head(stream, limit)?;
    let (method, path) = (head.method.clone(), head.path.clone());
    let body = read_body(stream, head)?;
    Ok(Request { method, path, body })
}

/// Reads more into `buf` before `deadline`.
fn read_some(stream: &mut TcpStream, buf: &mut Vec<u8>, deadline: Instant) -> Result<usize, (u16, &'static str)> {
    let mut chunk = [0u8; 16 * 1024];
    let left = deadline.saturating_duration_since(Instant::now());
    if left.is_zero() {
        return Err((408, "Too slow."));
    }
    stream.set_read_timeout(Some(left)).map_err(|_| (400, "Bad request."))?;
    match stream.read(&mut chunk) {
        Ok(0) => Err((400, "Bad request.")),
        Ok(n) => {
            buf.extend_from_slice(&chunk[..n]);
            Ok(n)
        }
        Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => Err((408, "Too slow.")),
        Err(_) => Err((400, "Bad request.")),
    }
}

/// The head, read within `limit`; the body must then be read by the same deadline.
pub fn read_head(stream: &mut TcpStream, limit: Duration) -> Result<Head, (u16, &'static str)> {
    let deadline = Instant::now() + limit;
    let mut buf = Vec::with_capacity(1024);
    let head_end = loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        if buf.len() > MAX_HEAD {
            return Err((413, "Too long."));
        }
        read_some(stream, &mut buf, deadline)?;
    };
    let head = std::str::from_utf8(&buf[..head_end]).map_err(|_| (400, "Bad request."))?;
    let mut lines = head.split("\r\n");
    let mut first = lines.next().unwrap_or("").split(' ');
    let (method, path) = (first.next().unwrap_or("").to_string(), first.next().unwrap_or("").to_string());
    if method.is_empty() || path.is_empty() {
        return Err((400, "Bad request."));
    }
    let length = lines
        .filter_map(|l| l.split_once(':'))
        .find(|(k, _)| k.trim().eq_ignore_ascii_case("content-length"))
        .map(|(_, v)| v.trim().parse::<usize>());
    let length = match (method.as_str(), length) {
        (_, Some(Ok(n))) => n,
        ("GET" | "HEAD", None) => 0,
        _ => return Err((400, "Send a Content-Length.")),
    };
    if length > max_body(&path) {
        return Err((413, "Too long."));
    }
    let rest = buf.split_off(head_end + 4);
    Ok(Head { method, path, length, rest, deadline })
}

/// The rest of the body, by the head's deadline.
pub fn read_body(stream: &mut TcpStream, head: Head) -> Result<Vec<u8>, (u16, &'static str)> {
    let Head { length, mut rest, deadline, .. } = head;
    rest.reserve(length.saturating_sub(rest.len()));
    while rest.len() < length {
        read_some(stream, &mut rest, deadline)?;
    }
    rest.truncate(length);
    Ok(rest)
}

/// Answers with an error without keeping the body: whatever is still being sent is read and thrown away for up
/// to two seconds, so the asker sees the answer instead of a reset connection.
pub fn refuse(stream: &mut TcpStream, status: u16, message: &str) {
    write_error(stream, status, message);
    let _ = stream.shutdown(std::net::Shutdown::Write);
    let deadline = Instant::now() + Duration::from_secs(2);
    let mut chunk = [0u8; 16 * 1024];
    loop {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() || stream.set_read_timeout(Some(left)).is_err() {
            break;
        }
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
    }
}

fn reason(status: u16) -> &'static str {
    match status {
        200 => "OK",
        400 => "Bad Request",
        404 => "Not Found",
        408 => "Request Timeout",
        413 => "Payload Too Large",
        503 => "Service Unavailable",
        _ => "Internal Server Error",
    }
}

/// The start of an answer whose length isn't known yet: it ends when the connection closes.
pub fn start_response(stream: &mut TcpStream, mime: &str) -> bool {
    stream.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nConnection: close\r\n\r\n").as_bytes()).is_ok()
}

/// Writes a whole response; the connection then closes (one request per connection).
pub fn write_response(stream: &mut TcpStream, status: u16, mime: &str, headers: &[(&str, &str)], body: &[u8]) {
    let mut head = format!(
        "HTTP/1.1 {status} {}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nConnection: close\r\n",
        reason(status),
        body.len()
    );
    for (k, v) in headers {
        head.push_str(&format!("{k}: {v}\r\n"));
    }
    head.push_str("\r\n");
    let _ = stream.write_all(head.as_bytes()).and_then(|_| stream.write_all(body)).and_then(|_| stream.flush());
}

pub fn write_error(stream: &mut TcpStream, status: u16, message: &str) {
    let body = serde_json::json!({ "message": message }).to_string();
    write_response(stream, status, "application/json", &[], body.as_bytes());
}

/// Whether the asker has closed the connection: a peek that doesn't wait.
pub fn gone(stream: &TcpStream) -> bool {
    if stream.set_nonblocking(true).is_err() {
        return true;
    }
    let mut b = [0u8; 1];
    let left = match stream.peek(&mut b) {
        Ok(0) => true,
        Ok(_) => false,
        Err(e) => !matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::Interrupted),
    };
    let _ = stream.set_nonblocking(false);
    left
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::time::{Duration, Instant};

    /// A connected pair: (the client's end, the server's end).
    fn pair() -> (TcpStream, TcpStream) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let c = TcpStream::connect(l.local_addr().unwrap()).unwrap();
        let (s, _) = l.accept().unwrap();
        (c, s)
    }

    fn req(raw: &[u8]) -> Result<Request, (u16, &'static str)> {
        let (mut c, mut s) = pair();
        c.write_all(raw).unwrap();
        read_request_with_timeout(&mut s, Duration::from_secs(2))
    }

    #[test]
    fn reads_a_post() {
        let r = req(b"POST /pdf HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\ncontent-length: 2\r\n\r\n{}").unwrap();
        assert_eq!((r.method.as_str(), r.path.as_str(), r.body.as_slice()), ("POST", "/pdf", &b"{}"[..]));
        let r = req(b"GET /health HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        assert_eq!((r.method.as_str(), r.path.as_str(), r.body.len()), ("GET", "/health", 0));
    }

    #[test]
    fn bad_length_400() {
        for len in ["abc", "-5", ""] {
            let raw = format!("POST /pdf HTTP/1.1\r\nHost: x\r\nContent-Length: {len}\r\n\r\n{{}}");
            assert_eq!(req(raw.as_bytes()).unwrap_err(), (400, "Send a Content-Length."), "{len:?}");
        }
        assert_eq!(req(b"POST /pdf HTTP/1.1\r\nHost: x\r\n\r\n{}").unwrap_err(), (400, "Send a Content-Length."));
    }

    #[test]
    fn too_long_413() {
        for (path, limit) in [("/pdf", 100_000_000), ("/docx", 100_000_000), ("/ocr", 100_065_536), ("/zip", 25 * 1024 * 1024), ("/nope", 64 * 1024)] {
            let raw = format!("POST {path} HTTP/1.1\r\nContent-Length: {}\r\n\r\n", limit + 1);
            assert_eq!(req(raw.as_bytes()).unwrap_err(), (413, "Too long."), "{path}");
        }
    }

    #[test]
    fn limits_per_path() {
        assert_eq!(max_body("/pdf"), 100_000_000);
        assert_eq!(max_body("/docx"), 100_000_000);
        assert_eq!(max_body("/ocr"), 100_065_536);
        assert_eq!(max_body("/zip"), 25 * 1024 * 1024);
        assert_eq!(max_body("/health"), 64 * 1024);
        assert_eq!(max_body("/zip?x=1"), 64 * 1024, "only the exact path");
    }

    #[test]
    fn reads_a_large_body() {
        let (mut c, mut s) = pair();
        let body = vec![7u8; 3_000_000];
        let w = std::thread::spawn(move || {
            c.write_all(format!("POST /zip HTTP/1.1\r\nContent-Length: {}\r\n\r\n", body.len()).as_bytes()).unwrap();
            c.write_all(&body).unwrap();
            c
        });
        let r = read_request_with_timeout(&mut s, Duration::from_secs(10)).unwrap();
        assert_eq!((r.path.as_str(), r.body.len()), ("/zip", 3_000_000));
        assert!(r.body.iter().all(|&b| b == 7));
        drop(w.join());
    }

    #[test]
    fn head_first_body_later() {
        let (mut c, mut s) = pair();
        c.write_all(b"POST /zip HTTP/1.1\r\nContent-Length: 20000000\r\n\r\nPK").unwrap();
        let t = Instant::now();
        let head = read_head(&mut s, Duration::from_secs(5)).unwrap();
        assert!(t.elapsed() < Duration::from_secs(1), "the head doesn't wait for the body");
        assert_eq!((head.method.as_str(), head.path.as_str(), head.length), ("POST", "/zip", 20_000_000));
        refuse(&mut s, 503, "Busy: try again in a moment.");
        drop(s);
        let mut got = String::new();
        c.read_to_string(&mut got).unwrap();
        assert!(got.starts_with("HTTP/1.1 503 ") && got.ends_with(r#"{"message":"Busy: try again in a moment."}"#), "{got}");
    }

    #[test]
    fn truncated_body_400() {
        let (mut c, mut s) = pair();
        c.write_all(b"POST /pdf HTTP/1.1\r\nContent-Length: 100\r\n\r\nshort").unwrap();
        c.shutdown(std::net::Shutdown::Write).unwrap();
        assert_eq!(read_request_with_timeout(&mut s, Duration::from_secs(2)).unwrap_err(), (400, "Bad request."));
    }

    #[test]
    fn slow_client_times_out() {
        let (mut c, mut s) = pair();
        c.write_all(b"POST /pdf HTTP/1.1\r\nContent-Length: 10\r\n\r\n{}").unwrap();
        let t = Instant::now();
        assert!(read_request_with_timeout(&mut s, Duration::from_secs(1)).is_err());
        assert!(t.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn response_is_closed_json() {
        let (mut c, mut s) = pair();
        write_response(&mut s, 503, "application/json", &[("X-Cache", "miss")], br#"{"message":"Busy"}"#);
        drop(s);
        let mut got = String::new();
        c.read_to_string(&mut got).unwrap();
        assert!(got.starts_with("HTTP/1.1 503 "), "{got}");
        assert!(got.contains("Content-Length: 18\r\n") && got.contains("Connection: close\r\n") && got.contains("X-Cache: miss\r\n"));
        assert!(got.ends_with("\r\n\r\n{\"message\":\"Busy\"}"));
    }

    #[test]
    fn gone_detects_close() {
        let (c, s) = pair();
        assert!(!gone(&s), "still there");
        drop(c);
        std::thread::sleep(Duration::from_millis(50));
        assert!(gone(&s), "the asker left");
    }

}
