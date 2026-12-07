//! MP3 out: mono 16-bit PCM piped through the `lame` program (kept a separate program, not linked in).

use std::io::Write;
use std::process::{Command, Stdio};

/// MP3 (mono, constant 64 kbps, so a second is about 8,000 bytes) of samples in -1..1 at `rate` Hz.
pub fn encode(samples: &[f32], rate: u32) -> Result<Vec<u8>, String> {
    let pcm: Vec<u8> = samples
        .iter()
        .flat_map(|&x| {
            let x = if x.is_finite() { x.clamp(-1.0, 1.0) } else { 0.0 };
            ((x * 32767.0) as i16).to_le_bytes()
        })
        .collect();
    let khz = format!("{}", rate as f64 / 1000.0);
    let mut child = Command::new("lame")
        .args(["--quiet", "-r", "-s", &khz, "--bitwidth", "16", "--signed", "--little-endian", "-m", "m"])
        .args(["--cbr", "-b", "64", "--resample", &khz, "-", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("lame: {e}"))?;
    let mut stdin = child.stdin.take().ok_or("lame: no stdin")?;
    // Written from another thread so a full stdout pipe can't block both sides.
    let writer = std::thread::spawn(move || stdin.write_all(&pcm));
    let out = child.wait_with_output().map_err(|e| format!("lame: {e}"))?;
    writer.join().map_err(|_| "lame: writer panicked".to_string())?.map_err(|e| format!("lame: {e}"))?;
    if !out.status.success() || out.stdout.is_empty() {
        return Err(format!("lame failed ({})", out.status));
    }
    Ok(out.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mp3_length() {
        let one_second: Vec<f32> = (0..24_000).map(|i| (i as f32 * 0.05).sin() * 0.3).collect();
        let mp3 = encode(&one_second, 24_000).expect("encodes");
        let sync = mp3.starts_with(b"ID3") || (mp3[0] == 0xFF && mp3[1] & 0xE0 == 0xE0);
        assert!(sync, "starts like an MP3: {:02x?}", &mp3[..4]);
        let secs = mp3.len() as f64 / 8000.0;
        assert!((secs - 1.0).abs() < 0.1, "64 kbps: {} bytes is {secs:.2} s", mp3.len());
    }

    #[test]
    fn clips_out_of_range_samples() {
        assert!(encode(&[2.0, -2.0, f32::NAN, 0.0], 24_000).is_ok());
    }
}
