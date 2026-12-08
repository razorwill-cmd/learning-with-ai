//! The service itself, run as a program on a port of its own.
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::unix::process::CommandExt;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

const PROGRAM: &str = env!("CARGO_BIN_EXE_reader");

/// The reader on a free port, allowed at most `files` open file handles; returns once it says it is ready.
fn start(files: u64) -> (Child, u16) {
    let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let mut cmd = Command::new(PROGRAM);
    cmd.env("PORT", port.to_string()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    // SAFETY: only setrlimit, which is async-signal-safe, runs between fork and exec.
    unsafe {
        cmd.pre_exec(move || {
            let limit = libc::rlimit { rlim_cur: files, rlim_max: files };
            if libc::setrlimit(libc::RLIMIT_NOFILE, &limit) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(())
        });
    }
    let mut child = cmd.spawn().unwrap();
    let mut line = String::new();
    BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
    assert!(line.starts_with("Reader ready"), "{line:?}");
    (child, port)
}

/// CPU time (user and system) the process has used so far, in seconds.
fn cpu_seconds(pid: u32) -> f64 {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).unwrap();
    // After "pid (name) ", fields count from the third: utime is the 14th and stime the 15th.
    let fields: Vec<&str> = stat[stat.rfind(')').unwrap() + 2..].split(' ').collect();
    let ticks: u64 = fields[11].parse::<u64>().unwrap() + fields[12].parse::<u64>().unwrap();
    ticks as f64 / unsafe { libc::sysconf(libc::_SC_CLK_TCK) } as f64
}

fn health(port: u16) -> bool {
    let Ok(mut s) = TcpStream::connect(("127.0.0.1", port)) else { return false };
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let mut answer = String::new();
    s.write_all(b"GET /health HTTP/1.1\r\nHost: reader\r\n\r\n").is_ok() && s.read_to_string(&mut answer).is_ok() && answer.starts_with("HTTP/1.1 200")
}

#[test]
fn out_of_file_handles_it_waits_instead_of_spinning() {
    let (mut child, port) = start(12);
    // More connections than it has file handles for, each sending nothing: it holds the ones it took (up to 30 s
    // for their requests), and the rest wait in line while every accept fails with "too many open files".
    let held: Vec<TcpStream> = (0..30).map(|_| TcpStream::connect(("127.0.0.1", port)).unwrap()).collect();
    std::thread::sleep(Duration::from_millis(300));
    let (t, cpu) = (Instant::now(), cpu_seconds(child.id()));
    std::thread::sleep(Duration::from_secs(1));
    let busy = (cpu_seconds(child.id()) - cpu) / t.elapsed().as_secs_f64();
    drop(held);
    let back = Instant::now();
    while !health(port) && back.elapsed() < Duration::from_secs(10) {
        std::thread::sleep(Duration::from_millis(100));
    }
    let answers = health(port);
    let _ = child.kill();
    let mut log = String::new();
    child.stderr.take().unwrap().read_to_string(&mut log).unwrap();
    let _ = child.wait();
    assert!(busy < 0.2, "it used {:.0}% of a processor while out of file handles", busy * 100.0);
    assert!(answers, "it answers again once file handles are free");
    let said = log.lines().filter(|l| l.starts_with("[reader] could not take a connection")).count();
    assert!((1..5).contains(&said), "it says so, without filling the log: {said} lines\n{log}");
}
