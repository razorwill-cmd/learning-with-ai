#!/usr/bin/env bash
# The file reader service (reader/), for real: the image builds; the container runs with no network at all, read-only,
# as a non-root user, under the memory limit compose gives it; each endpoint reads a real file; hostile files get
# their exact messages (a zip bomb, too many pages, an encrypted PDF, garbage, a cut-short body, no Content-Length);
# a full line is refused at once while /health still answers; and nothing from the files reaches the logs.
# Image: $IMAGE (default: built here as lwa-reader-test). Files: $LWA_READER_CORPUS (default: the test cache; see
# reader/tests/corpus/SOURCES.md). Requests come from a helper container sharing the service's network (loopback).
cd "$(dirname "$0")/../.." || exit 1
IMAGE=${IMAGE:-lwa-reader-test}
CORPUS=${LWA_READER_CORPUS:-$HOME/.cache/learning-with-ai-tests/reader-corpus}
[ -f "$CORPUS/gen-pages-1001.pdf" ] || { echo "FAIL the test files are in $CORPUS"; exit 1; }
[ "$IMAGE" = lwa-reader-test ] && { docker build -q -t lwa-reader-test reader >/dev/null || { echo "FAIL the image builds"; exit 1; }; echo "PASS the image builds"; }
NAME=lwa-reader-check-$$
WORK=$(mktemp -d)
trap 'docker rm -f "$NAME" "$NAME-q" >/dev/null 2>&1; rm -rf "$WORK"' EXIT
python3 tests/reader/slow-pdf.py "$WORK/slow.pdf"
python3 tests/reader/slow-pdf.py "$WORK/pages-5001.pdf" 5001
python3 tests/reader/big-pdf.py "$WORK/big.pdf"
cp reader/tests/small-scan.pdf "$WORK/"
chmod -R a+rX "$WORK"
HELPER=python:3.12-slim
docker image inspect "$HELPER" >/dev/null 2>&1 || docker pull -q "$HELPER" >/dev/null
askin() { local n=$1; shift; docker run --rm -i --network "container:$n" -v "$CORPUS:/c:ro" -v "$WORK:/w:ro" "$HELPER" python -c "$@"; }
start() { # name, extra docker options...
  local n=$1; shift
  docker run -d --name "$n" --network none --read-only --init --cap-drop ALL --security-opt no-new-privileges --memory 1536m "$@" "$IMAGE" >/dev/null || return 1
  for _ in $(seq 30); do askin "$n" 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8882/health", timeout=2)' 2>/dev/null && return 0; sleep 1; done
  return 1
}
start "$NAME" || { echo "FAIL it starts"; docker logs "$NAME" 2>&1 | tail -5; exit 1; }
ask() { askin "$NAME" "$@"; }
bad=0
ck() { if [ "$2" = ok ]; then echo "PASS $1"; else echo "FAIL $1 ${3:-}"; bad=$((bad + 1)); fi; }
ck 'it answers with no network, read-only' ok
ck 'it runs as a non-root user' "$(docker exec "$NAME" id -u | grep -qv '^0$' && echo ok)"
ck 'it says it is ready' "$(docker logs "$NAME" 2>&1 | grep -q '^Reader ready on 8882 (pdf, docx, zip, ocr; 2 at once, 8 may wait)$' && echo ok)"
# A helper for every request: post(path, body) → (status, body bytes); raw(bytes) → status line of a hand-made request.
LIB='
import io, json, socket, urllib.request, urllib.error, zipfile
def post(path, body, timeout=60):
    try:
        r = urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8882" + path, data=body), timeout=timeout)
        return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
def msg(path, body):
    code, data = post(path, body)
    try: return code, json.loads(data).get("message")
    except Exception: return code, data[:60]
def raw(data, half_close=False):
    s = socket.create_connection(("127.0.0.1", 8882), timeout=10); s.sendall(data)
    if half_close: s.shutdown(socket.SHUT_WR)
    got = b""
    while True:
        b = s.recv(4096)
        if not b: break
        got += b
    s.close(); return got[9:12], got.split(b"\r\n\r\n", 1)[-1]
def frame(data):
    head, rest = data.split(b"\n", 1)
    files = json.loads(head)["files"]; out = {}
    for f in files: out[f["path"]], rest = rest[:f["size"]], rest[f["size"]:]
    assert rest == b""; return out
