#!/usr/bin/env python3
"""Tests scripts/updater.py with a stand-in update.sh and a throwaway git repository. Needs no Docker, never touches the app.
Run: python3 tests/update/updater.py"""
import grp, importlib.util, json, os, subprocess, sys, tempfile, time, unittest, urllib.error, urllib.request
from pathlib import Path
from unittest import mock

UPDATER = Path(__file__).resolve().parents[2] / "scripts" / "updater.py"
PORT = 9098
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("updater", UPDATER)
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)


def ask(path, method="GET", token="t0ken"):
    request = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", method=method, headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(request, timeout=5) as answer:
            return answer.status, json.load(answer)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


class Running(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.origin, self.src = Path(tmp.name, "origin"), Path(tmp.name, "src")
        git = ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]
        (self.origin / "scripts").mkdir(parents=True)
        script = self.origin / "scripts" / "update.sh"
        script.write_text('#!/bin/bash\n. "$(dirname "$0")/../../play.sh"\n')
        script.chmod(0o755)
        for command in (["init", "-q", "-b", "main"], ["add", "."], ["commit", "-qm", "one"]):
            subprocess.run([*git, *command], cwd=self.origin, check=True)
        subprocess.run(["git", "clone", "-q", self.origin, self.src], check=True)
        self.play = Path(tmp.name, "play.sh")
        env = {**os.environ, "UPDATE_WEBHOOK_TOKEN": "t0ken", "UPDATER_SRC_DIR": str(self.src), "UPDATER_APP_DIR": tmp.name, "UPDATER_BIND": "127.0.0.1", "UPDATER_PORT": str(PORT)}
        process = subprocess.Popen([sys.executable, str(UPDATER)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.addCleanup(process.wait)
        self.addCleanup(process.terminate)
        for _ in range(150):
            try:
                ask("/status")
                break
            except OSError:
                time.sleep(0.1)

    def finish(self, script):
        self.play.write_text(script)
        self.assertEqual(ask("/update", "POST")[0], 202)
        for _ in range(100):
            status = ask("/status")[1]
            if status["state"] != "running":
                return status
            time.sleep(0.1)
        self.fail("it never finished")

    def test_needs_the_token(self):
        self.assertEqual(ask("/update", "POST", "wrong")[0], 401)
        self.assertEqual(ask("/status", token="wrong")[0], 401)
        self.assertEqual(ask("/status")[1]["state"], "idle")

    def test_follows_an_update(self):
        self.play.write_text('echo "1. Checking the app"\necho "4. Building abc1234"\necho "Building backend..."\nsleep 1.5\necho "7. Checking the new version"\necho "Updated to abc1234. Kept."\n')
        self.assertEqual(ask("/update", "POST")[0], 202)
        self.assertEqual(ask("/update", "POST")[0], 409)
        time.sleep(1)
        status = ask("/status")[1]
        self.assertEqual((status["state"], status["step"], status["lines"][-1]), ("running", 4, "Building backend..."))
        time.sleep(1.5)
        status = ask("/status")[1]
        self.assertEqual((status["state"], status["updated"], status["problem"]), ("succeeded", True, ""))
        self.assertEqual([s["step"] for s in status["steps"]], [0, 1, 4, 7])

    def test_how_it_can_end(self):
        status = self.finish('echo "Already running this version. Nothing to do."\n')
        self.assertEqual((status["state"], status["updated"]), ("succeeded", False))
        status = self.finish('echo; echo "Stopped: the backup did not complete"; exit 1\n')
        self.assertEqual((status["state"], status["problem"], status["message"]), ("stopped", "backup_failed", "The backup did not complete"))
        status = self.finish('echo "The new version is not healthy: it did not answer. Switching back."; exit 2\n')
        self.assertEqual((status["state"], status["problem"]), ("rolled_back", "unhealthy"))
        self.assertEqual(self.finish("exit 3\n")["state"], "broken")

    def test_code_that_cannot_be_downloaded(self):
        subprocess.run(["git", "switch", "-qc", "mine"], cwd=self.src, check=True)
        status = self.finish('echo "must not run"\n')
        self.assertEqual((status["state"], status["problem"]), ("stopped", "local_changes"))
        self.assertNotIn("must not run", status["lines"])


class Problems(unittest.TestCase):
    def check(self, code, line, stale=False):
        with mock.patch.object(updater, "stale_docker_login", return_value=stale):
            self.assertEqual(updater.problem_of("stopped", ["1. Checking the app", line]), code)

    def test_each_is_recognised(self):
        not_allowed = "Stopped: the account you isn't allowed to use Docker (add it to the docker group, then restart the computer)"
        self.check("docker_permission", not_allowed)
        self.check("docker_stale_login", not_allowed, stale=True)
        self.check("docker_down", "Stopped: Docker isn't running (Cannot connect to the Docker daemon at unix:///var/run/docker.sock)")
        self.check("docker_missing", "Stopped: the docker command was not found")
        self.check("app_stopped", "Stopped: the app is not running there. Start it first: docker compose up -d")
        self.check("already_running", "Stopped: another update or rollback is already running for /app")
        self.check("disk_full", "write /layer.tar: no space left on device")
        self.check("local_changes", "error: Your local changes to the following files would be overwritten by merge:")
        self.check("github_unreachable", "fatal: unable to access 'https://github.com/x/y/': Could not resolve host: github.com")
        self.check("github_access", "git@github.com: Permission denied (publickey).")
        self.check("", "something new")

    def test_a_failed_download_in_a_build_is_a_build_problem(self):
        self.assertEqual(updater.problem_of("stopped", ["npm error connection refused", "Stopped: the new backend did not build"]), "build_failed")

    def test_a_login_older_than_the_docker_group(self):
        group = grp.struct_group(("docker", "x", 968, ["you"]))
        with mock.patch.object(updater.grp, "getgrnam", return_value=group), mock.patch.object(updater.getpass, "getuser", return_value="you"):
            with mock.patch.object(updater.os, "getgroups", return_value=[998, 1000]), mock.patch.object(updater.os, "getegid", return_value=1000):
                self.assertTrue(updater.stale_docker_login())
            with mock.patch.object(updater.os, "getgroups", return_value=[968, 1000]):
                self.assertFalse(updater.stale_docker_login())


if __name__ == "__main__":
    unittest.main()
