//! Text to Kokoro's input ids: misaki-rs phonemes (the same lexicons and tagger as misaki 0.9.4, espeak-ng for
//! unknown words), mapped through the model's vocab, in pieces the model can take.

use misaki_rs::{G2P, Language};
use std::collections::HashMap;

/// One misaki G2P per accent, made once (loading the lexicons and tagger takes a moment).
pub struct Phonemizer {
    us: G2P,
    gb: G2P,
}

impl Default for Phonemizer {
    fn default() -> Self {
        Self::new()
    }
}

impl Phonemizer {
    pub fn new() -> Self {
        Self { us: G2P::new(Language::EnglishUS), gb: G2P::new(Language::EnglishGB) }
    }

    /// The phoneme string for this text, as misaki writes it; empty if it can't be read.
    /// An error (rather than nothing) when the rules fail, e.g. espeak-ng can't find its data: silence would hide it.
    pub fn phonemes(&self, text: &str, british: bool) -> Result<String, String> {
        let g = if british { &self.gb } else { &self.us };
        // The error names the word it failed on: keep it out of the message, since lesson text is never logged.
        g.g2p(text).map(|r| r.0).map_err(|_| "the phoneme rules failed (is espeak-ng-data beside the program?)".to_string())
    }
}

/// Kokoro's phoneme -> id table (the "vocab" object of its config.json).
pub struct Vocab {
    map: HashMap<char, i64>,
}

/// Where a long input may be split: after the end of a sentence or clause.
const BREAKS: &[char] = &['.', '!', '?', ';', ':', ',', '—', '…'];

impl Vocab {
    pub fn from_config(json: &str) -> Vocab {
        let v: serde_json::Value = serde_json::from_str(json).unwrap_or_default();
        let map = v["vocab"]
            .as_object()
            .map(|o| {
                o.iter()
                    .filter_map(|(k, id)| Some((k.chars().next()?, id.as_i64()?)))
                    .collect()
            })
            .unwrap_or_default();
        Vocab { map }
    }

    /// The ids for a phoneme string; symbols the model doesn't know are dropped.
    pub fn ids(&self, ps: &str) -> Vec<i64> {
        ps.chars().filter_map(|c| self.map.get(&c).copied()).collect()
    }

    /// Whether this id is punctuation or a space (a piece made only of these has nothing to say).
    pub fn is_punctuation(&self, id: i64) -> bool {
        self.map.iter().any(|(c, &v)| v == id && !c.is_alphabetic() && !"ˈˌːᵊ".contains(*c))
    }

    fn is_break(&self, id: i64) -> bool {
        BREAKS.iter().any(|c| self.map.get(c) == Some(&id))
    }
}

/// Pieces of at most `max` ids, each ending after the last punctuation that fits (or cut at `max` when there is
/// none), so a long text is spoken in parts the model can take and the parts join back to the whole.
pub fn chunks(ids: &[i64], vocab: &Vocab, max: usize) -> Vec<Vec<i64>> {
    let mut out = Vec::new();
    let mut rest = ids;
    while !rest.is_empty() {
        if rest.len() <= max {
            out.push(rest.to_vec());
            break;
        }
        let cut = rest[..max].iter().rposition(|&id| vocab.is_break(id)).map_or(max, |i| i + 1);
        out.push(rest[..cut].to_vec());
        rest = &rest[cut..];
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vocab() -> Vocab {
        Vocab::from_config(r#"{"vocab": {"a": 1, "b": 2, ".": 4, ",": 3}}"#)
    }

    #[test]
    fn ids_drop_unknown() {
        assert_eq!(vocab().ids("a?b"), vec![1, 2]);
    }

    #[test]
    fn chunks_split_at_punctuation() {
        let v = vocab();
        let ids: Vec<i64> = (0..1200).map(|i| if i % 100 == 99 { 4 } else { 1 }).collect();
        let parts = chunks(&ids, &v, 510);
        assert!(parts.iter().all(|p| p.len() <= 510 && !p.is_empty()));
        assert!(parts[..parts.len() - 1].iter().all(|p| *p.last().unwrap() == 4), "each piece but the last ends at a full stop");
        assert_eq!(parts.concat(), ids);
    }

    #[test]
    fn chunks_hard_split() {
        let ids = vec![1i64; 1200];
        let parts = chunks(&ids, &vocab(), 510);
        assert!(parts.iter().all(|p| p.len() <= 510 && !p.is_empty()));
        assert_eq!(parts.concat(), ids);
    }

    #[test]
    fn short_text_is_one_piece() {
        assert_eq!(chunks(&[1, 2, 4], &vocab(), 510), vec![vec![1, 2, 4]]);
        assert!(chunks(&[], &vocab(), 510).is_empty());
    }

    #[test]
    fn empty_text_does_not_panic() {
        let p = Phonemizer::new();
        let ps = p.phonemes("… !? —", false).expect("phonemes");
        assert!(ps.chars().all(|c| !c.is_alphabetic()), "{ps}");
        let _ = p.phonemes("🙂", false); // read out by espeak ("slightly smiling face"), and no panic
    }
}
