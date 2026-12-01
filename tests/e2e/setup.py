"""First-run setup on an empty test copy: the owner becomes admin with the setup code from the server log,
then saves the Claude key. Run by run.sh right after invite-only.py (sign-ups are rate limited: this makes 8 of the 10 allowed)."""
import json, os, random, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
U = os.environ['BASE'] + '/api'
CODE = os.environ.get('SETUP_CODE', '')
TAG = random.randrange(10**9)
P = 'throwaway12'
def r(m, p, b=None, t=None):
    q = urllib.request.Request(U + p, data=json.dumps(b).encode() if b is not None else None, method=m, headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + t} if t else {})})
    try: x = urllib.request.urlopen(q, timeout=30)
    except urllib.error.HTTPError as e: x = e
    s = x.read().decode()
    try: s = json.loads(s)
    except Exception: pass
    return x.status, s
bad = 0
def ck(n, c, info=''):
    global bad
    bad += not c; print('PASS' if c else 'FAIL', n, '' if c else info)
msg = lambda j: j.get('message', '') if isinstance(j, dict) else str(j)
mail = lambda k: f'smoketest-{k}-{TAG}@example.invalid'

ck('setup code in the log', len(CODE.replace('-', '')) == 12, repr(CODE))
ck('status asks for setup', r('GET', '/auth/signup')[1].get('setup') is True, r('GET', '/auth/signup'))
# A sign-up with the right code that fails (the email is taken) must leave the code usable.
s, j = r('POST', '/auth/register', {'name': 'p', 'email': mail('p'), 'password': P})
ck('ordinary sign-up before setup', s == 201 and j['user']['isAdmin'] is False, (s, j))
s, j = r('POST', '/auth/register', {'name': 'p2', 'email': mail('p'), 'password': P, 'setupCode': CODE})
ck('taken email with the code: refused', s == 409, (s, j))
s, j = r('POST', '/auth/register', {'name': 'w', 'email': mail('w'), 'password': P, 'setupCode': 'AAAA-BBBB-CCCC'})
ck('wrong setup code refused', s == 403 and "isn't right" in msg(j), (s, j))
ck('no account from a wrong code', r('POST', '/auth/login', {'email': mail('w'), 'password': P})[0] == 401)
# Several people with the code at once (typed in lower case, without dashes): exactly one becomes admin.
typed = CODE.replace('-', '').lower()
with ThreadPoolExecutor(4) as ex:
    got = list(ex.map(lambda i: r('POST', '/auth/register', {'name': f'Owner {i}', 'email': mail(f'o{i}'), 'password': P, 'setupCode': typed}), range(4)))
made = [j for s, j in got if s == 201]
ck('one admin from parallel setup', len(made) == 1 and made[0]['user']['isAdmin'] is True and all(s in (403, 409) for s, _ in got if s != 201), [(s, msg(j)) for s, j in got])
ck('setup done', r('GET', '/auth/signup')[1].get('setup') is False)
s, j = r('POST', '/auth/register', {'name': 'x', 'email': mail('x'), 'password': P, 'setupCode': CODE})
ck('code stops working', s == 403 and 'already set up' in msg(j), (s, j))
admin = made[0]['token'] if made else ''
s, j = r('PUT', '/admin/ai/key', {'key': 'sk-ant-test-' + '0' * 24}, admin)
ck('admin saves the AI key', s == 200 and isinstance(j, dict) and j.get('configured') is True, (s, j))
ck("test copy ignores the host's ANTHROPIC_API_KEY", isinstance(j, dict) and j.get('envKey') is False, (s, j))
print('SETUP FAILED', bad)
sys.exit(1 if bad else 0)
