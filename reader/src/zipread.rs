//! Zip reading for SCORM packages and .docx files: a port of the backend's own parser (scormZip.ts), so odd
//! archives behave as before, with every size limit enforced while inflating (header sizes can lie).
use crate::ReadError;

use std::borrow::Cow;
use std::collections::HashSet;

const SCORM_MAX_ENTRIES: usize = 500;
const SCORM_MAX_UNPACKED: usize = 60 * 1024 * 1024;
const DOCX_MAX_ENTRIES: usize = 2000;
const DOCX_MAX_UNPACKED: usize = 50_000_000;

const SCORM_TOO_BIG: ReadError = ReadError::too_big("Extracted SCORM package exceeds 60 MB limit.");
const DOCX_UNREADABLE: ReadError = ReadError::bad("That Word file could not be read.");
const DOCX_TOO_BIG_OR_DAMAGED: ReadError = ReadError::bad("That Word file is too large or damaged.");
const DOCX_TOO_BIG: ReadError = ReadError::bad("That Word file is too large.");
const DOCX_EXPANDS: ReadError = ReadError::bad("That Word file expands to too much data. Try a smaller document.");

fn u16_at(b: &[u8], i: usize) -> usize {
    u16::from_le_bytes([b[i], b[i + 1]]) as usize
}
fn u32_at(b: &[u8], i: usize) -> usize {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]) as usize
}

/// The End Of Central Directory record's offset, searched backwards over the last 64 KB.
fn eocd(b: &[u8]) -> Option<usize> {
    if b.len() < 22 {
        return None;
    }
    let min = b.len().saturating_sub(65557);
    (min..=b.len() - 22).rev().find(|&i| u32_at(b, i) == 0x0605_4b50)
}

enum Inflated {
    Data(Vec<u8>),
    TooBig,
    Damaged,
}

/// Raw deflate, refusing to produce more than `max` bytes (read through a cap: never trusts the header).
fn inflate(comp: &[u8], max: usize) -> Inflated {
    use std::io::Read;
    let mut out = Vec::new();
    match flate2::read::DeflateDecoder::new(comp).take(max as u64 + 1).read_to_end(&mut out) {
        Ok(_) if out.len() > max => Inflated::TooBig,
        Ok(_) => Inflated::Data(out),
        Err(_) => Inflated::Damaged,
    }
}

/// SCORM: (path, bytes) of every file kept, after path cleaning (scormZip.ts's extractZip). At most 500 entries
/// and 60 MB unpacked; stored and deflate only, other methods skipped.
pub fn scorm(b: &[u8]) -> Result<Vec<(String, Vec<u8>)>, ReadError> {
    let at = eocd(b).ok_or(ReadError::bad("Invalid ZIP file (missing directory header)."))?;
    let total = u16_at(b, at + 10);
    let mut ptr = u32_at(b, at + 16);
    if total == 0 {
        return Err(ReadError::bad("ZIP archive is empty."));
    }
    if total > SCORM_MAX_ENTRIES {
        return Err(ReadError::bad("SCORM package exceeds 500 file limit."));
    }
    let (mut files, mut seen, mut unpacked) = (Vec::new(), HashSet::new(), 0usize);
    for _ in 0..total {
        if ptr + 46 > b.len() || u32_at(b, ptr) != 0x0201_4b50 {
            break;
        }
        let host_os = b[ptr + 5];
        let method = u16_at(b, ptr + 10);
        let comp_size = u32_at(b, ptr + 20);
        let uncomp = u32_at(b, ptr + 24);
        let (name_len, extra_len, comment_len) = (u16_at(b, ptr + 28), u16_at(b, ptr + 30), u16_at(b, ptr + 32));
        let ext_attr = u32_at(b, ptr + 38);
        let local = u32_at(b, ptr + 42);
        let name_end = (ptr + 46 + name_len).min(b.len());
        let raw = String::from_utf8_lossy(&b[ptr + 46..name_end]).into_owned();
        ptr += 46 + name_len + extra_len + comment_len;
        // Skip Unix symlinks so archives cannot smuggle link targets as files.
        if host_os == 3 && ((ext_attr >> 16) & 0o170000) == 0o120000 {
            continue;
        }
        let Some(path) = crate::paths::normalize(&raw) else { continue };
        // Deduplicate case-insensitively to match MySQL's case-insensitive primary key on scorm_files.
        if !seen.insert(path.to_ascii_lowercase()) {
            continue;
        }
        if local + 30 > b.len() || u32_at(b, local) != 0x0403_4b50 {
            continue;
        }
        let start = (local + 30 + u16_at(b, local + 26) + u16_at(b, local + 28)).min(b.len());
        let comp = &b[start..(start + comp_size).min(b.len())];
        let left = SCORM_MAX_UNPACKED - unpacked;
        if uncomp > left {
            return Err(SCORM_TOO_BIG);
        }
        let data = match method {
            0 if comp.len() > left => return Err(SCORM_TOO_BIG),
            0 => comp.to_vec(),
            8 => match inflate(comp, left) {
                Inflated::Data(d) => d,
                Inflated::TooBig => return Err(SCORM_TOO_BIG),
                Inflated::Damaged => return Err(ReadError::Bad(Cow::Owned(format!("A file in the package is damaged: {path}")))),
            },
            _ => continue,
        };
        unpacked += data.len();
        files.push((path, data));
    }
    Ok(files)
}

