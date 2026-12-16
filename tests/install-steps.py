#!/usr/bin/env python3
"""Tests the steps of install.sh: what it checks, what it offers to fix, the menu, carrying on, and how it fails.
docker, sudo, the package manager and the rest are stand-ins in a throwaway folder, and nothing else is on PATH:
it never touches this computer's Docker. Run: python3 tests/install-steps.py   (INSTALL_SH_SHELL=dash to try another shell)"""
import fcntl, os, pty, re, select, shutil, signal, struct, subprocess, tempfile, termios, time, unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SHELL = shutil.which(os.environ.get("INSTALL_SH_SHELL", "sh"))
REAL = "awk basename cat chmod cut date dd df dirname env git grep head ls mkdir mktemp od openssl ps rm sed sh sleep sort stty tail tee touch tr uname wc cp kill true".split()
FAKES = {
    "docker": r'''
[ "$1 $2" = "compose version" ] || [ "$1 $2" = "buildx version" ] && { [ -e "$S/compose" ]; exit; }
[ -e "$S/running" ] || { echo "Cannot connect to the Docker daemon at unix:///var/run/docker.sock" >&2; exit 1; }
[ -e "$S/access" ] || [ -n "$FRESH" ] || { echo "permission denied while trying to connect to the docker API" >&2; exit 1; }
case "$*" in
  *service=backend*) [ ! -e "$S/backend_up" ] || echo abc ;;
  "ps -a"*) [ ! -e "$S/home" ] || cat "$S/home" ;;
  "network inspect bridge"*) echo 127.0.0.1 ;; # this computer's own address, as Docker's bridge is
  *"exec -T backend"*) [ ! -e "$S/unreachable" ] ;;
  "volume inspect"*) [ -e "$S/volume" ] ;;
  "pull "*) [ ! -e "$S/no_images" ] || { echo "manifest unknown"; exit 1; }
             echo "0a1b2c3d4e5f: Pulling fs layer"; echo "1a1b2c3d4e5f: Already exists"; sleep "$(cat "$S/pull_takes" 2>/dev/null || echo 0)" ;;
  "image inspect"*) cat "$S/revision" ;;
  *"config --services") printf 'db\nreader\nbackend\nfrontend\ntts\n'; grep -qs '^COMPOSE_PROFILES=.*depth' "$3/.env" && printf 'depth\nexplainer\n' ;;
  *" build"*) echo "#5 [backend build 2/6] RUN npm ci"; sleep "$(cat "$S/build_takes" 2>/dev/null || echo 0.3)"
             [ ! -e "$S/build_fails" ] || { cat "$S/build_fails"; exit 1; } ;;
  *"logs"*) echo "backend-1  | Setup code: ABCD-2345" ;;
esac''',
    "sudo": r'''
case "$1" in -v) exit 0 ;; -n) shift; [ "$1" != -v ] || exit 0 ;; esac
if [ "$1 $2" = "-H -u" ]; then shift 3; [ ! -e "$S/member" ] || export FRESH=1; fi
exec "$@"''',
    "pacman": r'''echo "installing $*"; cp "$S/docker" "$B/docker"; touch "$S/compose"''',
    "systemctl": r'''[ "$1" = --user ] || { touch "$S/running"; exit; }
case "$2" in show-environment) [ ! -e "$S/no_user_services" ] ;; is-active) [ ! -e "$S/updater_fails" ] ;; esac''',
    "systemd-run": '[ ! -e "$S/stale_services" ]',
    "journalctl": "exit 0",
    "loginctl": r'''case "$*" in show-user*) echo no ;; --no-ask-password*) [ ! -e "$S/linger_denied" ] ;; esac''',
    "service": 'touch "$S/running"',
    "usermod": 'touch "$S/member"',
    "getent": "exit 0",
    "id": r'''case "$1" in -u) echo 1000 ;; -un) echo me ;; *) [ -e "$S/member" ] && echo "me docker" || echo me ;; esac''',
    "ss": r'''[ ! -e "$S/port_busy" ] || echo "LISTEN 0 1 127.0.0.1:8095 0.0.0.0:*"''',
}
READY = ("compose", "running", "access")


