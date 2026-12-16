#!/usr/bin/env sh
# Checks the .env that install.sh writes for each choice of optional extras.
# Runs install.sh with --no-start against this checkout (its current commit), so nothing is built or started.
# Usage: tests/install.sh
set -eu

repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/lwa-install-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
fails=0

# install.sh clones a repository; point it at this checkout's current commit.
git -C "$repo" worktree add -q --detach "$work/src" HEAD
trap 'git -C "$repo" worktree remove --force "$work/src" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
cp "$repo/install.sh" "$work/src/install.sh" # test the installer as it is now, even before it's committed

run() { # name, then install.sh options
  name=$1
  shift
  sh "$work/src/install.sh" --yes --no-start --repo "$work/src" --dir "$work/$name" "$@" >"$work/$name.log" 2>&1 </dev/null \
    || { echo "FAIL $name: install.sh exited with an error"; cat "$work/$name.log"; fails=$((fails + 1)); return 1; }
}

expect() { # name, grep pattern, description
  if grep -Eq "$2" "$work/$1/.env"; then echo "ok   $1: $3"; else echo "FAIL $1: $3"; fails=$((fails + 1)); fi
}

refuse() { # name, grep pattern, description
  if grep -Eq "$2" "$work/$1/.env"; then echo "FAIL $1: $3"; fails=$((fails + 1)); else echo "ok   $1: $3"; fi
}

if run plain; then
  refuse plain '^COMPOSE_PROFILES=' 'no extras: no profiles'
  refuse plain '^(TTS|DEPTH|EXPLAINER)_URL=' 'no extras: no service URLs'
  expect plain '^DB_PASSWORD=[0-9a-f]{64}$' 'database password generated'
  expect plain '^JWT_SECRET=[0-9a-f]{64}$' 'sign-in secret generated'
fi

if run all --all; then
  expect all '^COMPOSE_PROFILES=tts,depth,explainer$' '--all turns on every profile'
  expect all '^TTS_URL=http://tts:8880$' '--all sets the voices URL'
  expect all '^DEPTH_URL=http://depth:8881$' '--all sets the depth URL'
  expect all '^EXPLAINER_URL=http://explainer:8882$' '--all sets the explainer URL'
fi

if run some --depth --explainer; then
  expect some '^COMPOSE_PROFILES=depth,explainer$' 'only the chosen profiles'
  refuse some '^TTS_URL=' 'voices stay off'
  expect some '^EXPLAINER_URL=http://explainer:8882$' 'explainer URL set'
fi

if run allbut --all --no-tts; then
  expect allbut '^COMPOSE_PROFILES=depth,explainer$' '--all --no-tts leaves voices out'
fi

if run voices --tts; then
  expect voices '^COMPOSE_PROFILES=tts$' '--tts alone still works'
  expect voices '^TTS_URL=http://tts:8880$' '--tts sets the voices URL'
fi

# The questions, answered through a pseudo-terminal (install.sh reads /dev/tty).
asked() { # name, answers (one per line), then install.sh options
  name=$1
  answers=$2
  shift 2
  TERM=dumb python3 -I - "$answers" sh "$work/src/install.sh" --no-start --repo "$work/src" --dir "$work/$name" "$@" >"$work/$name.log" 2>&1 <<'PYEOF' \
    || { echo "FAIL $name: install.sh exited with an error"; cat "$work/$name.log"; fails=$((fails + 1)); return 1; }
import os, pty, select, signal, sys, time
answers, cmd = sys.argv[1], sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(cmd[0], cmd)
out, queue, deadline = b"", answers.split("\n"), time.time() + 60
while True:
    if time.time() > deadline or not select.select([fd], [], [], max(0.0, deadline - time.time()))[0]:
        os.kill(pid, signal.SIGKILL)  # waiting on a question nobody answers
        out += b"\n[test: no answer left for the question above]\n"
        break
    try:
        chunk = os.read(fd, 4096)
    except OSError:
        break
    if not chunk:
        break
    out += chunk
    if chunk.rstrip().endswith((b"]:",)):  # once the answers run out, Enter takes the default
        time.sleep(0.05)
        os.write(fd, ((queue.pop(0) if queue else "") + "\n").encode())
sys.stdout.write(out.decode(errors="replace"))
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
PYEOF
}

if asked yesall ''; then
  expect yesall '^COMPOSE_PROFILES=tts,depth,explainer$' 'pressing Enter turns on every extra'
fi

if asked picked "$(printf 'n\ny\nn\ny')"; then
  expect picked '^COMPOSE_PROFILES=tts,explainer$' 'saying no, then choosing one by one'
  refuse picked '^DEPTH_URL=' 'the declined extra stays off'
fi

if asked flagged "$(printf 'n\nn\nn')" --depth; then
  expect flagged '^COMPOSE_PROFILES=depth$' 'an extra named by option is not asked about again'
  if grep -q 'Depth Explorer for lesson pictures?' "$work/flagged.log"; then echo "FAIL flagged: asked about depth anyway"; fails=$((fails + 1)); else echo "ok   flagged: depth was not asked about"; fi
fi

perm=$(stat -c %a "$work/plain/.env" 2>/dev/null || stat -f %Lp "$work/plain/.env")
if [ "$perm" = 600 ]; then echo "ok   plain: .env is private (600)"; else echo "FAIL plain: .env permissions are $perm"; fails=$((fails + 1)); fi

if [ "$fails" -ne 0 ]; then
  echo "$fails install check(s) failed."
  exit 1
fi
echo "All install checks passed."
