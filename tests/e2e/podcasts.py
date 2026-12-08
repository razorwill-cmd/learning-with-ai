"""Deleting a podcast episode: only the course's owner can, a collaborator or a stranger gets "not found" (and the
episode stays), the list drops it afterwards and its older per-module copy goes too, and other episodes stay.
Arguments: the docker compose command for the test copy."""
import json,os,random,subprocess,sys,urllib.error,urllib.parse,urllib.request
B=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}"; U=B+'/api'
def r(m,p,b=None,t=None):
    h={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})}
    req=urllib.request.Request(U+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers=h)
    try:
        with urllib.request.urlopen(req,timeout=60) as x: body=x.read(); return x.status,json.loads(body) if body else None
    except urllib.error.HTTPError as x: return x.code,json.loads(x.read() or b'{}')
dc=sys.argv[1:]
def sql(q,out=False):
    res=subprocess.run(dc+['exec','-T','db','sh','-c',f'MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -h127.0.0.1 -ulearning learning_ai_db -e "{q}"'],check=True,capture_output=True,text=True)
    return res.stdout.strip()
bad=0
def ck(name,ok,info=''):
    global bad; bad+=0 if ok else 1; print('PASS' if ok else 'FAIL',name,'' if ok else str(info)[:200])
def person(name):
    _,u=r('POST','/auth/register',{'name':name,'email':f'podcast{random.randrange(10**9)}@example.invalid','password':'throwaway12'})
    return u['token'],u['user']['id']
(to,uo),(tc,uc),(ts,us)=[person(f'Podcast {k}') for k in ('Owner','Collaborator','Stranger')]
r('POST',f'/users/{uo}/import',{'plans':[{'topic':'Sound','title':'Sound course','modules':[{'title':'Waves','description':'d'}]}]},to)
_,plans=r('GET',f'/users/{uo}/plans',t=to); plan=next(p for p in plans if p['title']=='Sound course')
pid,mid=plan['id'],plan['modules'][0]['id']
sql(f"UPDATE learning_plans SET collaborators = JSON_ARRAY('{uc}') WHERE id = '{pid}'")
script="JSON_OBJECT('title','Waves explained','turns',JSON_ARRAY(JSON_OBJECT('speaker','A','text','Hi')))"
deb=f'{mid}:debate'
sql(f"INSERT INTO podcast_episodes (cacheKey,planId,script,createdAt) VALUES ('{deb}','{pid}',{script},1),('{mid}','{pid}',{script},2)")
sql(f"INSERT INTO audio_overviews (moduleId,script,createdAt) VALUES ('{mid}',{script},2)")
keys=lambda t: {e['cacheKey']:e for e in r('GET','/podcasts',t=t)[1]}
q=lambda k: '/podcasts/'+urllib.parse.quote(k,safe='')

ck('the owner may delete their episodes',all(keys(to)[k].get('canDelete') is True for k in (deb,mid)),keys(to))
ck('a collaborator sees them but may not delete',all(keys(tc)[k].get('canDelete') is False for k in (deb,mid)),keys(tc))
ck('a stranger does not see them',deb not in keys(ts) and mid not in keys(ts))
s,_=r('DELETE',q(deb))
ck('deleting needs a sign-in',s==401,s)
s,_=r('DELETE',q(deb),t=ts)
ck("a stranger can't delete someone else's episode",s==404 and deb in keys(to),s)
s,_=r('DELETE',q(deb),t=tc)
ck("a collaborator can't delete the owner's episode",s==404 and deb in keys(to),s)
s,_=r('DELETE',q(deb),t=to)
ck('the owner deletes an episode',s==204,s)
ck('it is gone from the list, and the other episode stays',deb not in keys(to) and mid in keys(to) and deb not in keys(tc),keys(to))
s,_=r('DELETE',q(deb),t=to)
ck('deleting it again finds nothing',s==404,s)
s,_=r('DELETE',q(mid),t=to)
left=sql(f"SELECT COUNT(*) FROM audio_overviews WHERE moduleId = '{mid}'")
ck('a module episode goes with its older stored copy',s==204 and mid not in keys(to) and left=='0',(s,left))
print('PODCASTS FAILED',bad)