def zipped(entries):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in entries: z.writestr(name, data)
    return b.getvalue()
'
ck 'a PDF becomes its pages of text' "$(ask "$LIB"'
code, data = post("/pdf", open("/c/irs-fw4.pdf", "rb").read())
pages = json.loads(data)["pages"]
print("ok" if code == 200 and len(pages) == 5 and "Withholding" in pages[0] else (code, len(pages)))')"
ck 'a Word file becomes its text' "$(ask "$LIB"'
code, data = post("/docx", open("/c/gen-docx-table.docx", "rb").read())
print("ok" if code == 200 and len(json.loads(data)["text"]) > 50 else (code, data[:80]))')"
ck 'a SCORM package becomes its files' "$(ask "$LIB"'
code, data = post("/zip", zipped([("imsmanifest.xml", b"<manifest/>"), ("a/index.html", b"<p>hi</p>"), ("../evil.txt", b"x")]))
files = frame(data)
print("ok" if code == 200 and files == {"imsmanifest.xml": b"<manifest/>", "a/index.html": b"<p>hi</p>"} else (code, data[:120]))')"
ck 'hostile files get their exact messages' "$(ask "$LIB"'
bomb = zipped([("imsmanifest.xml", b"<manifest/>"), ("big.bin", b"\0" * (61 * 1024 * 1024))])
got = {
  "bomb": msg("/zip", bomb),
  "pages": msg("/pdf", open("/w/pages-5001.pdf", "rb").read()),
  "locked": msg("/pdf", open("/c/gen-encrypted.pdf", "rb").read()),
  "junk pdf": msg("/pdf", b"%PDF-1.4 not really" * 50),
  "junk docx": msg("/docx", b"PK\3\4 not really"),
  "junk zip": msg("/zip", b"not a zip at all"),
  "nowhere": msg("/nope", b""),
}
want = {
  "bomb": (413, "Extracted SCORM package exceeds 60 MB limit."),
  "pages": (400, "That PDF has too many pages (limit is 5000)."),
  "locked": (400, "That PDF could not be read. It may be protected or damaged."),
  "junk pdf": (400, "That PDF could not be read. It may be protected or damaged."),
  "junk docx": (400, "That Word file could not be read."),
  "junk zip": (400, "Invalid ZIP file (missing directory header)."),
  "nowhere": (404, "Not found."),
}
print("ok" if got == want else {k: v for k, v in got.items() if v != want[k]})')"
ck 'odd requests are answered, not dropped' "$(ask "$LIB"'
got = [raw(b"POST /pdf HTTP/1.1\r\nHost: x\r\n\r\n%PDF"), raw(b"POST /pdf HTTP/1.1\r\nContent-Length: 100\r\n\r\n%PDF-1.4", half_close=True),
       raw(b"POST /pdf HTTP/1.1\r\nContent-Length: 100000001\r\n\r\n")]
