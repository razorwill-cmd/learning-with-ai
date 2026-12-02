#!/usr/bin/env bash
# The Kokoro speech service (tts/), for real: the image builds; the container runs with no network at all (the model
# and voices are in the image) and as a non-root user; it lists its six voices; a sentence becomes audio of a
# sensible length; the same sentence again comes from its cache. Image: $IMAGE (default: built here as lwa-tts-test).
cd "$(dirname "$0")/../.." || exit 1
IMAGE=${IMAGE:-lwa-tts-test}
[ "$IMAGE" = lwa-tts-test ] && { docker build -q -t lwa-tts-test tts >/dev/null || { echo "FAIL the image builds"; exit 1; }; echo "PASS the image builds"; }
NAME=lwa-tts-check-$$
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT
docker run -d --name "$NAME" --network none --tmpfs /cache:uid=10001 "$IMAGE" >/dev/null || { echo "FAIL it starts"; exit 1; }
# Asked from inside the container (it has no network): Python's own HTTP client.
ask() { docker exec -i "$NAME" python -c "$@"; }
for _ in $(seq 90); do ask 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8880/health", timeout=2)' 2>/dev/null && break; sleep 1; done
bad=0
ck() { if [ "$2" = ok ]; then echo "PASS $1"; else echo "FAIL $1 ${3:-}"; bad=$((bad + 1)); fi; }
ck 'it answers with no network' "$(ask 'import urllib.request; print("ok" if urllib.request.urlopen("http://127.0.0.1:8880/health").status == 200 else "no")' 2>&1)"
ck 'it runs as a non-root user' "$(docker exec "$NAME" id -u | grep -qv '^0$' && echo ok)"
ck 'six voices' "$(ask 'import json, urllib.request; v = json.load(urllib.request.urlopen("http://127.0.0.1:8880/voices"))["voices"]; print("ok" if len(v) == 6 and v[0]["id"] == "af_heart" else v)')"
SPEAK='
import io, json, sys, time, urllib.request
req = urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": "Spaced practice beats cramming: you remember more, for longer.", "voice": sys.argv[1]}).encode(), headers={"Content-Type": "application/json"})
t = time.time(); r = urllib.request.urlopen(req, timeout=120); data = r.read()
print(r.headers["Content-Type"], r.headers["X-Cache"], len(data), round(time.time() - t, 2))'
first=$(ask "$SPEAK" af_heart 2>&1 | tail -1); again=$(ask "$SPEAK" af_heart 2>&1 | tail -1); uk=$(ask "$SPEAK" bm_george 2>&1 | tail -1)
echo "    first: $first | again: $again | British: $uk"
read -r mime cache bytes secs <<<"$first"
ck 'a sentence becomes audio' "$([[ "$mime" == audio/* && "$cache" == miss && "$bytes" -gt 8000 ]] && echo ok)" "$first"
ck 'the same sentence again comes from the cache' "$([[ "$(cut -d' ' -f2 <<<"$again")" == hit ]] && echo ok)" "$again"
ck 'a British voice works too' "$([[ "$(cut -d' ' -f1 <<<"$uk")" == audio/* ]] && echo ok)" "$uk"
ck 'an unknown voice is refused' "$(ask 'import json, urllib.request, urllib.error
try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8880/speak", data=json.dumps({"text": "x", "voice": "nope"}).encode())); print("no")
except urllib.error.HTTPError as e: print("ok" if e.code == 400 else e.code)')"
echo "TTS FAILED $bad"; exit $((bad > 0))
