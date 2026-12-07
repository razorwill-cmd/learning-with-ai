//! The voices offered (id, name, accent): American "a…", British "b…". The English voices graded C or better in
//! Kokoro's VOICES.md, best first within each group; the rest had too little training audio.
pub const VOICES: [(&str, &str, &str); 13] = [
    ("af_heart", "Heart", "US"),
    ("af_bella", "Bella", "US"),
    ("af_nicole", "Nicole", "US"),
    ("af_aoede", "Aoede", "US"),
    ("af_kore", "Kore", "US"),
    ("af_sarah", "Sarah", "US"),
    ("am_michael", "Michael", "US"),
    ("am_fenrir", "Fenrir", "US"),
    ("am_puck", "Puck", "US"),
    ("bf_emma", "Emma", "UK"),
    ("bf_isabella", "Isabella", "UK"),
    ("bm_george", "George", "UK"),
    ("bm_fable", "Fable", "UK"),
];

/// British voices start with "b".
pub fn is_british(id: &str) -> bool {
    id.starts_with('b')
}
