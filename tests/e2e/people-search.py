"""People search: privacy is applied before the result limit (a findable person behind 45 hidden ones is found),
and one person can search at most 60 times in 15 minutes. Leaves 8 "Zz Scroll" people for the click-through.
Arguments: the docker compose command for the test copy."""
import json,os,random,subprocess,sys,threading,urllib.error,urllib.parse,urllib.request
U=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}/api"
def r(m,p,b=None,t=None):
    req=urllib.request.Request(U+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})})
    try:
        with urllib.request.urlopen(req,timeout=60) as x: body=x.read(); return x.status,json.loads(body) if body else None
    except urllib.error.HTTPError as x: return x.code,json.loads(x.read() or b'{}')
dc=sys.argv[1:]
def sql(q): subprocess.run(dc+['exec','-T','db','sh','-c',f'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -e "{q}"'],check=True,stdout=subprocess.DEVNULL)
bad=0
def ck(name,ok,info=''):
    global bad; bad+=0 if ok else 1; print('PASS' if ok else 'FAIL',name,'' if ok else str(info)[:200])
_,u=r('POST','/auth/register',{'name':'Searcher','email':f'searcher{random.randrange(10**9)}@example.invalid','password':'throwaway12'}); t,uid=u['token'],u['user']['id']
r('POST',f'/users/{uid}/import',{'plans':[{'topic':'s','title':'Search course','modules':[{'title':'m','description':'d'}]}]},t)
pid=r('GET',f'/users/{uid}/plans',t=t)[1][0]['id']
row=lambda i,name,priv: f"('ps-{i}','ps-{i}@example.invalid','{name}','x',{priv})"
hidden=[row(f'h{k:02d}',f'Hidden Person {k:02d}',"'{\\\"invites\\\":\\\"nobody\\\"}'") for k in range(45)]
others=[row('hz','Hidden Person Zed','NULL')]+[row(f'zz{k}',f'Zz Scroll {k}','NULL') for k in range(1,9)]
sql('INSERT INTO users (id,email,name,passwordHash,privacy) VALUES '+','.join(hidden+others))
try:
    s,found=r('GET',f'/plans/{pid}/people?q='+urllib.parse.quote('Hidden Person'),t=t)
    ck('a findable person behind 45 hidden ones is found',s==200 and [p['name'] for p in found]==['Hidden Person Zed'],(s,found))
    codes=[r('GET',f'/plans/{pid}/people?q=Zz',t=t)[0] for _ in range(62)]  # 1 search above + 62 = 63
    ck('60 searches in 15 minutes, then a pause',codes[:59]==[200]*59 and codes[-1]==429,codes)
finally: sql("DELETE FROM users WHERE id LIKE 'ps-h%' OR id = 'ps-hz'")
# Two different Privacy choices saved at the same moment: both are kept.
me=lambda: r('GET','/auth/me',t=t)[1].get('privacy') or {}
lost=0
for _ in range(15):
    r('PUT',f'/users/{uid}',{'privacy':{'nameSearch':'everyone','emailSearch':'everyone'}},t)
    ths=[threading.Thread(target=r,args=('PUT',f'/users/{uid}',{'privacy':{k:'nobody'}},t)) for k in ('nameSearch','emailSearch')]
    [x.start() for x in ths]; [x.join() for x in ths]
    p=me(); lost+=not (p.get('nameSearch')=='nobody' and p.get('emailSearch')=='nobody')
ck('two choices saved at the same moment are both kept',lost==0,f'{lost} of 15 rounds lost one')
print('PEOPLE-SEARCH FAILED',bad); sys.exit(1 if bad else 0)
