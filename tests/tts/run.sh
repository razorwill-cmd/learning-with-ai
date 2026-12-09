#!/usr/bin/env bash
# The Kokoro speech service (tts/), for real: the image builds; the container runs with no network at all (the model
# and voices are in the image), read-only, as a non-root user; it lists its 32 voices; a sentence becomes audio of a
# sensible length (unusual words too); the same sentence again comes from its cache; odd requests get an answer, not a dropped line; a
# full queue is refused; speech isn't made for someone who has given up; a cache it can't write to still answers.
# Image: $IMAGE (default: built here as lwa-tts-test). GPU=1: the image is the graphics-card build
# (DEVICE=cuda): it is given the NVIDIA card (CDI) and must use it, and speak at least 3× faster than heard.
# The service has no Python: requests come from a helper container sharing its network (loopback only). The audio
# is MP3 at a constant 64 kbit/s, so its length in seconds is its size in bytes ÷ 8000.
cd "$(dirname "$0")/../.." || exit 1
IMAGE=${IMAGE:-lwa-tts-test}
[ "$IMAGE" = lwa-tts-test ] && { docker build -q -t lwa-tts-test tts >/dev/null || { echo "FAIL the image builds"; exit 1; }; echo "PASS the image builds"; }
NAME=lwa-tts-check-$$
trap 'docker rm -f "$NAME" "$NAME-ro" >/dev/null 2>&1' EXIT
HELPER=python:3.12-slim
docker image inspect "$HELPER" >/dev/null 2>&1 || docker pull -q "$HELPER" >/dev/null
askin() { local n=$1; shift; docker run --rm -i --network "container:$n" "$HELPER" python -c "$@"; }
start() { # name, extra docker options...
  local n=$1; shift
  docker run -d --name "$n" --network none --read-only --tmpfs /tmp --init --cap-drop ALL --security-opt no-new-privileges "$@" "$IMAGE" >/dev/null || return 1
  for _ in $(seq 90); do askin "$n" 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8880/health", timeout=2)' 2>/dev/null && return 0; sleep 1; done
  return 1
}
CARD=(); [ "${GPU:-}" = 1 ] && CARD=(--device nvidia.com/gpu=all)
start "$NAME" "${CARD[@]}" --tmpfs /cache:uid=10001 -e TTS_QUEUE=1 || { echo "FAIL it starts"; docker logs "$NAME" 2>&1 | tail -5; exit 1; }
ask() { askin "$NAME" "$@"; } # asked from beside the container, on its own loopback: it has no other network
bad=0
ck() { if [ "$2" = ok ]; then echo "PASS $1"; else echo "FAIL $1 ${3:-}"; bad=$((bad + 1)); fi; }
ck 'it answers with no network, read-only' ok
WANT=cpu; [ "${GPU:-}" = 1 ] && WANT=cuda
ck "it speaks on the $WANT" "$(ask 'import json, sys, urllib.request; d = json.load(urllib.request.urlopen("http://127.0.0.1:8880/health")).get("device"); print("ok" if d == sys.argv[1] else d)' "$WANT")"
ck 'it runs as a non-root user' "$(docker exec "$NAME" id -u | grep -qv '^0$' && echo ok)"
ck '32 voices, Heart first' "$(ask 'import json, urllib.request; v = json.load(urllib.request.urlopen("http://127.0.0.1:8880/voices"))["voices"]; print("ok" if len(v) == 32 and v[0]["id"] == "af_heart" and len({x["id"] for x in v}) == 32 else [x["id"] for x in v])')"
SPEAK='
import json, sys, time, urllib.request
req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": "Spaced practice beats cramming: you remember more, for longer.", "voice": sys.argv[1]}).encode(), headers={"Content-Type": "application/json"})
t = time.time(); r = urllib.request.urlopen(req, timeout=120); data = r.read()
print(r.headers["Content-Type"], r.headers["X-Cache"], len(data), round(time.time() - t, 2))'
first=$(ask "$SPEAK" af_heart 2>&1 | tail -1); again=$(ask "$SPEAK" af_heart 2>&1 | tail -1); uk=$(ask "$SPEAK" bm_george 2>&1 | tail -1)
echo "    first: $first | again: $again | British: $uk"
read -r mime cache bytes _ <<<"$first"
ck 'a sentence becomes audio' "$([[ "$mime" == audio/* && "$cache" == miss && "$bytes" -gt 8000 ]] && echo ok)" "$first"
ck 'the same sentence again comes from the cache' "$([[ "$(cut -d' ' -f2 <<<"$again")" == hit ]] && echo ok)" "$again"
ck 'a British voice works too' "$([[ "$(cut -d' ' -f1 <<<"$uk")" == audio/* ]] && echo ok)" "$uk"
# Words outside misaki's dictionary are read by espeak-ng, whose data must be in the image (not left at the build's path).
odd=$(ask '
import json, urllib.request
req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": "Kubernetes copied Ozymandias.", "voice": "bf_emma"}).encode(), headers={"Content-Type": "application/json"})
print(round(len(urllib.request.urlopen(req, timeout=120).read()) / 8000, 2))' 2>&1 | tail -1)
ck 'words outside the dictionary are spoken' "$(python3 -c "import sys; print('ok' if float(sys.argv[1]) >= 1.2 else 'no')" "$odd" 2>/dev/null)" "$odd s"
if [ "${GPU:-}" = 1 ]; then
  pace=$(ask '
import json, time, urllib.request
t = "We forget most of a list within a day, unless we come back to it. The forgetting curve shows how memory fades: steeply at first, then more slowly. Each time you review at the right moment, the curve flattens."
req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": t, "voice": "af_bella"}).encode(), headers={"Content-Type": "application/json"})
s = time.time(); data = urllib.request.urlopen(req, timeout=120).read(); took = time.time() - s
print(round(len(data) / 8000 / took, 1))' 2>&1 | tail -1)
  echo "    on the card: ${pace}x as fast as heard"
  ck 'on the card it speaks at least 3× faster than heard' "$(python3 -c "import sys; print('ok' if float(sys.argv[1]) >= 3 else 'no')" "$pace" 2>/dev/null)" "$pace"
fi
ck 'every voice speaks' "$(ask '
import json, urllib.request
bad = []
for v in json.load(urllib.request.urlopen("http://127.0.0.1:8880/voices"))["voices"]:
    req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": "Hello, I can read your lessons.", "voice": v["id"]}).encode(), headers={"Content-Type": "application/json"})
    secs = len(urllib.request.urlopen(req, timeout=120).read()) / 8000
    if secs < 0.8: bad.append((v["id"], secs))
print("ok" if not bad else bad)' 2>&1 | tail -1)"
# Edge texts: 500 characters of digits (more phonemes than the model takes at once: it is spoken in pieces) and
# punctuation alone (nothing to say: a fifth of a second of silence, not an error).
ck 'a long run of numbers is spoken, and punctuation alone is a short silence' "$(ask '
import json, urllib.request
def secs(text):
    req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": text, "voice": "af_heart"}).encode(), headers={"Content-Type": "application/json"})
    return len(urllib.request.urlopen(req, timeout=300).read()) / 8000
n, p = secs(("98765 4321 " * 46)[:500]), secs("!!! ... ??? -- ;;")
print("ok" if n > 20 and p < 0.5 else (n, p))' 2>&1 | tail -1)"
# Odd requests: each gets a 400, not a dropped connection.
ck 'odd requests are answered with 400' "$(ask '
import json, socket, urllib.request, urllib.error
def post(body, headers=None):
    try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8880/speak", data=body, headers=headers or {"Content-Type": "application/json"}), timeout=30); return 200
    except urllib.error.HTTPError as e: return e.code
def raw(length):
    s = socket.create_connection(("127.0.0.1", 8880), timeout=10)
    s.sendall(b"POST /speak HTTP/1.1\r\nHost: x\r\nContent-Length: " + length + b"\r\n\r\n{}")
    data = s.recv(100); s.close(); return data[9:12]
got = [post(json.dumps({"text": "x", "voice": "nope"}).encode()), post(json.dumps({"text": "x" * 501, "voice": "af_heart"}).encode()),
       post(b"[1, 2]"), post(b"not json"), raw(b"abc"), raw(b"-5")]
print("ok" if got == [400, 400, 400, 400, b"400", b"400"] else got)')"
# One speaking (a long passage), one waiting whose asker gives up, one more: the queue (TTS_QUEUE=1 here) is full,
# so the last is refused at once; the one given up on is never made.
ck 'a full queue is refused, and given-up speech is not made' "$(ask '
import json, threading, time, urllib.request, urllib.error
def post(text, timeout=180):
    req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": text, "voice": "af_heart"}).encode(), headers={"Content-Type": "application/json"})
    try: r = urllib.request.urlopen(req, timeout=timeout); r.read(); return r.status, r.headers.get("X-Cache")
    except urllib.error.HTTPError as e: return e.code, None
    except Exception as e: return type(e).__name__, None
res = {}
# (480 characters: long enough to keep even a graphics card busy for a second or two.)
a = threading.Thread(target=lambda: res.__setitem__("a", post("A long passage keeps the voice busy for a good while, sentence after sentence. " * 6))); a.start(); time.sleep(0.3)
b = threading.Thread(target=lambda: res.__setitem__("b", post("Nobody waits for this one.", timeout=0.8))); b.start(); time.sleep(0.2)
res["c"] = post("The queue is full for this one.", timeout=10)
a.join(); b.join(); time.sleep(0.5)
res["again"] = post("Nobody waits for this one.")
print("ok" if res["c"][0] == 503 and res["a"][0] == 200 and res["again"][1] == "miss" else res)')"
# A cache it can't write to (here: root-owned, read-only): speech is still made and returned, every time.
start "$NAME-ro" --tmpfs /cache:mode=0555 || { echo "FAIL it starts with a read-only cache"; exit 1; }
ro=$(askin "$NAME-ro" "$SPEAK" af_heart 2>&1 | tail -1); ro2=$(askin "$NAME-ro" "$SPEAK" af_heart 2>&1 | tail -1)
ck 'a cache it cannot write still answers' "$([[ "$ro" == audio/*' miss '* && "$ro2" == audio/*' miss '* ]] && echo ok)" "$ro | $ro2"
echo "TTS FAILED $bad"; exit $((bad > 0))
