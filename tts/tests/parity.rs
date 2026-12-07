//! Pronunciation matches today's Python misaki 0.9.4 (with espeak fallback) on the sample course's prose.
//! The expected lines were made by tts/tests/parity's corpus through the Python service image.
use lwa_tts::phonemes::Phonemizer;

fn parity(expected: &str, british: bool, min_share: f64) {
    let corpus = include_str!("parity/corpus.txt").lines();
    let want = expected.lines();
    let p = Phonemizer::new();
    let (mut same, mut total) = (0, 0);
    for (text, want) in corpus.zip(want) {
        total += 1;
        let got = p.phonemes(text, british).expect("phonemes");
        if got == want { same += 1 } else { println!("differs: {text}\n  python: {want}\n  rust:   {got}") }
    }
    let share = same as f64 / total as f64;
    println!("{same} of {total} identical ({:.1}%)", share * 100.0);
    assert!(total > 150 && share >= min_share, "{same} of {total}");
}

#[test]
fn parity_us() {
    parity(include_str!("parity/us.txt"), false, 0.99);
}

#[test]
fn parity_gb() {
    parity(include_str!("parity/gb.txt"), true, 0.98);
}
