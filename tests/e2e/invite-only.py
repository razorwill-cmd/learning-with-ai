"""A new invite-only site (empty database, SIGNUP=invite): nobody gets in without an invite or the setup code,
and the code stands in for an invite. Run by run.sh first, before the copy switches to open sign-up."""
import json, os, random, sys, urllib.request
U = os.environ['BASE'] + '/api'
CODE = os.environ.get('SETUP_CODE', '')
TAG = random.randrange(10**9)
def r(m, p, b=None):
    q = urllib.request.Request(U + p, data=json.dumps(b).encode() if b is not None else None, method=m, headers={'Content-Type': 'application/json'})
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
who = lambda k, **x: {'name': k, 'email': f'smoketest-io{k}-{TAG}@example.invalid', 'password': 'throwaway12', **x}

st = r('GET', '/auth/signup')[1]
ck('new invite-only site asks for setup', st.get('inviteOnly') is True and st.get('setup') is True, st)
s, j = r('POST', '/auth/register', who('a'))
ck('no invite and no code: refused, even with no users yet', s == 403 and 'by invitation' in msg(j), (s, j))
s, j = r('POST', '/auth/register', who('b', invite='x' * 16))
ck('unknown invite: refused', s == 403, (s, j))
s, j = r('POST', '/auth/register', who('c', setupCode=CODE))
ck('the setup code stands in for an invite', s == 201 and j['user']['isAdmin'] is True, (s, j))
print('INVITE-ONLY FAILED', bad)
sys.exit(1 if bad else 0)
