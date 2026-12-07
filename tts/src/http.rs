//! A small HTTP/1.1 server layer on plain sockets (one request per connection), so a queued request can see
//! whether its asker has gone. Only the backend talks to this service, over a private network.

use crate::voices::VOICES;
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::time::{Duration, Instant};

pub const MAX_BODY: usize = 64 * 1024;
const MAX_HEAD: usize = 16 * 1024;
pub const MAX_TEXT: usize = 500;

#[derive(Debug)]
pub struct Request {
    pub method: String,
    pub path: String,
    pub body: Vec<u8>,
}

/// One request, read within 30 seconds (a client that stops sending doesn't hold a thread for ever).
pub fn read_request(stream: &mut TcpStream) -> Result<Request, (u16, &'static str)> {
    read_request_with_timeout(stream, Duration::from_secs(30))
}

pub fn read_request_with_timeout(stream: &mut TcpStream, limit: Duration) -> Result<Request, (u16, &'static str)> {
    let deadline = Instant::now() + limit;
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 4096];
    let mut read_some = |buf: &mut Vec<u8>| -> Result<usize, (u16, &'static str)> {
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
    };
    let head_end = loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        if buf.len() > MAX_HEAD {
            return Err((413, "Too long."));
        }
        read_some(&mut buf)?;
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
    if length > MAX_BODY {
        return Err((413, "Too long."));
    }
    let mut body = buf.split_off(head_end + 4);
    while body.len() < length {
        read_some(&mut body)?;
    }
    body.truncate(length);
    Ok(Request { method, path, body })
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

/// The (trimmed text, voice) of a /speak body, or the 400 to answer with.
pub fn validate(body: &[u8]) -> Result<(String, String), (u16, String)> {
    let bad = |m: &str| Err((400, m.to_string()));
    let body: &[u8] = if body.is_empty() { b"{}" } else { body };
    let Ok(v) = serde_json::from_slice::<serde_json::Value>(body) else { return bad("Send JSON.") };
    let Some(o) = v.as_object() else { return bad("Send a JSON object.") };
    let voice = o.get("voice").and_then(|v| v.as_str()).unwrap_or("");
    if !VOICES.iter().any(|(id, _, _)| *id == voice) {
        return bad("Unknown voice.");
    }
    let text = o.get("text").and_then(|t| t.as_str()).unwrap_or("").trim();
    let n = text.chars().count();
    if n == 0 || n > MAX_TEXT {
        return bad("Send 1 to 500 characters.");
    }
    Ok((text.to_string(), voice.to_string()))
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
        let r = req(b"POST /speak HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\ncontent-length: 2\r\n\r\n{}").unwrap();
        assert_eq!((r.method.as_str(), r.path.as_str(), r.body.as_slice()), ("POST", "/speak", &b"{}"[..]));
        let r = req(b"GET /voices HTTP/1.1\r\nHost: x\r\n\r\n").unwrap();
        assert_eq!((r.method.as_str(), r.path.as_str(), r.body.len()), ("GET", "/voices", 0));
    }

    #[test]
    fn bad_length_400() {
        for len in ["abc", "-5", ""] {
            let raw = format!("POST /speak HTTP/1.1\r\nHost: x\r\nContent-Length: {len}\r\n\r\n{{}}");
            assert_eq!(req(raw.as_bytes()).unwrap_err(), (400, "Send a Content-Length."), "{len:?}");
        }
        assert_eq!(req(b"POST /speak HTTP/1.1\r\nHost: x\r\n\r\n{}").unwrap_err(), (400, "Send a Content-Length."));
    }

    #[test]
    fn too_long_413() {
        assert_eq!(req(b"POST /speak HTTP/1.1\r\nContent-Length: 65537\r\n\r\n").unwrap_err(), (413, "Too long."));
    }

    #[test]
    fn slow_client_times_out() {
        let (mut c, mut s) = pair();
        c.write_all(b"POST /speak HTTP/1.1\r\nContent-Length: 10\r\n\r\n{}").unwrap();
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

    #[test]
    fn validate_bodies() {
        let long = format!(r#"{{"text":"{}","voice":"af_heart"}}"#, "x".repeat(501));
        let cases: [(&[u8], u16, &str); 6] = [
            (br#"{"text":"x","voice":"nope"}"#, 400, "Unknown voice."),
            (br#"[1,2]"#, 400, "Send a JSON object."),
            (b"not json", 400, "Send JSON."),
            (br#"{"text":"   ","voice":"af_heart"}"#, 400, "Send 1 to 500 characters."),
            (br#"{"text":5,"voice":"af_heart"}"#, 400, "Send 1 to 500 characters."),
            (long.as_bytes(), 400, "Send 1 to 500 characters."),
        ];
        for (body, code, msg) in cases {
            assert_eq!(validate(body).unwrap_err(), (code, msg.to_string()), "{}", String::from_utf8_lossy(body));
        }
        assert_eq!(validate(br#"{"text":"  Hi there ","voice":"bm_george"}"#).unwrap(), ("Hi there".to_string(), "bm_george".to_string()));
        let accents = format!(r#"{{"text":"{}","voice":"af_heart"}}"#, "é".repeat(500));
        assert!(validate(accents.as_bytes()).is_ok(), "500 characters, not bytes");
    }
}
