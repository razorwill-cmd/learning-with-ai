//! A SCORM package's file paths, made safe: the same results as the backend's TypeScript `normalizeZipPath`,
//! which still looks files up by them (both are tested against tests/zip-paths.json).
pub fn normalize(raw: &str) -> Option<String> {
    // As the TypeScript: backslashes become slashes, leading slashes go, then outer whitespace (JS trim).
    let slashed = raw.replace('\\', "/");
    let clean = slashed.trim_start_matches('/').trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
    if clean.is_empty() || clean.ends_with('/') {
        return None;
    }
    let parts: Vec<&str> = clean.split('/').filter(|p| !p.is_empty()).collect();
    if parts.iter().any(|p| *p == ".." || *p == "." || p.contains('\0')) {
        return None;
    }
    let joined = parts.join("/");
    if joined.starts_with("__MACOSX/") || joined.ends_with(".DS_Store") {
        return None;
    }
    // JS slice(0, 500) counts UTF-16 units.
    let mut units = 0;
    Some(joined.chars().take_while(|c| { units += c.len_utf16(); units <= 500 }).collect())
}

#[cfg(test)]
mod tests {
    #[test]
    fn paths_match_table() {
        let table: Vec<serde_json::Value> = serde_json::from_str(include_str!("../tests/zip-paths.json")).unwrap();
        for case in table {
            let raw = case["raw"].as_str().unwrap();
            assert_eq!(super::normalize(raw).as_deref(), case["out"].as_str(), "{raw:?}");
        }
    }
}
