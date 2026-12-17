//! PDF text against what today's backend reader (unpdf 2.1.0 = pdf.js) extracts, over the corpus from
//! tests/corpus/fetch.sh, make-synthetic.sh and make-expected.sh in $LWA_READER_CORPUS (skipped without it).
use lwa_reader::{ReadError, pdf};
use std::collections::HashMap;
use unicode_normalization::UnicodeNormalization;
use std::path::PathBuf;

/// The lowest share of pdf.js's adjacent word pairs a page may lose before it counts as read out of order.
const PAIR_FLOOR: f64 = 0.9;
const PROTECTED: &str = "That PDF could not be read. It may be protected or damaged.";

fn corpus() -> Option<PathBuf> {
    let d = PathBuf::from(std::env::var_os("LWA_READER_CORPUS")?);
    d.join("expected").is_dir().then_some(d)
}

/// Words, lower-cased and NFKC-normalised (pdf.js gives Arabic as presentation forms); Han, kana and Hangul count
/// one character at a time (no spaces between their words). A right-to-left word is spelt in a fixed letter order
/// (the smaller of it and its reverse): both readers reverse some Arabic words, differently.
fn words(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut cur = String::new();
    for c in text.nfkc() {
        let cjk = matches!(c as u32, 0x3040..=0x30FF | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xAC00..=0xD7AF | 0xF900..=0xFAFF);
        if cjk || !c.is_alphanumeric() {
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
            if cjk {
                out.push(c.to_string());
            }
        } else {
            cur.extend(c.to_lowercase());
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out.into_iter()
        .map(|w| {
            if w.chars().any(|c| matches!(c as u32, 0x0590..=0x08FF)) {
                let r: String = w.chars().rev().collect();
                if r < w { r } else { w }
            } else {
                w
            }
        })
        .collect()
}

/// (expected words found, expected words): how much of pdf.js's text PDFium also gives, as a multiset.
fn recall(expected: &str, got: &str) -> (usize, usize) {
    let mut have: HashMap<String, usize> = HashMap::new();
    for w in words(got) {
        *have.entry(w).or_default() += 1;
    }
    let want = words(expected);
    let found = want.iter().filter(|w| have.get_mut(*w).map(|n| if *n > 0 { *n -= 1; true } else { false }).unwrap_or(false)).count();
    (found, want.len())
}

/// (expected word pairs found, expected word pairs): the same for adjacent pairs, so text read out of order
/// (columns interleaved line by line, sentences cut and mixed) scores low even when every word is there.
fn pair_recall(expected: &str, got: &str) -> (usize, usize) {
    let pairs = |t: &str| words(t).windows(2).map(|w| format!("{} {}", w[0], w[1])).collect::<Vec<_>>();
    let mut have: HashMap<String, usize> = HashMap::new();
    for p in pairs(got) {
        *have.entry(p).or_default() += 1;
    }
    let want = pairs(expected);
    let found = want.iter().filter(|p| have.get_mut(*p).map(|n| if *n > 0 { *n -= 1; true } else { false }).unwrap_or(false)).count();
    (found, want.len())
}

#[test]
fn pair_recall_sees_interleaved_columns() {
    let left = ["the quick brown fox jumps over", "the lazy dog and runs far", "away into the deep green wood"];
    let right = ["photosynthesis turns light into sugar", "inside the leaves of most plants", "using water and carbon dioxide gas"];
    let in_order = format!("{} {}", left.join(" "), right.join(" "));
    let interleaved: Vec<String> = left.iter().zip(&right).map(|(l, r)| format!("{l} {r}")).collect();
    let (f, t) = pair_recall(&in_order, &interleaved.join(" "));
    assert_eq!(recall(&in_order, &interleaved.join(" ")).0, words(&in_order).len(), "every word is there");
    assert!((f as f64) < 0.9 * t as f64, "interleaved scores {f}/{t}");
    let (f, t) = pair_recall(&in_order, &in_order);
    assert_eq!(f, t);
}

fn known() -> String {
    std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/corpus/KNOWN.md")).unwrap_or_default()
}

#[test]
fn pdf_text_matches_todays_reader() {
    let Some(dir) = corpus() else {
        eprintln!("skipped: set LWA_READER_CORPUS (see tests/corpus/SOURCES.md)");
        return;
    };
    let known = known();
    let (mut found, mut total, mut problems) = (0, 0, Vec::new());
    let (mut pairs_found, mut pairs_total) = (0, 0);
    let mut names: Vec<_> = std::fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).filter(|n| n.ends_with(".pdf")).collect();
    names.sort();
    println!("{:<36} {:>6} {:>8} {:>8} {:>8} {:>8}", "file", "pages", "recall", "in order", "pdf.js", "pdfium");
    for name in names {
        let exp: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join("expected").join(format!("{name}.json"))).unwrap()).unwrap();
        let bytes = std::fs::read(dir.join(&name)).unwrap();
        let start = std::time::Instant::now();
        let got = pdf::pages(&bytes).map(|(texts, _)| texts);
        let ms = start.elapsed().as_millis();
        let Some(want) = exp["pages"].as_array() else {
            // pdf.js refused it (the encrypted one): so must we, with the same message.
            assert_eq!(got, Err(ReadError::bad(PROTECTED)), "{name}");
            println!("{name:<36} refused, as pdf.js did");
            continue;
        };
        if want.len() > 1000 {
            assert_eq!(got, Err(ReadError::bad("That PDF has too many pages (limit is 1000).")), "{name}");
            println!("{name:<36} refused: over 1000 pages");
            continue;
        }
        let got = got.unwrap_or_else(|e| panic!("{name}: {e:?}"));
        // Where pdf.js itself is wrong (see KNOWN.md), both are scored against the document's real text instead.
        if let Ok(truth) = std::fs::read_to_string(dir.join(name.replace(".pdf", ".truth.txt"))) {
            let pdfjs: String = want.iter().filter_map(|p| p.as_str()).collect::<Vec<_>>().join("\n");
            let (a, t) = recall(&truth, &got.join("\n"));
            let (b, _) = recall(&truth, &pdfjs);
            println!("{name:<36} {:>6} against the real text: pdfium {:.3}, pdf.js {:.3}", got.len(), a as f64 / t as f64, b as f64 / t as f64);
            if a < b {
                problems.push(format!("{name}: pdfium found less of the real text than pdf.js ({a} < {b})"));
            }
            continue;
        }
        if got.len() != want.len() {
            problems.push(format!("{name}: {} pages, pdf.js had {}", got.len(), want.len()));
        }
        let (mut f_file, mut t_file, mut pf_file, mut pt_file) = (0, 0, 0, 0);
        for (i, (w, g)) in want.iter().zip(&got).enumerate() {
            let (f, t) = recall(w.as_str().unwrap_or(""), g);
            let (pf, pt) = pair_recall(w.as_str().unwrap_or(""), g);
            f_file += f;
            t_file += t;
            pf_file += pf;
            pt_file += pt;
            let known_page = known.contains(&format!("{name} page {}", i + 1));
            if t >= 20 && (f as f64) < 0.9 * t as f64 && !known_page {
                problems.push(format!("{name} page {}: recall {:.3}", i + 1, f as f64 / t as f64));
            }
            if pt >= 20 && (pf as f64) < PAIR_FLOOR * pt as f64 && !known_page {
                problems.push(format!("{name} page {}: in-order (word pair) recall {:.3}", i + 1, pf as f64 / pt as f64));
            }
        }
        pairs_found += pf_file;
        pairs_total += pt_file;
        found += f_file;
        total += t_file;
        let r = if t_file == 0 { 1.0 } else { f_file as f64 / t_file as f64 };
        let pr = if pt_file == 0 { 1.0 } else { pf_file as f64 / pt_file as f64 };
        println!("{name:<36} {:>6} {:>8.3} {:>8.3} {:>6}ms {:>6}ms", got.len(), r, pr, exp["ms"], ms);
    }
    let overall = found as f64 / total as f64;
    println!("overall recall {overall:.4} over {total} words; in order (word pairs) {:.4}", pairs_found as f64 / pairs_total as f64);
    assert!(overall >= 0.98, "overall recall {overall:.4} under 0.98");
    assert!(problems.is_empty(), "{problems:#?}");
}

#[test]
fn garbage_is_could_not_read() {
    if std::env::var_os("PDFIUM_DIR").is_none() {
        return eprintln!("skipped: set PDFIUM_DIR");
    }
    assert_eq!(pdf::pages(b"%PDF-1.7 this is not really a pdf"), Err(ReadError::bad(PROTECTED)));
    assert_eq!(pdf::pages(b""), Err(ReadError::bad(PROTECTED)));
}

#[test]
fn scanned_page_is_empty_text() {
    let Some(dir) = corpus() else { return };
    let (pages, scans) = pdf::pages(&std::fs::read(dir.join("gen-scanned.pdf")).unwrap()).unwrap();
    assert_eq!((pages.len(), scans), (1, vec![1]));
    assert!(pages[0].trim().is_empty());
}
