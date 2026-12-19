#!/usr/bin/env python3
"""The host side of "Update now" in Admin. It runs on the server itself, outside the containers, so it keeps going
and can still report while the app restarts. docs/MANUAL.md (9.2) says how to set it up as a service.

  POST /update   pulls the newest code and runs scripts/update.sh (409 when an update is already running)
  GET  /status   how far the update is, its log, and how the last one ended

Both need "Authorization: Bearer $UPDATE_WEBHOOK_TOKEN". Only Python's standard library is used.
"""
import getpass, grp, hmac, json, os, re, signal, subprocess, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TOKEN = os.environ.get("UPDATE_WEBHOOK_TOKEN", "")
SRC_DIR = Path(os.environ.get("UPDATER_SRC_DIR") or Path(__file__).resolve().parent.parent)
APP_DIR = Path(os.environ.get("UPDATER_APP_DIR") or SRC_DIR)
# Bind to loopback by default; install.sh sets UPDATER_BIND to Docker's bridge IP in the systemd unit.
BIND = os.environ.get("UPDATER_BIND", "127.0.0.1")
PORT = int(os.environ.get("UPDATER_PORT", "9099"))
CMD_TIMEOUT = int(os.environ.get("UPDATER_TIMEOUT_SEC", "1800"))
MAX_LINES = 400
STEP = re.compile(r"^([1-7])\. (.+)$")  # the headings update.sh prints
CRED_RE = re.compile(r"(https?://[^/\s:@]+:)[^@\s]+(@)", re.IGNORECASE)

lock = threading.Lock()
# state: idle, running, succeeded, stopped (nothing changed), rolled_back (the old version runs again), broken
status = {"state": "idle", "step": 0, "steps": [], "lines": [], "message": "", "problem": "", "updated": False, "startedAt": 0, "finishedAt": 0}


def now():
    return int(time.time() * 1000)


def begin_step(number):
    status["step"] = number
    status["steps"].append({"step": number, "startedAt": now()})


def record(line):
    """Keeps one line of output for /status, and prints it so it is in the service's log too."""
    safe = CRED_RE.sub(r"\1[REDACTED]\2", line)
    print(safe, flush=True)
    if not safe.strip():
        return
    with lock:
        heading = STEP.match(safe)
        if heading:
            begin_step(int(heading.group(1)))
        status["lines"] = (status["lines"] + [safe])[-MAX_LINES:]


def run(command):
    """Runs a command, recording its output as it appears. Returns its exit code."""
    with subprocess.Popen(command, cwd=SRC_DIR, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, errors="replace",
                          start_new_session=True) as process:
        timed_out = False
        def _kill():
            nonlocal timed_out
            timed_out = True
            try:
                os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=5)
            except Exception:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except Exception:
                    try:
                        process.kill()
                    except Exception:
                        pass
        timer = threading.Timer(CMD_TIMEOUT, _kill)
        timer.daemon = True
        timer.start()
        try:
            for line in process.stdout:
                record(line.rstrip("\n"))
            process.wait()
        finally:
            timer.cancel()
        if timed_out:
            record(f"Stopped: command timed out after {CMD_TIMEOUT}s")
            return 124
    return process.returncode


def outcome(code, lines):
    """What the exit code of update.sh means (listed at its top), with the reason it printed."""
    def said(start):
        return next((line for line in reversed(lines) if line.startswith(start)), "")
    if code == 0:
        return "succeeded", said("Updated to") or said("Already running") or "Updated."
    if code == 2:
        return "rolled_back", said("The new version is not healthy") or "The new version did not work, so the old one runs again."
    if code == 3:
        return "broken", "The update failed and switching back failed too. The app may be down: check the log on the server."
    return "stopped", said("Stopped: ").removeprefix("Stopped: ") or f"The update stopped unexpectedly (exit code {code})."


