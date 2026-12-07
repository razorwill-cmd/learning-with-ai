//! Answers kept on disk (TTS_CACHE, capped at TTS_CACHE_MB) so a part is only spoken once. The same file names as
//! the Python service: sha256 of "voice\ntext", .mp3. Writing is best effort: a full or read-only cache only means
//! the part is spoken again next time.

use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Instant, SystemTime};

pub struct Cache {
    dir: PathBuf,
    limit: u64,
    last_prune: Mutex<Option<Instant>>,
}

static TMP: AtomicU64 = AtomicU64::new(0);

impl Cache {
    pub fn new(dir: PathBuf, limit_bytes: u64) -> Cache {
        Cache { dir, limit: limit_bytes, last_prune: Mutex::new(None) }
    }

    pub fn key(voice: &str, text: &str) -> String {
        Sha256::digest(format!("{voice}\n{text}").as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
    }

    fn path(&self, key: &str) -> PathBuf {
        self.dir.join(format!("{key}.mp3"))
    }

    /// The kept answer, if any; reading it marks it recently heard (kept longer). A read-only cache still serves.
    pub fn get(&self, key: &str) -> Option<Vec<u8>> {
        let path = self.path(key);
        let data = std::fs::read(&path).ok()?;
        if let Ok(f) = std::fs::File::options().write(true).open(&path) {
            let _ = f.set_modified(SystemTime::now());
        }
        Some(data)
    }

    /// Keeps an answer (a unique temporary file, then renamed into place), then prunes if it's time.
    pub fn put(&self, key: &str, data: &[u8]) {
        let path = self.path(key);
        let tmp = self.dir.join(format!("{key}.{}.{}.tmp", std::process::id(), TMP.fetch_add(1, Ordering::Relaxed)));
        let result = std::fs::write(&tmp, data).and_then(|_| std::fs::rename(&tmp, &path));
        match result {
            Ok(()) => self.prune(false),
            Err(e) => {
                eprintln!("[tts] not cached: {e}");
                let _ = std::fs::remove_file(&tmp);
            }
        }
    }

    /// Oldest answers go first once the cache is over its size, down to 90%. At most once a minute unless forced.
    pub fn prune(&self, force: bool) {
        {
            let Ok(mut last) = self.last_prune.try_lock() else { return };
            if !force && last.is_some_and(|t| t.elapsed().as_secs() < 60) {
                return;
            }
            *last = Some(Instant::now());
        }
        let Ok(entries) = std::fs::read_dir(&self.dir) else { return };
        let mut files: Vec<(SystemTime, u64, PathBuf)> = entries
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().ends_with(".mp3"))
            .filter_map(|e| {
                let m = e.metadata().ok().filter(|m| m.is_file())?;
                Some((m.modified().ok()?, m.len(), e.path()))
            })
            .collect();
        let mut total: u64 = files.iter().map(|f| f.1).sum();
        if total <= self.limit {
            return;
        }
        files.sort();
        for (_, size, path) in files {
            if total <= self.limit / 10 * 9 {
                break;
            }
            if std::fs::remove_file(&path).is_ok() {
                total -= size;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, SystemTime};

    fn dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("lwa-tts-cache-{}-{}", std::process::id(), rand_suffix()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }
    fn rand_suffix() -> u128 {
        SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_nanos()
    }
    fn age(path: &std::path::Path, secs_ago: u64) {
        let t = SystemTime::now() - Duration::from_secs(secs_ago);
        std::fs::File::options().write(true).open(path).unwrap().set_modified(t).unwrap();
    }

    #[test]
    fn key_matches_python() {
        // hashlib.sha256('af_heart\nHello'.encode()).hexdigest()
        // Python: hashlib.sha256('af_heart\nHello'.encode()).hexdigest(), so the live cache stays valid.
        assert_eq!(Cache::key("af_heart", "Hello"), "3e59c60f9c39f796feb023fba87d9f7ed5d86a176c77ad97b3cf5ab949561858");
    }

    #[test]
    fn put_then_get_touches() {
        let d = dir();
        let c = Cache::new(d.clone(), 1 << 20);
        let k = Cache::key("af_heart", "Hello");
        assert_eq!(c.get(&k), None);
        c.put(&k, b"mp3 bytes");
        let path = d.join(format!("{k}.mp3"));
        age(&path, 3600);
        assert_eq!(c.get(&k).as_deref(), Some(&b"mp3 bytes"[..]));
        let fresh = std::fs::metadata(&path).unwrap().modified().unwrap();
        assert!(fresh.elapsed().unwrap() < Duration::from_secs(60), "a hit is kept longer");
    }

    #[test]
    fn prune_oldest_to_90_percent() {
        let d = dir();
        let c = Cache::new(d.clone(), 1000);
        for i in 0..5 {
            let p = d.join(format!("{i}.mp3"));
            std::fs::write(&p, [0u8; 300]).unwrap();
            age(&p, 1000 - i * 100); // 0 is oldest
        }
        std::fs::write(d.join("other.txt"), [0u8; 5000]).unwrap(); // not ours: not counted, not removed
        c.prune(true);
        let left: Vec<_> = (0..5).filter(|i| d.join(format!("{i}.mp3")).exists()).collect();
        assert!(left.iter().map(|_| 300).sum::<u64>() <= 900, "{left:?}");
        assert!(left.contains(&4) && !left.contains(&0), "oldest first: {left:?}");
        assert!(d.join("other.txt").exists());
    }

    #[test]
    fn prune_once_a_minute() {
        let d = dir();
        let c = Cache::new(d.clone(), 100);
        c.prune(true);
        std::fs::write(d.join("a.mp3"), [0u8; 300]).unwrap();
        c.prune(false);
        assert!(d.join("a.mp3").exists(), "not again within 60 s");
        c.prune(true);
        assert!(!d.join("a.mp3").exists());
    }

    #[test]
    fn unwritable_dir_put_is_harmless() {
        let c = Cache::new(PathBuf::from("/proc/no-such-cache"), 1 << 20);
        let k = Cache::key("af_heart", "Hello");
        c.put(&k, b"x");
        assert_eq!(c.get(&k), None);
    }
}
