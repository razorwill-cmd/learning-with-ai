//! Kokoro-82M on ort: phoneme ids in pieces of at most 510, each with its voice's style row, 24 kHz samples out.

use crate::phonemes::{Phonemizer, Vocab, chunks};
use crate::voices::{BLENDS, VOICES, is_blend, is_british};
use ort::session::Session;
use ort::session::builder::GraphOptimizationLevel;
use ort::value::Tensor;
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

pub const RATE: u32 = 24_000;
/// The most ids the model takes at once (its 512 positions less the padding at each end).
const MAX_IDS: usize = 510;
const STYLE: usize = 256;

/// Where to run the model: TTS_DEVICE=cpu|cuda, or Auto (the card when built for one and it answers).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Device {
    Auto,
    Cpu,
    Cuda,
}

impl Device {
    pub fn parse(word: Option<&str>) -> Device {
        match word.map(str::trim) {
            Some("cpu") => Device::Cpu,
            Some("cuda") => Device::Cuda,
            _ => Device::Auto,
        }
    }

    pub fn from_env() -> Device {
        Device::parse(std::env::var("TTS_DEVICE").ok().as_deref())
    }
}

/// The style vector for a piece of `n` ids: row `n` of the voice's 510 x 256 table (the last row if longer).
pub fn style_row(table: &[f32], n: usize) -> &[f32] {
    let rows = table.len() / STYLE;
    let r = n.min(rows.saturating_sub(1));
    &table[r * STYLE..(r + 1) * STYLE]
}

pub struct Engine {
    session: Mutex<Session>,
    device: &'static str,
    phonemizer: Phonemizer,
    vocab: Vocab,
    voices: HashMap<&'static str, Vec<f32>>,
}

pub fn threads() -> usize {
    std::env::var("TTS_THREADS")
        .ok()
        .and_then(|v| v.parse().ok())
        .filter(|&n: &usize| n > 0)
        .unwrap_or_else(|| std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4))
}

/// ort allows one environment per process: made on first use and shared by every session after.
fn environment() -> Result<&'static ort::environment::Environment, String> {
    static ENV: OnceLock<Result<ort::environment::Environment, String>> = OnceLock::new();
    ENV.get_or_init(|| ort::init().build().map_err(|e| e.to_string())).as_ref().map_err(Clone::clone)
}

fn session(model: &Path, cuda: bool) -> Result<Session, String> {
    let mut b = Session::builder(environment()?)
        .map_err(|e| e.to_string())?
        .with_optimization_level(GraphOptimizationLevel::All)
        .unwrap_or_else(|e| e.recover())
        .with_intra_threads(threads())
        .unwrap_or_else(|e| e.recover());
    if cuda {
        #[cfg(feature = "cuda")]
        {
            b = b
                .with_execution_providers([ort::ep::CUDA::default().build().error_on_failure()])
                .map_err(|e| e.to_string())?;
        }
        #[cfg(not(feature = "cuda"))]
        return Err("this image was built for the processor".into());
    }
    b.commit_from_file(model).map_err(|e| e.to_string())
}