# What went wrong, by what git, Docker and update.sh say about it. The first match wins.
# frontend/src/lib/updateHelp.ts explains how to solve each one.
PROBLEMS = [(code, re.compile(pattern, re.IGNORECASE)) for code, pattern in [
    ("disk_full", r"no space left on device"),
    ("docker_permission", r"isn't allowed to use Docker|permission denied.*docker"),
    ("docker_missing", r"docker command was not found"),
    ("docker_down", r"Docker isn't running|cannot connect to the docker daemon"),
    ("app_stopped", r"the app is not running there|the app doesn't answer"),
    ("already_running", r"another update or rollback is already running"),
    ("backup_failed", r"the backup did not complete"),
    ("build_failed", r"did not build"),
    ("local_changes", r"would be overwritten by merge|not possible to fast-forward|no tracking information|not currently on a branch|unmerged files"),
    ("github_unreachable", r"could not resolve host|failed to connect|connection (timed out|refused)|network is unreachable"),
    ("github_access", r"permission denied \(publickey|authentication failed|could not read username|repository not found|host key verification failed"),
]]


def stale_docker_login():
    """The account is in the docker group by now, but this service was started from a login before that."""
    try:
        group = grp.getgrnam("docker")
    except KeyError:
        return False
    return getpass.getuser() in group.gr_mem and group.gr_gid not in [os.getegid(), *os.getgroups()]


def problem_of(state, lines):
    if state == "succeeded":
        return ""
    if state == "rolled_back":
        return "unhealthy"
    if state == "broken":
        return "switch_back_failed"
    code = next((code for code, pattern in PROBLEMS if any(pattern.search(line) for line in lines)), "")
    return "docker_stale_login" if code == "docker_permission" and stale_docker_login() else code


def update():
    state, message = "stopped", "The update could not be started."
    try:
        if run(["env", "LC_ALL=C", "GIT_TERMINAL_PROMPT=0", "git", "pull", "--ff-only"]) != 0:
            message = "The new version could not be downloaded from GitHub."
        else:
            code = run([str(SRC_DIR / "scripts" / "update.sh"), "--app-dir", str(APP_DIR), "--yes"])
            with lock:
                lines_snap = list(status["lines"])
            state, message = outcome(code, lines_snap)
    except Exception as error:  # still report it: nobody is watching this thread
        record(f"{type(error).__name__}: {error}")
    finally:
        message = message[:1].upper() + message[1:]
        with lock:
            status.update(state=state, message=message, problem=problem_of(state, status["lines"]), updated=message.startswith("Updated"), finishedAt=now())


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        if hmac.compare_digest(self.headers.get("Authorization", "").encode(), f"Bearer {TOKEN}".encode()):
            return True
        self.reply(401, {"message": "Wrong or missing token."})
        return False

    def do_GET(self):
        if not self.allowed():
            return
        if self.path != "/status":
            return self.reply(404, {"message": "Not found."})
        with lock:
            body = {**status, "now": now(), "host": {"user": getpass.getuser(), "appDir": str(APP_DIR), "srcDir": str(SRC_DIR)}}
        self.reply(200, body)

    def do_POST(self):
        if not self.allowed():
            return
        try:
            cl = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return self.reply(400, {"message": "Invalid Content-Length."})
        if cl < 0:
            return self.reply(400, {"message": "Invalid Content-Length."})
        if cl > 65536:
            return self.reply(413, {"message": "Request body too large."})
        if cl > 0:
            self.rfile.read(cl)
        if self.path != "/update":
            return self.reply(404, {"message": "Not found."})
        with lock:
            busy = status["state"] == "running"
            if not busy:
                status.update(state="running", steps=[], lines=[], message="", problem="", updated=False, startedAt=now(), finishedAt=0)
                begin_step(0)  # downloading, before update.sh starts with its step 1
        if busy:
            return self.reply(409, {"message": "Update already in progress."})
        threading.Thread(target=update, daemon=True).start()
        self.reply(202, {"ok": True})

    def log_message(self, format, *args):
        if self.command != "GET":  # not the page asking for /status every two seconds
            super().log_message(format, *args)


if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("Set UPDATE_WEBHOOK_TOKEN (a long random value, the same as in the app's .env).")
    ThreadingHTTPServer((BIND, PORT), Handler).serve_forever()
