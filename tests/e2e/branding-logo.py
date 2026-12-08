"""Logo upload for white-label branding: who may upload, which PNGs are accepted, how the logo, favicon, phone icons
and manifest are served, that saving only the name keeps the logo, and that removing it restores the defaults.
Arguments: the docker compose command for the test copy (to make one account an admin)."""
import base64, json, os, random, struct, subprocess, sys, urllib.error, urllib.request

BASE = f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT', '8091')}"
dc = sys.argv[1:]
failed = 0


def check(ok, msg, info=''):
    global failed
    failed += 0 if ok else 1
    print(('PASS ' if ok else 'FAIL ') + msg + ('' if ok else f' {str(info)[:200]}'))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


opener = urllib.request.build_opener(NoRedirect)


def raw(method, path, body=None, token=None, headers=None):
    """Status, body bytes and headers; redirects are not followed."""
    h = {'Content-Type': 'application/json', **(headers or {})}
    if token:
        h['Authorization'] = f'Bearer {token}'
    data = json.dumps(body).encode() if body is not None else None
    try:
        with opener.open(urllib.request.Request(BASE + path, data=data, headers=h, method=method), timeout=30) as r:
            return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def req(method, path, body=None, token=None):
    st, b, h = raw(method, path, body, token)
    try:
        return st, json.loads(b or b'{}'), h
    except ValueError:
        return st, b, h


def sql(q):
    subprocess.run(dc + ['exec', '-T', 'db', 'sh', '-c', f'MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -h127.0.0.1 -ulearning learning_ai_db -e "{q}"'], check=True, capture_output=True, text=True)


def person(name):
    st, u, _ = req('POST', '/api/auth/register', {'name': name, 'email': f'logo{random.randrange(10**9)}@example.invalid', 'password': 'throwaway12'})
    return u['token'], u['user']['id']


def png(w, h, pad=0):
    """Signature + IHDR header only: all the server reads."""
    return b'\x89PNG\r\n\x1a\n' + struct.pack('>I', 13) + b'IHDR' + struct.pack('>II', w, h) + bytes(9 + pad)


def b64(b):
    return 'data:image/png;base64,' + base64.b64encode(b).decode()


def upload(**over):
    body = {'logo': b64(png(512, 512)), 'favicon': b64(png(64, 64)), 'icon192': b64(png(192, 192)),
            'icon512': b64(png(512, 512)), 'iconBackground': 'white', **over}
    return req('PUT', '/api/admin/branding/logo', body, admin)


admin, admin_id = person('Logo Admin')
learner, _ = person('Logo Learner')
sql(f"UPDATE users SET isAdmin = 1 WHERE id = '{admin_id}'")
req('DELETE', '/api/admin/branding/logo', token=admin)  # start from no logo
_, branding, _ = req('GET', '/api/branding')

# 1. No logo: the favicon address falls back to the default icon, and so does the manifest.
st, _, h = raw('GET', '/api/branding/favicon')
check(st == 302 and h.get('Location') == '/icon.svg', 'no logo: favicon redirects to /icon.svg', (st, h.get('Location')))
st, mf, h = req('GET', '/api/branding/manifest.webmanifest')
check(st == 200 and (mf.get('icons') or [])[0]['src'] == '/icon.svg' and mf['name'] == branding['appName'], 'no logo: manifest has the default icon and the app name', mf)
check('manifest+json' in h.get('Content-Type', ''), 'manifest is served as application/manifest+json', h.get('Content-Type'))

# 2. Only an admin may upload.
st, _, _ = req('PUT', '/api/admin/branding/logo', {'logo': b64(png(512, 512))})
check(st == 401, 'upload needs a sign-in', st)
st, _, _ = req('PUT', '/api/admin/branding/logo', {'logo': b64(png(512, 512))}, learner)
check(st == 403, 'a learner may not upload', st)

# 3. Wrong files are refused with a plain message.
st, b, _ = upload(icon192=b64(png(64, 64)))
check(st == 400 and '192×192' in b.get('message', ''), 'a wrong-sized icon is refused', (st, b))
st, b, _ = upload(logo=b64(b'GIF89a' + bytes(40)))
check(st == 400 and 'isn’t a PNG' in b.get('message', ''), 'a GIF posing as the logo is refused', (st, b))
st, b, _ = upload(logo=b64(png(512, 512, 1048576)))
check(st == 400 and 'over 1 MB' in b.get('message', ''), 'a logo over 1 MB is refused', (st, b))
st, b, _ = upload(iconBackground='purple')
check(st == 400, 'an unknown phone background is refused', (st, b))

