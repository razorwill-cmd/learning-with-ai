"""Print a page's DOM once it finishes loading, over the DevTools protocol.

Stand-in for `--dump-dom`, which hangs in some Chromium builds (Brave).
Usage: python3 -I dump.py BROWSER URL [--window-size=W,H]
Stdlib only: a minimal WebSocket client for one DevTools connection.
"""
import base64, json, os, shutil, signal, socket, struct, subprocess, sys, tempfile, time, urllib.request

def ws_connect(url):
    host, path = url[len('ws://'):].split('/', 1)
    h, p = host.split(':')
    s = socket.create_connection((h, int(p)))
    key = base64.b64encode(os.urandom(16)).decode()
    s.sendall(f'GET /{path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
              f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n'.encode())
    buf = b''
    while b'\r\n\r\n' not in buf:
        buf += s.recv(4096)
    if b' 101 ' not in buf.split(b'\r\n')[0]:
        raise RuntimeError('websocket upgrade failed')
    return s, buf.split(b'\r\n\r\n', 1)[1]

def ws_send(s, text):
    data = text.encode()
    n = len(data)
    head = b'\x81' + (bytes([0x80 | n]) if n < 126 else bytes([0x80 | 126]) + struct.pack('>H', n) if n < 65536
                      else bytes([0x80 | 127]) + struct.pack('>Q', n))
    mask = os.urandom(4)
    s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

class Reader:
    def __init__(self, s, rest):
        self.s, self.buf = s, rest
    def need(self, n):
        while len(self.buf) < n:
            chunk = self.s.recv(65536)
            if not chunk:
                raise RuntimeError('connection closed')
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out
    def message(self):
        parts = b''
        while True:
            b0, b1 = self.need(2)
            n = b1 & 0x7f
            if n == 126: n = struct.unpack('>H', self.need(2))[0]
            elif n == 127: n = struct.unpack('>Q', self.need(8))[0]
            parts += self.need(n)
            if b0 & 0x80:
                return parts.decode()

def main():
    browser, url = sys.argv[1], sys.argv[2]
    extra = sys.argv[3:]
    prof = tempfile.mkdtemp()
    port = 9300 + os.getpid() % 500
    # `timeout` stops us with SIGTERM: turn it into a normal exit so the browser is still cleaned up.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    # Own process group: brave-browser is a launcher script, so stopping only it would leave the real browser running.
    proc = subprocess.Popen([browser, '--headless=new', '--disable-gpu', '--password-store=basic', '--no-first-run',
                             f'--user-data-dir={prof}', f'--remote-debugging-port={port}', *extra, 'about:blank'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        for _ in range(100):
            try:
                pages = json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list'))
                if pages: break
            except OSError:
                pass
            time.sleep(0.2)
        page = next(p for p in pages if p.get('type') == 'page')
        s, rest = ws_connect(page['webSocketDebuggerUrl'])
        r = Reader(s, rest)
        ids = iter(range(1, 10**9))
        def call(method, **params):
            i = next(ids)
            ws_send(s, json.dumps({'id': i, 'method': method, 'params': params}))
            while True:
                m = json.loads(r.message())
                if m.get('id') == i:
                    return m.get('result', {})
                if m.get('method') == 'Page.loadEventFired':
                    loaded.append(1)
        loaded = []
        call('Page.enable')
        # Headless Chromium can update activeElement without delivering focus events.
        # Menus and roving tab stops depend on those events in the embedded app.
        call('Emulation.setFocusEmulationEnabled', enabled=True)
        call('Page.navigate', url=url)
        while not loaded:
            m = json.loads(r.message())
            if m.get('method') == 'Page.loadEventFired':
                loaded.append(1)
        res = call('Runtime.evaluate', expression='document.documentElement.outerHTML', returnByValue=True)
        print(res['result']['value'])
    finally:
        try: os.killpg(proc.pid, signal.SIGTERM)
        except ProcessLookupError: pass
        try: proc.wait(10)
        except subprocess.TimeoutExpired: pass
        try: os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError: pass
        shutil.rmtree(prof, ignore_errors=True)

main()
