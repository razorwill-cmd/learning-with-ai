//! A SCORM package's files as one response: a line of JSON `{"files":[{"path":…,"size":N},…]}` then each file's
//! bytes in that order (no base64: a 60 MB package stays 60 MB).
use std::io::Write;

/// Writes the header line and then the bytes.
pub fn write(files: &[(String, Vec<u8>)], out: &mut impl Write) -> std::io::Result<()> {
    let list: Vec<_> = files.iter().map(|(p, d)| serde_json::json!({ "path": p, "size": d.len() })).collect();
    out.write_all(serde_json::json!({ "files": list }).to_string().as_bytes())?;
    out.write_all(b"\n")?;
    for (_, d) in files {
        out.write_all(d)?;
    }
    out.flush()
}

/// The files back; anything cut short, too long or malformed is an error (never a partial package).
pub fn read(bytes: &[u8]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let nl = bytes.iter().position(|&b| b == b'\n').ok_or("no header")?;
    let head: serde_json::Value = serde_json::from_slice(&bytes[..nl]).map_err(|_| "bad header")?;
    let list = head["files"].as_array().ok_or("no file list")?;
    let mut rest = &bytes[nl + 1..];
    let mut files = Vec::with_capacity(list.len());
    for f in list {
        let path = f["path"].as_str().ok_or("no path")?.to_string();
        let size = f["size"].as_u64().ok_or("no size")? as usize;
        if size > rest.len() {
            return Err("cut short".into());
        }
        let (data, more) = rest.split_at(size);
        files.push((path, data.to_vec()));
        rest = more;
    }
    if !rest.is_empty() {
        return Err("trailing bytes".into());
    }
    Ok(files)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_round_trip() {
        let files = vec![("a/index.html".to_string(), b"<html>\n</html>".to_vec()), ("b.bin".to_string(), vec![0, 10, 255]), ("empty".to_string(), vec![])];
        let mut out = Vec::new();
        write(&files, &mut out).unwrap();
        assert!(out.starts_with(br#"{"files":[{"path":"a/index.html","size":14}"#));
        assert_eq!(read(&out).unwrap(), files);
    }

    #[test]
    fn frame_rejects_short_or_long() {
        let mut out = Vec::new();
        write(&[("x".into(), vec![1, 2, 3])], &mut out).unwrap();
        assert!(read(&out[..out.len() - 1]).is_err(), "a cut-off result must not pass");
        let mut extra = out.clone();
        extra.push(0);
        assert!(read(&extra).is_err(), "trailing bytes must not pass");
        assert!(read(b"not json\n").is_err());
        assert!(read(b"").is_err());
    }
}