class Install(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.origin_dir = tempfile.TemporaryDirectory()
        cls.origin = Path(cls.origin_dir.name, "origin")
        cls.origin.mkdir()
        for name in ("install.sh", "compose.yaml", ".env.example"):
            shutil.copy(REPO / name, cls.origin / name)
        (cls.origin / "scripts").mkdir()
        shutil.copy(REPO / "scripts" / "updater.py", cls.origin / "scripts")
        for name in ("backend", "frontend", "reader", "tts", "depth", "explainer"):
            (cls.origin / name).mkdir()
            (cls.origin / name / "Dockerfile").write_text("FROM scratch\n")
        for command in (["init", "-q", "-b", "main"], ["add", "-f", "."], ["commit", "-qm", "one"]):
            subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", *command], cwd=cls.origin, check=True)

    @classmethod
    def tearDownClass(cls):
        cls.origin_dir.cleanup()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home, self.bin, self.state = Path(tmp.name, "home"), Path(tmp.name, "bin"), Path(tmp.name, "state")
        for folder in (self.home, self.bin, self.state):
            folder.mkdir()
        for name in REAL:
            if shutil.which(name):
                (self.bin / name).symlink_to(shutil.which(name))
        for name, body in FAKES.items():
            target = (self.state if name == "docker" else self.bin) / name
            target.write_text(f'#!{SHELL}\nS={self.state} B={self.bin}\necho "{name} $*" >> "$S/calls"\n{body}\n')
            target.chmod(0o755)
        self.app = self.home / "learning-with-ai"
        self.repo = str(self.origin)

    def given(self, *names, docker=True, **contents):
        if docker:
            shutil.copy(self.state / "docker", self.bin / "docker")
        for name in names:
            (self.state / name).touch()
        for name, text in contents.items():
            (self.state / name).write_text(str(text))

    def from_github(self, **contents):
        """Clones from a GitHub address (git is told to use the origin folder for it). Returns the commit."""
        self.repo = "https://github.com/Some-One/learning-with-ai.git"
        (self.home / ".gitconfig").write_text(f'[url "{self.origin}"]\n\tinsteadOf = {self.repo}\n')
        commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=self.origin, capture_output=True, text=True, check=True).stdout.strip()
        self.given(*READY, **{"revision": commit, **contents})
        return commit

    def calls(self):
        path = self.state / "calls"
        return path.read_text() if path.exists() else ""

    def env(self):
        return (self.app / ".env").read_text()

    def install(self, *options, keys=(), rich=True, expect=0, columns=80):
        """Runs the installer in a terminal. keys: (text to wait for, what to type), in order."""
        env = {"PATH": str(self.bin), "HOME": str(self.home), "TMPDIR": str(self.home), "TERM": "xterm-256color" if rich else "dumb", "LANG": "C.UTF-8"}
        pid, fd = pty.fork()
        if pid == 0:
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 40, columns, 0, 0))
            os.execve(SHELL, [SHELL, str(self.origin / "install.sh"), "--repo", self.repo, *options], env)
        out, seen, keys, end = "", 0, list(keys), time.time() + 60
        while time.time() < end:
            if select.select([fd], [], [], 0.1)[0]:
                try:
                    chunk = os.read(fd, 65536)
                except OSError:
                    break
                if not chunk:
                    break
                out += re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", chunk.decode(errors="replace"))
            while keys and keys[0][0] in out[seen:]:
                seen = out.index(keys[0][0], seen) + len(keys[0][0])
                time.sleep(0.15)
                os.write(fd, keys.pop(0)[1].encode())
        else:
            os.kill(pid, signal.SIGKILL)
        code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
        os.close(fd)
        self.assertEqual(code, expect, out)
        self.assertEqual(keys, [], "never asked:\n" + out)
        return out

    def test_a_computer_with_nothing_set_up(self):
        self.given(docker=False)
        out = self.install(keys=[("Install Docker now? [Y/n]", "\n"), ("Start it now", "\n"), ("docker group now? [Y/n]", "\n"),
                                 ("Install folder", "\n"), ("Enter goes on", "\x1b[B \n"), ("Install now?", "\n")])
        calls = self.calls()
        for command in ("pacman -S --needed --noconfirm docker docker-compose docker-buildx", "systemctl enable --now docker", "usermod -aG docker me"):
            self.assertIn(command, calls)
        self.assertIn("as powerful as administrator access", out)
        self.assertIn("ABCD-2345", out)
        self.assertIn("Restart this computer when it suits you", out)
        self.assertIn("\nCOMPOSE_PROFILES=tts,explainer\n", self.env())  # the second was turned off in the menu
        self.assertEqual((self.app / ".env").stat().st_mode & 0o777, 0o600)
        self.assertEqual([p.name for p in self.home.iterdir()], ["learning-with-ai"], "nothing is left behind")

    def test_saying_no_changes_nothing(self):
        self.given(docker=False)
        out = self.install(keys=[("Install Docker now?", "n\n")], expect=1)
        self.assertIn("It carries on from here", out)
        self.assertNotIn("pacman", self.calls())
        self.given(*READY)
        self.install(keys=[("Install folder", "\n"), ("Enter goes on", "\n"), ("Install now?", "n\n")])
        self.assertFalse(self.app.exists())

    def test_unattended_only_sets_up_docker_when_told_to(self):
        self.given(docker=False)
        self.install("--yes", rich=False, expect=1)
        self.assertNotIn("pacman", self.calls())
        self.install("--yes", "--setup-docker", "--all", rich=False)
        self.assertIn("\nCOMPOSE_PROFILES=tts,depth,explainer\n", self.env())

    def test_check_only_looks(self):
        self.given(docker=False)
        self.assertIn("1 thing(s) to fix", self.install("--check", expect=1))
        self.given(*READY)
        self.assertIn("is ready", self.install("--check"))
        self.assertNotRegex(self.calls(), "pacman|usermod|systemctl")
        self.assertFalse(self.app.exists())

    def test_a_login_older_than_the_docker_group(self):
        self.given("compose", "running", "member")
        out = self.install("--yes")
        self.assertIn("may use Docker", out)
        self.assertNotIn("usermod", self.calls())
        self.assertIn("ABCD-2345", out)

    def test_never_takes_over_a_running_app(self):
        self.given(*READY, "backend_up", home="/srv/other")
        out = self.install("--yes", "--dir", str(self.home / "second"))
        self.assertIn("already installed and running", out)
        self.assertNotRegex(self.calls(), " build\\n|up -d")
        self.assertFalse((self.home / "second").exists())

    def test_carries_on_after_a_failed_build(self):
        self.given(*READY, build_fails="write /layer: no space left on device\n")
        out = self.install(keys=[("Install folder", "\n"), ("Enter goes on", "a\n"), ("Install now?", "\n"), ("Try again?", "n\n")], expect=1)
        self.assertIn("disk is full", out)
        self.assertIn("docker builder prune", out)
        before = self.env()
        (self.state / "build_fails").unlink()
        out = self.install(keys=[("Install folder", "\n"), ("Install now?", "\n")])
        self.assertIn("Carrying on", out)
        self.assertEqual(self.env(), before)
        self.assertNotIn("\nCOMPOSE_PROFILES=", before)  # A turned them all off

    def test_downloads_the_parts_made_from_this_version(self):
        commit = self.from_github()
        out = self.install("--yes")
        calls = self.calls()
        for part in ("backend", "frontend", "reader"):
            image = f"ghcr.io/some-one/learning-with-ai-{part}:sha-{commit[:7]}"
            self.assertIn(f"docker pull {image}\n", calls)
            self.assertIn(f"docker tag {image} learning-with-ai-{part}:latest\n", calls)
        # Only what wasn't downloaded is built: here the extra.
        self.assertRegex(calls, r"compose --project-directory \S+ build tts\n")
        self.assertNotIn("learning-with-ai-depth", calls)  # an extra that is off
        self.assertIn("Downloading the app", out)
        self.assertIn("ABCD-2345", out)

    def test_extras_are_downloaded_too_but_never_the_voices(self):
        self.from_github()
        self.install("--yes", "--all")
        for part in ("depth", "explainer"):
            self.assertRegex(self.calls(), f"docker tag \\S+ learning-with-ai-{part}:latest")
        self.assertNotIn("learning-with-ai-tts", self.calls())
        self.assertRegex(self.calls(), r" build tts\n")

    def test_progress_is_what_docker_reports(self):
        self.from_github(pull_takes=2)
        out = self.install("--yes")
        # One of the first part's two layers is there: half of one of three parts.
        self.assertIn(" 16%", out)
        shares = [int(n) for n in re.findall(r"(\d+)%", out[out.index("Downloading the app"):out.index("Building the rest")])]
        self.assertEqual(shares, sorted(shares), "a bar never runs backwards")

    def test_a_narrow_window_has_no_frames_and_nothing_wraps(self):
        self.from_github()
        out = self.install(keys=[("Install folder", "\n"), ("Enter goes on", " \n"), ("Install now?", "\n")], columns=50)
        self.assertNotIn("╭", out)
        self.assertIn("\nCOMPOSE_PROFILES=depth,explainer\n", self.env())
        self.assertIn("ABCD-2345", out)
        self.install("--check")

    def test_cards_line_up(self):
        self.from_github()
        out = self.install(keys=[("Install folder", "\n"), ("Enter goes on", "\x1b[B \n"), ("Install now?", "\n")])
        framed = [line.strip("\r") for line in re.split("[\n\r]", out) if re.match("  [╭│├╰]", line)]
        self.assertGreater(len(framed), 20)
        for line in framed:
            if str(self.home) not in line:  # a long folder may run past the frame
                self.assertEqual(len(line), 64, line)
                self.assertIn(line[-1], "╮│┤╯")

    def test_builds_when_there_is_nothing_to_download(self):
        self.from_github()
        (self.state / "no_images").touch()
        out = self.install("--yes")
        self.assertIn("built here instead", out)
        self.assertNotIn("docker tag", self.calls())
        self.assertRegex(self.calls(), r" build\n")
        self.assertIn("ABCD-2345", out)

    def test_never_uses_an_image_of_another_version(self):
        self.from_github(revision="0" * 40)
        self.install("--yes")
        self.assertNotIn("docker tag", self.calls())
        self.assertRegex(self.calls(), r" build\n")

    def test_builds_a_part_that_was_changed_here(self):
        self.from_github()
        self.install("--yes", "--no-start")
        (self.app / "backend" / "Dockerfile").write_text("FROM mine\n")
        self.install("--yes")
        self.assertNotIn("learning-with-ai-backend", self.calls())
        self.assertIn("learning-with-ai-frontend:latest", self.calls())
        self.assertRegex(self.calls(), r" build backend tts\n")

    def test_build_option_and_other_places_never_download(self):
        self.from_github()
        self.install("--yes", "--build")
        self.assertNotIn("docker pull", self.calls())
        shutil.rmtree(self.app)
        self.repo = str(self.origin)
        self.install("--yes")
        self.assertNotIn("docker pull", self.calls())

    def test_data_without_its_settings(self):
        self.given(*READY, "volume")
        out = self.install("--yes", expect=1)
        self.assertIn("data from an earlier install", out)
        self.assertNotRegex(self.calls(), "volume rm| build\\n")

    def test_another_port(self):
        self.given(*READY, "port_busy")
        out = self.install(keys=[("Use port 8096", "\n"), ("Install folder", "\n"), ("Enter goes on", "\n"), ("Install now?", "\n")])
        self.assertIn("http://localhost:8096", out)
        self.assertIn("\nAPP_PORT=8096\n", self.env())

    def test_a_folder_with_other_things_in_it(self):
        self.given(*READY)
        self.app.mkdir()
        (self.app / "mine.txt").write_text("keep")
        out = self.install(keys=[("Install folder", "\n"), ("Install folder", f"{self.home}/studio\n"), ("Enter goes on", "\n"), ("Install now?", "\n")])
        self.assertIn("not empty", out)
        self.assertTrue((self.home / "studio" / ".env").exists())
        self.assertEqual([p.name for p in self.app.iterdir()], ["mine.txt"])

    # "Update now": python3 is only there for these tests, so the others are never asked about it.
    def can_update(self, *names, **contents):
        if not Path("/run/systemd/system").is_dir():
            self.skipTest("needs a computer that runs systemd")
        (self.bin / "python3").symlink_to(shutil.which("python3"))
        self.given(*READY, *names, **contents)
        self.unit = self.home / ".config/systemd/user/lwa-updater.service"
        self.token_file = self.home / ".config/learning-with-ai/updater.env"

    def test_update_now_is_set_up_when_you_say_yes(self):
        self.can_update()
        out = self.install(keys=[("Install folder", "\n"), ("Enter goes on", "\n"), ("Set it up?", "\n"), ("Install now?", "\n")])
        self.assertIn("Update now is ready", out)
        token = re.fullmatch(r"UPDATE_WEBHOOK_TOKEN=([0-9a-f]{64})\n", self.token_file.read_text()).group(1)
        self.assertEqual(self.token_file.stat().st_mode & 0o777, 0o600)
        self.assertIn(f"\nUPDATE_WEBHOOK_URL=http://127.0.0.1:9099/update\nUPDATE_WEBHOOK_TOKEN={token}\n", self.env())
        self.assertEqual((self.app / ".env").stat().st_mode & 0o777, 0o600)
        unit = self.unit.read_text()
        self.assertIn("UPDATER_BIND=127.0.0.1 UPDATER_PORT=9099\n", unit)  # never every network
        self.assertIn(f'"{self.app}/scripts/updater.py"\n', unit)
        self.assertNotIn(token, unit + out + self.calls())
        calls = self.calls()
        self.assertLess(calls.index("systemctl --user restart lwa-updater.service"), calls.index(" up -d"), "the app starts with its settings")
        self.assertIn("loginctl --no-ask-password enable-linger", calls)
        self.assertNotIn("sudo loginctl", calls)
        before = self.env()
        self.install("--yes", "--updater")  # carrying on later: not set up twice
        self.assertEqual(self.env(), before)

    def test_update_now_stays_off_unless_chosen(self):
        self.can_update()
        self.install("--yes", "--all")
        self.assertNotIn("\nUPDATE_WEBHOOK", self.env())
        shutil.rmtree(self.app)
        self.install(keys=[("Install folder", "\n"), ("Enter goes on", "\n"), ("Set it up?", "n\n"), ("Install now?", "\n")])
        shutil.rmtree(self.app)
        out = self.install("--no-updater", keys=[("Install folder", "\n"), ("Enter goes on", "\n"), ("Install now?", "\n")])
        self.assertNotIn("Set it up?", out)
        self.assertFalse(self.unit.exists())

    def test_update_now_unattended(self):
        self.can_update("linger_denied")
        self.install("--yes", "--updater", rich=False)
        self.assertIn("\nUPDATE_WEBHOOK_URL=", self.env())
        self.assertIn("sudo loginctl enable-linger me", self.calls())

    def test_update_now_where_it_cannot_work(self):
        self.can_update("no_user_services")
        out = self.install("--yes", "--updater")
        self.assertIn("can't be set up here", out)
        self.assertIn("ABCD-2345", out)
        self.assertNotIn("\nUPDATE_WEBHOOK", self.env())

    def test_update_now_that_does_not_start(self):
        self.can_update("updater_fails")
        out = self.install("--yes", "--updater")
        self.assertIn("the button is left off", out)
        self.assertIn("ABCD-2345", out)
        self.assertNotIn("\nUPDATE_WEBHOOK", self.env())
        self.assertIn("systemctl --user disable --now lwa-updater.service", self.calls())

    def test_update_now_of_another_copy_is_left_alone(self):
        self.can_update()
        self.unit.parent.mkdir(parents=True)
        self.unit.write_text("mine")
        self.assertIn("another copy", self.install("--yes", "--updater"))
        self.assertEqual(self.unit.read_text(), "mine")

    def test_update_now_says_what_is_still_in_the_way(self):
        self.can_update("stale_services")
        self.assertIn("after you restart this computer", self.install("--yes", "--updater"))
        shutil.rmtree(self.app)
        (self.state / "unreachable").touch()
        self.assertIn("ufw allow", self.install("--yes", "--updater"))

    def test_ctrl_c_in_a_build(self):
        self.given(*READY, build_takes="47.25")
        out = self.install("--tts", keys=[("Install folder", "\n"), ("Enter goes on", "\n"), ("Install now?", "\n"), ("backend build 2/6", "\x03")], expect=130)
        self.assertIn("Nothing is lost", out)
        time.sleep(0.3)
        self.assertNotIn("sleep 47.25", subprocess.run(["ps", "-A", "-o", "args="], capture_output=True, text=True).stdout.splitlines())


if __name__ == "__main__":
    unittest.main()
