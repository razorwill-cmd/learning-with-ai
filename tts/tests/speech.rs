//! Real speech, with the model and voices from fetch.sh in $LWA_TTS_ASSETS (skipped, saying so, without them).
use lwa_tts::speech::{Device, Engine};
use std::path::PathBuf;

fn engine() -> Option<Engine> {
    let dir = PathBuf::from(std::env::var("LWA_TTS_ASSETS").ok()?);
    Some(Engine::load(&dir, Device::Cpu).expect("loads"))
}

fn secs(samples: &[f32]) -> f64 {
    samples.len() as f64 / 24_000.0
}

#[test]
fn speaks() {
    let Some(e) = engine() else { return eprintln!("skipped: set LWA_TTS_ASSETS") };
    assert_eq!(e.device(), "cpu");
    let t = std::time::Instant::now();
    let s = e.speak("Spaced practice beats cramming.", "af_heart").unwrap();
    eprintln!("a sentence: {:.2} s of speech in {:.2} s", secs(&s), t.elapsed().as_secs_f64());
    assert!((1.2..4.0).contains(&secs(&s)), "{:.2} s", secs(&s));
    assert!(s.iter().all(|x| x.is_finite()) && s.iter().any(|x| x.abs() > 0.05), "real sound");

    // More than 510 ids: spoken in pieces, not refused by the model.
    let long = "1234567890, ".repeat(42);
    let s = e.speak(long.trim(), "am_michael").unwrap();
    assert!(secs(&s) > 10.0, "{:.2} s", secs(&s));

    // Nothing to say: a fifth of a second of silence.
    assert_eq!(e.speak("!!!", "af_heart").unwrap(), vec![0.0; 4800]);

    for (id, _, _) in lwa_tts::voices::VOICES {
        let s = e.speak("Hello, I can read your lessons.", id).unwrap();
        assert!(secs(&s) >= 0.8, "{id}: {:.2} s", secs(&s));
    }
    assert!(e.speak("Hello", "xx_nobody").is_err());
}

/// The default device tries the card first; without one (or a build for one) it must still load, and a second
/// engine in the same process must load too (ort allows one environment per process).
#[test]
fn auto_falls_back_and_loads_again() {
    let Some(dir) = std::env::var_os("LWA_TTS_ASSETS").map(std::path::PathBuf::from) else {
        eprintln!("skipped: set LWA_TTS_ASSETS to the downloaded model");
        return;
    };
    let auto = Engine::load(&dir, Device::Auto).expect("auto loads");
    if !cfg!(feature = "cuda") {
        assert_eq!(auto.device(), "cpu");
    }
    let again = Engine::load(&dir, Device::Cpu).expect("a second engine loads");
    assert_eq!(again.device(), "cpu");
}

/// A panic while the model was running (inside ort) must not leave every later request failing.
#[test]
fn speaks_after_a_panic_poisoned_the_model_lock() {
    let Some(e) = engine() else {
        eprintln!("skipped: set LWA_TTS_ASSETS to the downloaded model");
        return;
    };
    e.poison_model_lock_for_test();
    assert!(e.speak("Still here.", "af_heart").expect("speaks after a panic").len() > 12_000);
}
