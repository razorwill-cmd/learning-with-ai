"""A new invite-only site (empty database, SIGNUP=invite, SAMPLE_COURSE on): nobody gets in without an invite or the
setup code, and the code stands in for an invite; new accounts get the sample course; the admin can switch who may
sign up. Run by run.sh first, before the copy switches to open sign-up. Makes 6 of the 10 sign-ups allowed."""
import json, os, random, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
U = os.environ['BASE'] + '/api'
CODE = os.environ.get('SETUP_CODE', '')
TAG = random.randrange(10**9)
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
who = lambda k, **x: {'name': k, 'email': f'smoketest-io{k}-{TAG}@example.invalid', 'password': 'throwaway12', **x}

st = r('GET', '/auth/signup')[1]
ck('new invite-only site asks for setup', st.get('inviteOnly') is True and st.get('setup') is True, st)
s, j = r('POST', '/auth/register', who('a'))
ck('no invite and no code: refused, even with no users yet', s == 403 and 'by invitation' in msg(j), (s, j))
s, j = r('POST', '/auth/register', who('b', invite='x' * 16))
ck('unknown invite: refused', s == 403, (s, j))
s, j = r('POST', '/auth/register', who('c', setupCode=CODE))
ck('the setup code stands in for an invite', s == 201 and j['user']['isAdmin'] is True, (s, j))
admin, owner = (j['token'], j['user']['id']) if s == 201 else ('', '')

# Every new account gets the sample course (this phase runs with SAMPLE_COURSE on), and only once.
SAMPLE = 'Learn how to learn (sample course)'
plans = r('GET', f'/users/{owner}/plans', t=admin)[1]
mine = [p for p in plans if isinstance(p, dict) and p.get('topic') == SAMPLE] if isinstance(plans, list) else []
ok = len(mine) == 1 and len(mine[0]['modules']) == 2 and [len(m['lessons']) for m in mine[0]['modules']] == [3, 3] \
    and all(len(m.get('quiz') or []) == 10 for m in mine[0]['modules']) and all(l.get('contentParts') for m in mine[0]['modules'] for l in m['lessons'])
ck('a new account gets the sample course', ok, [(p.get('topic'), [len(m['lessons']) for m in p['modules']]) for p in plans] if isinstance(plans, list) else plans)
s, j = r('POST', f'/users/{owner}/sample', {}, admin)
ck('the sample course is added only once', s == 409, (s, j))
post = (r('GET', '/forum/posts')[1] or [{}])[0].get('id', '')
s, j = r('POST', f'/forum/posts/{post}/comments', {'content': '', 'sharedPlanTitle': 'Learn How to Learn', 'sharedPlanTopic': SAMPLE}, admin)
ck("sharing the sample doesn't pass on its marker", s == 201 and isinstance(j, dict) and j.get('sharedPlanTopic') not in (SAMPLE, None), (s, j))

# The sample quizzes can't be passed by always picking the same position.
if mine:
    for m in mine[0]['modules']:
        same = [r('POST', f"/plans/{mine[0]['id']}/modules/{m['id']}/quiz/result", {'answers': [x] * 10}, admin)[1].get('score') for x in range(4)]
        ck(f"no answer pattern passes the quiz of {m['title']}", all(isinstance(v, int) and v <= 40 for v in same), same)

# The Admin page switch: who can sign up. Always back to open at the end, so a failure here can't break later phases.
try:
    s, j = r('PUT', '/admin/signup', {'mode': 'open'}, admin)
    ck('admin opens sign-up', s == 200 and isinstance(j, dict) and j.get('inviteOnly') is False, (s, j))
    ck('the sign-up page sees it open', r('GET', '/auth/signup')[1].get('inviteOnly') is False)
    s, j = r('POST', '/auth/register', who('d'))
    ck('anyone can sign up while open', s == 201, (s, j))
    learner, lid = (j['token'], j['user']['id']) if s == 201 else ('', '')
    # An invite link used while sign-up is open is still used up: each link works once.
    code = r('POST', '/admin/invites', {'days': 7, 'note': 'open-mode'}, admin)[1].get('code', '')
    s, j = r('POST', '/auth/register', who('f', invite=code))
    ck('signing up with an invite while open', s == 201, (s, j))
    ck('uses the invite up', r('GET', f'/auth/signup?invite={code}')[1].get('invite') == 'used', r('GET', f'/auth/signup?invite={code}')[1])
    # Two "add the sample course" clicks at once: exactly one copy.
    for p in r('GET', f'/users/{lid}/plans', t=learner)[1]:
        if p.get('topic') == SAMPLE: r('DELETE', f"/plans/{p['id']}", t=learner)
    with ThreadPoolExecutor(2) as ex: got = sorted(ex.map(lambda _: r('POST', f'/users/{lid}/sample', {}, learner)[0], range(2)))
    ck('two adds at once make one copy', got == [201, 409] and sum(p.get('topic') == SAMPLE for p in r('GET', f'/users/{lid}/plans', t=learner)[1]) == 1, got)
    s, j = r('PUT', '/admin/signup', {'mode': 'invite'}, learner)
    ck('only an admin can change it', s == 403, (s, j))
    s, j = r('PUT', '/admin/signup', {'mode': 'everyone'}, admin)
    ck('an unknown mode is refused', s == 400, (s, j))
    s, j = r('PUT', '/admin/signup', {'mode': 'invite'}, admin)
    ck('admin closes sign-up', s == 200 and isinstance(j, dict) and j.get('inviteOnly') is True, (s, j))
    s, j = r('POST', '/auth/register', who('e'))
    ck('closed again: no invite, no account', s == 403, (s, j))
finally:
    r('PUT', '/admin/signup', {'mode': 'open'}, admin)  # the rest of the run uses open sign-up
print('INVITE-ONLY FAILED', bad)
sys.exit(1 if bad else 0)