impl Engine {
    /// Loads model.onnx, config.json and voices/<id>.bin (510 x 256 little-endian f32) from `dir`.
    pub fn load(dir: &Path, device: Device) -> Result<Engine, String> {
        let model = dir.join("model.onnx");
        let (session, used) = match device {
            Device::Cpu => (session(&model, false)?, "cpu"),
            Device::Cuda => (session(&model, true)?, "cuda"),
            Device::Auto => match session(&model, true) {
                Ok(s) => (s, "cuda"),
                Err(_) => (session(&model, false)?, "cpu"),
            },
        };
        let config = std::fs::read_to_string(dir.join("config.json")).map_err(|e| format!("config.json: {e}"))?;
        let mut voices: HashMap<&'static str, Vec<f32>> = HashMap::new();
        for (id, _, _) in VOICES {
            if is_blend(id) {
                continue;
            }
            let raw = std::fs::read(dir.join("voices").join(format!("{id}.bin"))).map_err(|e| format!("{id}: {e}"))?;
            if raw.len() != 510 * STYLE * 4 {
                return Err(format!("{id}: {} bytes, expected {}", raw.len(), 510 * STYLE * 4));
            }
            let table: Vec<f32> = raw.as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect();
            voices.insert(id, table);
        }
        for (id, a_id, wa, b_id, wb) in BLENDS {
            let a = voices.get(a_id).ok_or_else(|| format!("{id}: missing blend base {a_id}"))?;
            let b = voices.get(b_id).ok_or_else(|| format!("{id}: missing blend base {b_id}"))?;
            let blended: Vec<f32> = a.iter().zip(b.iter()).map(|(&x, &y)| x * wa + y * wb).collect();
            voices.insert(id, blended);
        }
        Ok(Engine { session: Mutex::new(session), device: used, phonemizer: Phonemizer::new(), vocab: Vocab::from_config(&config), voices })
    }

    /// For the tests: a thread panics while holding the model lock, as a panic inside ort would.
    #[doc(hidden)]
    pub fn poison_model_lock_for_test(&self) {
        std::thread::scope(|s| {
            let _ = s.spawn(|| {
                let _held = self.session.lock();
                panic!("poisoning the model lock on purpose");
            })
            .join();
        });
    }

    pub fn device(&self) -> &'static str {
        self.device
    }

    /// 24 kHz samples of `text` in `voice`; a fifth of a second of silence when there is nothing to say.
    pub fn speak(&self, text: &str, voice: &str) -> Result<Vec<f32>, String> {
        let table = self.voices.get(voice).ok_or_else(|| format!("unknown voice {voice}"))?;
        let ids = self.vocab.ids(&self.phonemizer.phonemes(text, is_british(voice))?);
        let mut out = Vec::new();
        for piece in chunks(&ids, &self.vocab, MAX_IDS) {
            if piece.iter().all(|&id| self.vocab.is_punctuation(id)) {
                continue;
            }
            let n = piece.len();
            let mut padded = Vec::with_capacity(n + 2);
            padded.push(0);
            padded.extend_from_slice(&piece);
            padded.push(0);
            let input_ids = Tensor::from_array(([1usize, n + 2], padded)).map_err(|e| e.to_string())?;
            let style = Tensor::from_array(([1usize, STYLE], style_row(table, n).to_vec())).map_err(|e| e.to_string())?;
            let speed = Tensor::from_array(([1usize], vec![1.0f32])).map_err(|e| e.to_string())?;
            // A panic inside ort elsewhere leaves the session usable: carry on rather than fail every later request.
            let mut session = self.session.lock().unwrap_or_else(|e| e.into_inner());
            let outputs = session
                .run(ort::inputs!["input_ids" => input_ids, "style" => style, "speed" => speed])
                .map_err(|e| e.to_string())?;
            let (_, audio) = outputs[0].try_extract_tensor::<f32>().map_err(|e| e.to_string())?;
            out.extend_from_slice(audio);
        }
        if out.is_empty() {
            out = vec![0.0; RATE as usize / 5];
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_from_env_word() {
        assert_eq!(Device::parse(Some("cpu")), Device::Cpu);
        assert_eq!(Device::parse(Some("cuda")), Device::Cuda);
        assert_eq!(Device::parse(Some("nonsense")), Device::Auto);
        assert_eq!(Device::parse(None), Device::Auto);
    }

    #[test]
    fn style_row_is_the_piece_length() {
        let table: Vec<f32> = (0..510 * 256).map(|i| (i / 256) as f32).collect();
        assert_eq!(style_row(&table, 7)[0], 7.0);
        assert_eq!(style_row(&table, 9999)[0], 509.0, "longer than the table: the last row");
    }
}
