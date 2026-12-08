//! The line for reads: up to `jobs` run at once and `queue` more may wait; the rest are turned away at once, and a
//! waiter whose turn hasn't come within `wait` gives up. Places and turns are given back when dropped.
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::Duration;

pub struct Queue {
    jobs: usize,
    limit: usize,
    wait: Duration,
    inside: AtomicUsize,
    running: Mutex<usize>,
    free: Condvar,
}

/// A place in the line (running or waiting).
pub struct Place<'a>(&'a Queue);

/// A turn to run: one of the `jobs`.
pub struct Turn<'a>(&'a Queue);

impl Queue {
    pub fn new(jobs: usize, queue: usize, wait: Duration) -> Queue {
        Queue { jobs: jobs.max(1), limit: jobs.max(1) + queue, wait, inside: AtomicUsize::new(0), running: Mutex::new(0), free: Condvar::new() }
    }

    /// A place, if fewer than `jobs + queue` are inside.
    pub fn admit(&self) -> Option<Place<'_>> {
        self.inside
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |n| (n < self.limit).then_some(n + 1))
            .ok()
            .map(|_| Place(self))
    }
}

impl Place<'_> {
    /// Waits up to the queue's `wait` for a turn.
    pub fn turn(&self) -> Option<Turn<'_>> {
        let q = self.0;
        let running = q.running.lock().unwrap_or_else(|e| e.into_inner());
        let (mut running, waited) = q.free.wait_timeout_while(running, q.wait, |n| *n >= q.jobs).unwrap_or_else(|e| e.into_inner());
        if waited.timed_out() && *running >= q.jobs {
            return None;
        }
        *running += 1;
        Some(Turn(q))
    }
}

impl Drop for Place<'_> {
    fn drop(&mut self) {
        self.0.inside.fetch_sub(1, Ordering::SeqCst);
    }
}

impl Drop for Turn<'_> {
    fn drop(&mut self) {
        *self.0.running.lock().unwrap_or_else(|e| e.into_inner()) -= 1;
        self.0.free.notify_one();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn full_line_is_refused() {
        let q = Queue::new(1, 1, Duration::from_secs(1));
        let a = q.admit().expect("first");
        let _b = q.admit().expect("second waits");
        assert!(q.admit().is_none(), "third is refused");
        drop(a);
        assert!(q.admit().is_some(), "a place came back");
    }

    #[test]
    fn waiting_gives_up_after_wait() {
        let q = Queue::new(1, 1, Duration::from_millis(200));
        let a = q.admit().unwrap();
        let _t = a.turn().expect("free at once");
        let b = q.admit().unwrap();
        let start = Instant::now();
        assert!(b.turn().is_none());
        let took = start.elapsed();
        assert!(took >= Duration::from_millis(190) && took < Duration::from_secs(1), "{took:?}");
    }

    #[test]
    fn waiter_runs_when_a_turn_ends() {
        let q = Queue::new(1, 1, Duration::from_secs(5));
        std::thread::scope(|s| {
            let a = q.admit().unwrap();
            let t = a.turn().unwrap();
            let waiter = s.spawn(|| {
                let b = q.admit().unwrap();
                let start = Instant::now();
                b.turn().map(|_| start.elapsed())
            });
            std::thread::sleep(Duration::from_millis(100));
            drop(t);
            let waited = waiter.join().unwrap().expect("got a turn");
            assert!(waited < Duration::from_secs(2), "{waited:?}");
        });
    }

    #[test]
    fn jobs_run_side_by_side() {
        let q = Queue::new(2, 0, Duration::from_millis(50));
        let (a, b) = (q.admit().unwrap(), q.admit().unwrap());
        assert!(q.admit().is_none(), "no waiting room");
        let (_ta, _tb) = (a.turn().unwrap(), b.turn().unwrap());
    }
}