want = [(b"400", b"{\"message\":\"Send a Content-Length.\"}"), (b"400", b"{\"message\":\"Bad request.\"}"), (b"413", b"{\"message\":\"Too long.\"}")]
print("ok" if got == want else got)')"
ck 'a 95 MB book of 5,000 pages is read whole' "$(ask "$LIB"'
code, data = post("/pdf", open("/w/big.pdf", "rb").read(), timeout=290)
pages = json.loads(data).get("pages", []); print("ok" if code == 200 and len(pages) == 5000 and "Page 5000" in pages[-1] else (code, len(pages)))')"
ck 'a scanned page is found, and read' "$(ask "$LIB"'
scan = open("/w/small-scan.pdf", "rb").read()
found = json.loads(post("/pdf", scan)[1])["scanned"]
code, data = post("/ocr", json.dumps({"pages": found, "lang": "eng"}).encode() + b"\n" + scan)
lines = [json.loads(l) for l in data.splitlines()]
print("ok" if found == [1] and code == 200 and "photosynthesis" in lines[0]["text"] and lines[-1] == {"done": True} else (found, code, data[:200]))')"
ck 'every language it says it has is there' "$(ask "$LIB"'
scan = open("/w/small-scan.pdf", "rb").read()
got = {l: b"photos" in post("/ocr", json.dumps({"pages": [1], "lang": l}).encode() + b"\n" + scan)[1].lower() for l in ("eng", "spa", "fra", "deu", "ita", "por")}
print("ok" if all(got.values()) else got)')"
ck 'it still answers after all that' "$(ask 'import urllib.request; print("ok" if urllib.request.urlopen("http://127.0.0.1:8882/health").read() == b"{\"ok\":true}" else "no")')"
# One reading (1000 dense pages), one waiting, one more: the line (1 at once, 1 waiting) is full, so the last is
# refused at once; /health answers throughout.
start "$NAME-q" -e READER_JOBS=1 -e READER_QUEUE=1 || { echo "FAIL it starts with a short line"; exit 1; }
ck 'a full line is refused at once, and /health still answers' "$(askin "$NAME-q" "$LIB"'
import threading, time
res = {}
slow = open("/w/slow.pdf", "rb").read(); small = open("/c/gen-slides.pdf", "rb").read()
def go(key, body): t = time.time(); code, data = post("/pdf", body); res[key] = (code, round(time.time() - t, 1), len(json.loads(data).get("pages", [])) if code == 200 else json.loads(data)["message"])
a = threading.Thread(target=go, args=("a", slow)); a.start(); time.sleep(0.5)
b = threading.Thread(target=go, args=("b", small)); b.start(); time.sleep(0.3)
t = time.time(); go("c", small); c_took = time.time() - t
t = time.time(); health = urllib.request.urlopen("http://127.0.0.1:8882/health", timeout=5).status; h_took = time.time() - t
a.join(); b.join()
ok = res["c"][0] == 503 and res["c"][2] == "Busy: try again in a moment." and c_took < 1 and health == 200 and h_took < 1 \
     and res["a"][0] == 200 and res["a"][2] == 1000 and res["a"][1] > 1.5 and res["b"][0] in (200, 503)
print("ok" if ok else (res, round(c_took, 2), health, round(h_took, 2)))')"
echo "    slow read alone: $(askin "$NAME-q" "$LIB"'
import time; t = time.time(); code, data = post("/pdf", open("/w/slow.pdf", "rb").read()); print(code, round(time.time() - t, 1), "s")')"
# Forty 24 MB uploads at once while the line is full: refused without being read into memory, and the reader
# stays small (it used to read each whole body first, on a thread per connection).
askin "$NAME-q" "$LIB"'
import socket, threading, time
body = b"PK" + bytes(24 * 1024 * 1024 - 2)
slow = open("/w/slow.pdf", "rb").read()
threading.Thread(target=post, args=("/pdf", slow)).start(); time.sleep(0.3)
threading.Thread(target=post, args=("/pdf", slow)).start(); time.sleep(0.3)
codes = []
def big():
    try:
        s = socket.create_connection(("127.0.0.1", 8882), timeout=30)
        s.sendall(b"POST /zip HTTP/1.1\r\nContent-Length: %d\r\n\r\n" % len(body)); s.sendall(body)
        codes.append(s.recv(12)[9:12]); s.close()
    except Exception as e: codes.append(type(e).__name__)
ts = [threading.Thread(target=big) for _ in range(40)]
[t.start() for t in ts]; time.sleep(1.5)
print("MEASURE", flush=True); time.sleep(1)
[t.join() for t in ts]
print(sorted(set(map(str, codes))))' > "$WORK/flood.out" 2>&1 &
fp=$!
wait "$fp"
peak=$(( $(docker exec "$NAME-q" cat /sys/fs/cgroup/memory.peak) / 1048576 ))
echo "    the reader's peak memory: $peak MB; answers: $(tail -1 "$WORK/flood.out")"
ck 'a flood of large uploads is refused without filling memory' "$([ "$peak" -lt 400 ] && echo ok)" "($peak MB)"
logs=$(docker logs "$NAME" 2>&1; docker logs "$NAME-q" 2>&1)
ck 'no file contents reach the logs' "$(grep -qiE 'Withholding|Spaced practice|evil|manifest|<p>' <<<"$logs" && echo leaked || echo ok)"
echo "    logs: $(tr '\n' '|' <<<"$logs")"
echo "READER FAILED $bad"; exit $((bad > 0))