# 4. A valid upload.
logo_bytes = png(512, 512)
st, b, _ = upload(logo=b64(logo_bytes))
url = b.get('logoUrl', '') if st == 200 else ''
check(st == 200 and url.startswith('/api/branding/logo.png?v=') and url.split('=')[-1].isdigit(), 'valid upload gives a versioned logo address', (st, b))
check(st == 200 and b.get('logoDarkUrl') == '' and b.get('iconBackground') == 'white', 'no dark version yet; background white', b)

# 5. The logo is served as an inert PNG.
st, body, h = raw('GET', url)
check(st == 200 and h.get('Content-Type') == 'image/png' and body == logo_bytes, 'the logo is served byte for byte as image/png', (st, h.get('Content-Type')))
check(h.get('X-Content-Type-Options') == 'nosniff' and "default-src 'none'" in (h.get('Content-Security-Policy') or ''), 'the logo carries nosniff and default-src none', dict(h))

# 6. The stable favicon address serves the PNG and supports revalidation.
st, _, h = raw('GET', '/api/branding/favicon')
etag = h.get('ETag')
check(st == 200 and h.get('Content-Type') == 'image/png' and etag, 'with a logo the favicon address serves a PNG with an ETag', (st, dict(h)))
st, _, _ = raw('GET', '/api/branding/favicon', headers={'If-None-Match': etag or ''})
check(st == 304, 'the favicon answers 304 when unchanged', st)

# 7. The manifest lists the phone icons, plain and maskable.
_, mf, _ = req('GET', '/api/branding/manifest.webmanifest')
got = sorted(f"{i['src'].split('?')[0]} {i['purpose']}" for i in (mf.get('icons') or []))
check(got == sorted(f'/api/branding/icon-{n}.png {p}' for n in (192, 512) for p in ('any', 'maskable')), 'manifest lists icon-192 and icon-512, any and maskable', got)

# 8. Saving only the name and tagline keeps the logo.
st, b, _ = req('PUT', '/api/admin/branding', {'appName': branding['appName'], 'tagline': branding.get('tagline', '')}, admin)
check(st == 200 and b.get('logoUrl') == url, 'a name-only save keeps the logo', (st, b))

# 9. A new upload changes the address; the dark version comes and goes; no background means no maskable icons.
sql("UPDATE brand_assets SET updatedAt = updatedAt - 1000")  # make the next save's time differ even within one millisecond
st, b, _ = upload()
check(st == 200 and b.get('logoUrl') != url, 'a new upload gets a new address', (url, b.get('logoUrl')))
st, b, _ = upload(logoDark=b64(png(512, 512)))
check(st == 200 and b.get('logoDarkUrl', '').startswith('/api/branding/logo-dark.png?v='), 'a dark version can be added', b)
st, b, _ = upload()
check(st == 200 and b.get('logoDarkUrl', '').startswith('/api/branding/logo-dark.png?v='), 'an upload without logoDark keeps the dark version', b)
st, b, _ = upload(logoDark=None)
check(st == 200 and b.get('logoDarkUrl') == '', 'logoDark null removes the dark version', b)
st, b, _ = upload(iconBackground='none')
_, mf, _ = req('GET', '/api/branding/manifest.webmanifest')
check(st == 200 and b.get('iconBackground') == 'none' and all(i['purpose'] == 'any' for i in (mf.get('icons') or [])), 'no background: no maskable icons', (mf.get('icons') or []))
last = b.get('logoUrl', '')

# 10. Removing the logo restores the defaults.
st, b, _ = req('DELETE', '/api/admin/branding/logo', token=admin)
check(st == 200 and b.get('logoUrl') == '' and b.get('logoDarkUrl') == '', 'removing the logo clears it', (st, b))
st, _, h = raw('GET', '/api/branding/favicon')
check(st == 302, 'after removal the favicon redirects again', st)
st, _, _ = raw('GET', last)
check(st == 404, 'the old logo address is gone', st)
st, _, _ = raw('GET', '/api/branding/nope.png')
check(st == 404, 'an unknown asset name is 404', st)
st, _, _ = req('DELETE', '/api/admin/branding/logo', token=learner)
check(st == 403, 'a learner may not remove the logo', st)

print(f'BRANDING-LOGO FAILED {failed}')
sys.exit(1 if failed else 0)
