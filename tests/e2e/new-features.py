"""End-to-end tests for HttpOnly cookies, session revocation, password resets,
current-password checks, AI usage & provider switching, single-course export/import,
flashcards, PWA manifest, and sandboxed code runner."""
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.request

BASE = os.environ.get('BASE', 'http://127.0.0.1:8091').rstrip('/')
failed = 0


def check(ok, msg):
    global failed
    if ok:
        print(f'PASS {msg}')
    else:
        failed += 1
        print(f'FAIL {msg}')


def req(method, path, body=None, token=None, opener=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    r = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    op = opener or urllib.request.build_opener()
    try:
        with op.open(r, timeout=15) as resp:
            raw = resp.read().decode('utf-8', 'replace')
            return resp.status, (json.loads(raw) if raw.strip().startswith(('{', '[')) else raw), resp.headers
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed, e.headers


# 1. Register a regular user & verify HttpOnly cookie + logout revocation
jar = http.cookiejar.CookieJar()
cookie_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

st, reg, hdrs = req('POST', '/api/auth/register', {
    'name': 'Feature Tester', 'email': 'features@example.com', 'password': 'Password123!'
}, opener=cookie_opener)
check(st == 201 and isinstance(reg, dict) and 'token' in reg, 'register user for new-features')
old_token = reg.get('token', '')
uid = reg.get('user', {}).get('id', '')
set_cookie = hdrs.get('Set-Cookie', '')
check('lwa_session=' in set_cookie and 'HttpOnly' in set_cookie, 'register sets HttpOnly lwa_session cookie')

st, me, _ = req('GET', '/api/auth/me', opener=cookie_opener)
check(st == 200 and me.get('id') == uid, 'HttpOnly cookie authenticates /api/auth/me without Bearer header')

st, _, _ = req('POST', '/api/auth/logout', opener=cookie_opener)
check(st == 204, 'logout returns 204')
st, _, _ = req('GET', '/api/auth/me', token=old_token)
check(st == 401, 'old JWT is revoked after logout (tokenVersion incremented)')

# 2. Login again and test current-password requirement on password change
st, login, _ = req('POST', '/api/auth/login', {
    'email': 'features@example.com', 'password': 'Password123!'
}, opener=cookie_opener)
check(st == 200, 'login succeeds')
tok2 = login.get('token', '')

st, _, _ = req('PUT', f'/api/users/{uid}', {
    'password_plaintext': 'NewPass456!'
}, opener=cookie_opener)
check(st == 400, 'password change without currentPassword rejected (400)')

st, _, _ = req('PUT', f'/api/users/{uid}', {
    'currentPassword': 'WrongPassword!', 'password_plaintext': 'NewPass456!'
}, opener=cookie_opener)
check(st == 400, 'password change with wrong currentPassword rejected (400)')

st, _, _ = req('PUT', f'/api/users/{uid}', {
    'currentPassword': 'Password123!', 'password_plaintext': 'NewPass456!'
}, opener=cookie_opener)
check(st == 200, 'password change with valid currentPassword succeeds and refreshes cookie')

st, _, _ = req('GET', '/api/auth/me', token=tok2)
check(st == 401, 'old token revoked after password change')
st, me2, _ = req('GET', '/api/auth/me', opener=cookie_opener)
check(st == 200 and me2.get('id') == uid, 'refreshed HttpOnly cookie remains valid after password change')

# 3. Single-course export & import (add sample course if not auto-seeded)
st, my_plans, _ = req('GET', f'/api/users/{uid}/plans', opener=cookie_opener)
if st == 200 and isinstance(my_plans, list) and not my_plans:
    req('POST', f'/api/users/{uid}/sample', {}, opener=cookie_opener)
    st, my_plans, _ = req('GET', f'/api/users/{uid}/plans', opener=cookie_opener)
check(st == 200 and isinstance(my_plans, list) and len(my_plans) >= 1, 'user has sample course')
if my_plans:
    pid = my_plans[0]['id']
    st, bundle, _ = req('GET', f'/api/plans/{pid}/export', opener=cookie_opener)
    check(st == 200 and bundle.get('format') == 'learning-with-ai-course' and bundle.get('version') == 1, 'export single course returns valid bundle')
    st, imp, _ = req('POST', '/api/plans/import', bundle, opener=cookie_opener)
    check(st == 201 and imp.get('planId') and imp.get('planId') != pid, 'import single course creates a new course')

    # The fake provider gives each generation a unique title. A copy has the
    # same title and module names, but should get its own recommendations.
    def next_paths(plan_id):
        status, body, _ = req('POST', f'/api/plans/{plan_id}/next-paths', {}, opener=cookie_opener)
        paths = body.get('paths', []) if status == 200 and isinstance(body, dict) else []
        check(len(paths) == 3, 'course receives three next-course recommendations')
        return paths

    first = next_paths(pid)
    other = next_paths(imp.get('planId'))
    check(first and other and first != other, 'identical course copies have separate recommendations')
    check(first and next_paths(pid) == first, 'original course keeps its cached recommendations')

    # 3b. One-click shareable course preview link & clone
    st, sh, _ = req('POST', f'/api/plans/{pid}/share', {}, opener=cookie_opener)
    check(st == 201 and sh.get('token'), 'owner creates shareable course link')
    stoken = sh.get('token', '')
    st, pub, _ = req('GET', f'/api/shared/{stoken}')
    check(st == 200 and pub.get('course', {}).get('title'), 'public shared course preview works without auth')
    st, cloned, _ = req('POST', f'/api/shared/{stoken}/clone', {}, opener=cookie_opener)
    check(st == 201 and cloned.get('planId') and cloned.get('planId') != pid, 'clone shared course into library works')
    st, _, _ = req('DELETE', f'/api/plans/{pid}/share', opener=cookie_opener)
    check(st == 204, 'owner revokes shareable course link')
    st, _, _ = req('GET', f'/api/shared/{stoken}')
    check(st == 404, 'revoked share link returns 404')

# 3c. URL material importer SSRF guard
st, _, _ = req('POST', '/api/materials', {'url': 'http://127.0.0.1:4000/api/health'}, opener=cookie_opener)
check(st == 400, 'URL material importer rejects private/loopback addresses (400)')

# 3d. Knowledge Graph
st, kg, _ = req('GET', '/api/knowledge-graph', opener=cookie_opener)
check(st == 200 and 'summary' in kg and 'courses' in kg and kg['summary'].get('courses', 0) >= 1, 'knowledge graph returns courses and summary')

# 3e. Shareable Proof-of-Work Portfolio
st, pf, _ = req('PUT', '/api/portfolio/me', {'headline': 'Rust Learner', 'bio': 'Building cool stuff', 'showProjects': True, 'showCertificates': True}, opener=cookie_opener)
check(st == 200 and pf.get('code'), 'user publishes proof-of-work portfolio')
pcode = pf.get('code', '')
st, pub_pf, _ = req('GET', f'/api/portfolios/{pcode}')
check(st == 200 and pub_pf.get('headline') == 'Rust Learner' and 'email' not in pub_pf, 'public portfolio works without auth and omits email')
st, _, _ = req('DELETE', '/api/portfolio/me', opener=cookie_opener)
check(st == 204, 'user unpublishes portfolio')
st, _, _ = req('GET', f'/api/portfolios/{pcode}')
check(st == 404, 'unpublished portfolio returns 404')

# 4. Flashcards CRUD & spaced review
st, card, _ = req('POST', '/api/flashcards', {'front': 'What is TCP?', 'back': 'Transmission Control Protocol'}, opener=cookie_opener)
check(st == 201 and card.get('id', '').startswith('fc-'), 'create flashcard')
fc_id = card.get('id', '')
st, fc_list, _ = req('GET', '/api/flashcards', opener=cookie_opener)
check(st == 200 and fc_list.get('total', 0) >= 1, 'list flashcards')
st, reviewed, _ = req('POST', f'/api/flashcards/{fc_id}/review', {'knew': True}, opener=cookie_opener)
check(st == 200 and reviewed.get('stage') == 1, 'review flashcard advances stage')
st, _, _ = req('DELETE', f'/api/flashcards/{fc_id}', opener=cookie_opener)
check(st == 204, 'delete flashcard')

# 5. Admin endpoints: AI usage, AI provider toggle, and one-time password reset link
admin_email = os.environ.get('ADMIN_EMAIL', 'setup@example.com')
admin_pass = os.environ.get('ADMIN_PASS', 'setup-password-1')
st, adm, _ = req('POST', '/api/auth/login', {'email': admin_email, 'password': admin_pass})
if st == 200 and adm.get('token'):
    atok = adm['token']
    st, usage, _ = req('GET', '/api/admin/ai/usage', token=atok)
    check(st == 200 and 'today' in usage and 'days' in usage and 'users' in usage, 'admin AI usage report works')

    st, prov, _ = req('PUT', '/api/admin/ai/provider', {
        'provider': 'openai-compatible', 'baseUrl': 'http://127.0.0.1:11434/v1', 'modelMain': 'llama3.1'
    }, token=atok)
    check(st == 200 and prov.get('provider') == 'openai-compatible', 'admin switch to openai-compatible provider')
    st, prov2, _ = req('PUT', '/api/admin/ai/provider', {'provider': 'anthropic'}, token=atok)
    check(st == 200 and prov2.get('provider') == 'anthropic', 'admin switch back to anthropic provider')

    st, rl, _ = req('POST', f'/api/admin/users/{uid}/reset-link', token=atok)
    check(st == 201 and 'code' in rl, 'admin creates one-time password reset link')
    rc = rl.get('code', '')
    st, rstat, _ = req('GET', f'/api/auth/reset/{rc}')
    check(st == 200 and rstat.get('status') == 'valid', 'reset link status is valid')
    st, _, _ = req('POST', f'/api/auth/reset/{rc}', {'password': 'ResetPass789!'})
    check(st == 204, 'reset link sets new password')
    st, rstat2, _ = req('GET', f'/api/auth/reset/{rc}')
    check(st == 200 and rstat2.get('status') == 'used', 'reset link becomes used')
    st, _, _ = req('POST', '/api/auth/login', {'email': 'features@example.com', 'password': 'ResetPass789!'})
    check(st == 200, 'user can log in with reset password')

# 6. PWA manifest & sandboxed code runner assets
st, mf, _ = req('GET', '/api/branding/manifest.webmanifest')
check(st == 200 and isinstance(mf, dict) and mf.get('display') == 'standalone', 'PWA manifest served')
st, sb, sb_hdrs = req('GET', '/runner/sandbox.html')
check(st == 200 and 'sandbox.js' in str(sb) and "frame-ancestors 'self'" in sb_hdrs.get('Content-Security-Policy', ''), 'sandboxed iframe runner served with CSP')

print(f'NEW-FEATURES FAILED {failed}')
sys.exit(1 if failed else 0)
