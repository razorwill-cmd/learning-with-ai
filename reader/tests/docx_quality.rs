//! Word text against mammoth's raw text (today's backend reader), over the corpus's .docx files: the same words in
//! the same order, apart from differences listed in tests/corpus/KNOWN.md.
use lwa_reader::docx;
use std::path::PathBuf;

fn words(t: &str) -> Vec<&str> {
    t.split_whitespace().collect()
}

#[test]
fn docx_text_matches_mammoth() {
    let Some(dir) = std::env::var_os("LWA_READER_CORPUS").map(PathBuf::from).filter(|d| d.join("expected").is_dir()) else {
        return eprintln!("skipped: set LWA_READER_CORPUS");
    };
    let known = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/corpus/KNOWN.md")).unwrap_or_default();
    let mut names: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).filter(|n| n.ends_with(".docx")).collect();
    names.sort();
    assert!(names.len() >= 10, "only {} .docx files", names.len());
    let mut problems = Vec::new();
    for name in names {
        let exp: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join("expected").join(format!("{name}.json"))).unwrap()).unwrap();
        let got = docx::text(&std::fs::read(dir.join(&name)).unwrap()).unwrap_or_else(|e| panic!("{name}: {e:?}"));
        let want = exp["text"].as_str().unwrap();
        let same = words(&got) == words(want);
        println!("{name:<32} {}", if same { "same" } else { "DIFFERENT" });
        if !same && !known.contains(&name) {
            problems.push(format!("{name}:\n  mammoth: {want:?}\n  reader:  {got:?}"));
        }
    }
    assert!(problems.is_empty(), "{}", problems.join("\n"));
}