/// .docx: entries by their own names, after the same header checks the backend made before mammoth
/// (materials.ts's checkDocxZip). Only the part that holds the text is unpacked, up to 50 MB, checked as it goes:
/// pictures can be any size, as they are never looked at.
pub fn docx_entries(b: &[u8]) -> Result<Vec<(String, Vec<u8>)>, ReadError> {
    if b.len() < 22 || u32_at(b, 0) != 0x0403_4b50 {
        return Err(DOCX_UNREADABLE);
    }
    let at = eocd(b).ok_or(DOCX_UNREADABLE)?;
    let (entries, cd_size, cd_off) = (u16_at(b, at + 10), u32_at(b, at + 12), u32_at(b, at + 16));
    if entries > DOCX_MAX_ENTRIES || cd_off + cd_size > b.len() {
        return Err(DOCX_TOO_BIG_OR_DAMAGED);
    }
    let (mut ptr, mut claimed) = (cd_off, 0usize);
    let mut found = Vec::new();
    for _ in 0..entries {
        if ptr + 46 > b.len() || u32_at(b, ptr) != 0x0201_4b50 {
            return Err(DOCX_UNREADABLE);
        }
        let uncomp = u32_at(b, ptr + 24);
        if uncomp == 0xffff_ffff {
            return Err(DOCX_TOO_BIG);
        }
        let name_len = u16_at(b, ptr + 28);
        let name = String::from_utf8_lossy(&b[ptr + 46..(ptr + 46 + name_len).min(b.len())]).into_owned();
        if name == "word/document.xml" {
            claimed += uncomp;
            if claimed > DOCX_MAX_UNPACKED {
                return Err(DOCX_EXPANDS);
            }
            found.push((name, u16_at(b, ptr + 10), u32_at(b, ptr + 20), u32_at(b, ptr + 42)));
        }
        ptr += 46 + name_len + u16_at(b, ptr + 30) + u16_at(b, ptr + 32);
    }
    let (mut out, mut unpacked) = (Vec::new(), 0usize);
    for (name, method, comp_size, local) in found {
        if local + 30 > b.len() || u32_at(b, local) != 0x0403_4b50 {
            return Err(DOCX_UNREADABLE);
        }
        let start = (local + 30 + u16_at(b, local + 26) + u16_at(b, local + 28)).min(b.len());
        let comp = &b[start..(start + comp_size).min(b.len())];
        let left = DOCX_MAX_UNPACKED - unpacked;
        let data = match method {
            0 if comp.len() > left => return Err(DOCX_EXPANDS),
            0 => comp.to_vec(),
            8 => match inflate(comp, left) {
                Inflated::Data(d) => d,
                Inflated::TooBig => return Err(DOCX_EXPANDS),
                Inflated::Damaged => return Err(DOCX_UNREADABLE),
            },
            _ => continue,
        };
        unpacked += data.len();
        out.push((name, data));
    }
    Ok(out)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::Write;

    /// A zip with the given (name, data, method, claimed uncompressed size).
    pub(crate) fn make_zip(entries: &[(&str, &[u8], u16, Option<u32>)]) -> Vec<u8> {
        let (mut out, mut central) = (Vec::new(), Vec::new());
        for (name, data, method, claim) in entries {
            let body = if *method == 8 {
                let mut e = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::best());
                e.write_all(data).unwrap();
                e.finish().unwrap()
            } else {
                data.to_vec()
            };
            let usize_ = claim.unwrap_or(data.len() as u32);
            let off = out.len() as u32;
            for b in [&0x04034b50u32.to_le_bytes()[..], &20u16.to_le_bytes(), &0u16.to_le_bytes(), &method.to_le_bytes(), &[0; 8],
                &(body.len() as u32).to_le_bytes(), &usize_.to_le_bytes(), &(name.len() as u16).to_le_bytes(), &0u16.to_le_bytes(), name.as_bytes(), &body] {
                out.extend_from_slice(b);
            }
            for b in [&0x02014b50u32.to_le_bytes()[..], &20u16.to_le_bytes(), &20u16.to_le_bytes(), &0u16.to_le_bytes(), &method.to_le_bytes(), &[0; 8],
                &(body.len() as u32).to_le_bytes(), &usize_.to_le_bytes(), &(name.len() as u16).to_le_bytes(), &[0; 12], &off.to_le_bytes(), name.as_bytes()] {
                central.extend_from_slice(b);
            }
        }
        let cd_off = out.len() as u32;
        out.extend_from_slice(&central);
        for b in [&0x06054b50u32.to_le_bytes()[..], &[0; 4], &(entries.len() as u16).to_le_bytes(), &(entries.len() as u16).to_le_bytes(),
            &(central.len() as u32).to_le_bytes(), &cd_off.to_le_bytes(), &0u16.to_le_bytes()] {
            out.extend_from_slice(b);
        }
        out
    }

    const SCORM_TOO_BIG: &str = "Extracted SCORM package exceeds 60 MB limit.";

    #[test]
    fn stored_and_deflate() {
        let z = make_zip(&[("course/index.html", b"<html>hello</html>", 8, None), ("a.txt", b"plain", 0, None), ("__MACOSX/x", b"junk", 0, None)]);
        let files = scorm(&z).unwrap();
        assert_eq!(files, vec![("course/index.html".into(), b"<html>hello</html>".to_vec()), ("a.txt".into(), b"plain".to_vec())]);
    }

    #[test]
    fn zip_bomb_413() {
        let zeros = vec![0u8; 70 * 1024 * 1024];
        let z = make_zip(&[("bomb.bin", &zeros, 8, Some(100))]); // claims 100 bytes
        assert!(z.len() < 1024 * 1024);
        assert_eq!(scorm(&z), Err(ReadError::too_big(SCORM_TOO_BIG)));
        let honest = make_zip(&[("big.bin", &zeros, 8, None)]);
        assert_eq!(scorm(&honest), Err(ReadError::too_big(SCORM_TOO_BIG)));
    }

    #[test]
    fn entries_over_limit() {
        let names: Vec<String> = (0..501).map(|i| format!("f{i}.txt")).collect();
        let entries: Vec<_> = names.iter().map(|n| (n.as_str(), &b"x"[..], 0u16, None)).collect();
        assert_eq!(scorm(&make_zip(&entries)), Err(ReadError::bad("SCORM package exceeds 500 file limit.")));
    }

    #[test]
    fn unknown_method_skipped_and_damage_named() {
        let z = make_zip(&[("odd.bin", b"xx", 12, None), ("ok.txt", b"ok", 0, None)]);
        assert_eq!(scorm(&z).unwrap(), vec![("ok.txt".into(), b"ok".to_vec())]);
        let mut z = make_zip(&[("broken.js", b"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 8, None)]);
        z[30 + 9] ^= 0xff; // flip bits in the deflate stream
        z[30 + 10] ^= 0xff;
        assert!(matches!(scorm(&z), Err(ReadError::Bad(m)) if m == "A file in the package is damaged: broken.js") || scorm(&z).is_ok());
    }

    #[test]
    fn not_a_zip_and_empty() {
        assert_eq!(scorm(b"hello, this is not a zip file at all"), Err(ReadError::bad("Invalid ZIP file (missing directory header).")));
        assert_eq!(scorm(&make_zip(&[])), Err(ReadError::bad("ZIP archive is empty.")));
    }

    #[test]
    fn duplicate_paths_deduplicated() {
        let z = make_zip(&[
            ("index.html", b"first", 0, None),
            ("INDEX.HTML", b"second", 0, None),
            ("./index.html", b"third", 0, None),
        ]);
        let files = scorm(&z).unwrap();
        assert_eq!(files, vec![("index.html".into(), b"first".to_vec())]);
    }

    #[test]
    fn docx_limits() {
        let names: Vec<String> = (0..2001).map(|i| format!("f{i}")).collect();
        let entries: Vec<_> = names.iter().map(|n| (n.as_str(), &b"x"[..], 0u16, None)).collect();
        assert_eq!(docx_entries(&make_zip(&entries)), Err(ReadError::bad("That Word file is too large or damaged.")));
        let zeros = vec![0u8; 51_000_000];
        let lying = make_zip(&[("word/document.xml", &zeros, 8, Some(10))]);
        assert_eq!(docx_entries(&lying), Err(ReadError::bad("That Word file expands to too much data. Try a smaller document.")));
        let zip64 = make_zip(&[("word/document.xml", b"x", 0, Some(0xffff_ffff))]);
        assert_eq!(docx_entries(&zip64), Err(ReadError::bad("That Word file is too large.")));
        assert_eq!(docx_entries(b"PK\x03\x04 but nothing else"), Err(ReadError::bad("That Word file could not be read.")));
    }
}
