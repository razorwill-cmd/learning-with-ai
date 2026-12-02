"""Topic of the day stays available once someone reaches their daily AI limit: it was already made today, so
showing it again costs nothing. Arguments: the docker compose command for the test copy (to reach its database)."""
import json,os,random,re,subprocess,sys,urllib.error,urllib.request
U=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}/api"
def r(m,p,b=None,t=None):
    req=urllib.request.Request(U+p,data=json.dumps(b).encode() if b else None,method=m,headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})})
    try:
        with urllib.request.urlopen(req,timeout=60) as x: return x.status,json.loads(x.read())
    except urllib.error.HTTPError as x: return x.code,json.loads(x.read() or b'{}')
def sql(q): subprocess.run(sys.argv[1:]+['exec','-T','db','sh','-c',f'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -e "{q}"'],check=True,stdout=subprocess.DEVNULL)
_,u=r('POST','/auth/register',{'name':'Topic','email':f'topic{random.randrange(10**9)}@example.invalid','password':'throwaway12'}); t=u['token']; uid=u['user']['id']
assert re.fullmatch(r'[\w-]+',uid)
s1,first=r('GET','/topic-of-the-day',t=t)
try:
    sql(f"INSERT INTO ai_usage (day,userId,calls,cost) VALUES (CURDATE(),'{uid}',1,1000) ON DUPLICATE KEY UPDATE cost=1000")
    s2,again=r('GET','/topic-of-the-day',t=t)
finally: sql(f"DELETE FROM ai_usage WHERE userId='{uid}'")  # the whole app's limit counts it too
ok=s1==200 and s2==200 and again.get('topic')==first.get('topic') and again.get('teaser')
print('PASS' if ok else 'FAIL','topic of the day stays once you reach your AI limit','' if ok else f'(first {s1}, then {s2}: {json.dumps(again)[:160]})'); sys.exit(0 if ok else 1)
