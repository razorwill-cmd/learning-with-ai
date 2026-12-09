//! The voices offered (id, name, accent): American "a…", British "b…".
//! Includes all 28 native English voices from Kokoro-82M v1.0 plus 4 curated studio blends
//! (weighted combinations of two same-accent style tables), best-graded first within each group.
pub const VOICES: [(&str, &str, &str); 32] = [
    // American English — Female (11 native + 2 studio blends)
    ("af_heart", "Heart", "US"),
    ("af_bella", "Bella", "US"),
    ("af_warm", "Warm", "US"),
    ("af_nicole", "Nicole", "US"),
    ("af_studio", "Studio", "US"),
    ("af_aoede", "Aoede", "US"),
    ("af_kore", "Kore", "US"),
    ("af_sarah", "Sarah", "US"),
    ("af_nova", "Nova", "US"),
    ("af_alloy", "Alloy", "US"),
    ("af_sky", "Sky", "US"),
    ("af_jessica", "Jessica", "US"),
    ("af_river", "River", "US"),
    // American English — Male (9 native + 1 studio blend)
    ("am_mentor", "Mentor", "US"),
    ("am_michael", "Michael", "US"),
    ("am_fenrir", "Fenrir", "US"),
    ("am_puck", "Puck", "US"),
    ("am_onyx", "Onyx", "US"),
    ("am_liam", "Liam", "US"),
    ("am_echo", "Echo", "US"),
    ("am_eric", "Eric", "US"),
    ("am_adam", "Adam", "US"),
    ("am_santa", "Santa", "US"),
    // British English — Female (4 native)
    ("bf_emma", "Emma", "UK"),
    ("bf_isabella", "Isabella", "UK"),
    ("bf_alice", "Alice", "UK"),
    ("bf_lily", "Lily", "UK"),
    // British English — Male (4 native + 1 studio blend)
    ("bm_oxford", "Oxford", "UK"),
    ("bm_george", "George", "UK"),
    ("bm_fable", "Fable", "UK"),
    ("bm_lewis", "Lewis", "UK"),
    ("bm_daniel", "Daniel", "UK"),
];

/// Curated studio blends: `(id, base_a, weight_a, base_b, weight_b)` combined in memory at load time.
pub const BLENDS: [(&str, &str, f32, &str, f32); 4] = [
    ("af_warm", "af_heart", 0.55, "af_bella", 0.45),
    ("af_studio", "af_sky", 0.55, "af_nicole", 0.45),
    ("am_mentor", "am_michael", 0.55, "am_puck", 0.45),
    ("bm_oxford", "bm_george", 0.55, "bm_daniel", 0.45),
];

/// Whether `id` is synthesized in memory from `BLENDS` rather than loaded from `<id>.bin`.
pub fn is_blend(id: &str) -> bool {
    BLENDS.iter().any(|(bid, _, _, _, _)| *bid == id)
}

/// British voices start with "b".
pub fn is_british(id: &str) -> bool {
    id.starts_with('b')
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn voices_are_unique_and_blends_are_valid() {
        let ids: HashSet<&str> = VOICES.iter().map(|(id, _, _)| *id).collect();
        assert_eq!(ids.len(), VOICES.len(), "duplicate voice id");
        assert_eq!(VOICES[0].0, "af_heart", "Heart stays first");

        for (id, a, wa, b, wb) in BLENDS {
            assert!(ids.contains(id), "blend {id} missing from VOICES");
            assert!(ids.contains(a) && !is_blend(a), "blend {id} base {a} invalid");
            assert!(ids.contains(b) && !is_blend(b), "blend {id} base {b} invalid");
            assert_eq!(is_british(id), is_british(a), "accent mismatch on {id}/{a}");
            assert_eq!(is_british(id), is_british(b), "accent mismatch on {id}/{b}");
            assert!((wa + wb - 1.0).abs() < 1e-5, "weights for {id} must sum to 1.0");
        }
    }
}
