"""Security and behavior checks. Run with tests/run.sh, which removes the test accounts afterward."""
import random
TAG=f"{random.randrange(10**9)}"
import json,urllib.request,sys
U='http://127.0.0.1:8090/api'
def r(m,p,b=None,t=None,raw=None):
    d=raw if raw is not None else (json.dumps(b).encode() if b is not None else None)
    q=urllib.request.Request(U+p,data=d,method=m,headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})})
    try: x=urllib.request.urlopen(q,timeout=30)
    except urllib.error.HTTPError as e: x=e
    s=x.read().decode()
    try: s=json.loads(s)
    except: pass
    return x.status,s
bad=0
def ck(n,c,info=''):
    global bad
    bad+=not c; print('PASS' if c else 'FAIL',n,'' if c else info)
P='throwaway12'
us=[]
for e in('smoketest-a-'+TAG,'smoketest-b-'+TAG):
    s,j=r('POST','/auth/register',{'name':e,'email':e+'@example.invalid','password':P}); ck('register '+e,s==201,(s,j)); us.append((j['user']['id'],j['token'],j['user']))
(a,ta,ua),(b,tb,ub)=us
ck('not admin',not ua['isAdmin'])
s,j=r('PUT','/users/'+a,{'isAdmin':True,'email':'x@x.x','id':'z','name':'New'},ta); ck('isAdmin ignored',s==200 and not j['isAdmin'] and j['name']=='New' and j['email']==ua['email'],(s,j))
ck('admin blocked',r('GET','/admin/users',t=ta)[0]==403)
ck('edit other user',r('PUT','/users/'+b,{'name':'h'},ta)[0]==403)
s,pl=r('POST',f'/users/{a}/plans',{'topic':'t','title':'T','modules':[{'title':'m','description':'d'},{'title':'m','description':'d'}]},ta); ck('plan',s==201,(s,pl)); ck('dup module renamed',[m['title'] for m in pl['modules']]==['m','m (2)'],pl)
pid=pl['id']
for m,p,body in(('GET',f'/plans/{pid}',None),('DELETE',f'/plans/{pid}',None),('GET',f'/users/{a}/plans',None),('DELETE',f'/users/{a}/plans',None),('GET',f'/users/{a}/export',None),('POST',f'/users/{a}/import',{'plans':[]}),('GET',f'/users/{a}/notes',None),('POST',f'/plans/{pid}/modules/m/lessons',{'lessons':[]}),('PUT',f'/plans/{pid}/lessons/x/content',{}),('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'q@q.qq'})):
    ck('B blocked '+m+' '+p.split('/')[-1],r(m,p,body,tb)[0] in(403,404))
s,n=r('POST',f'/users/{a}/notes',{'title':'n','content':'c','id':'evil','userId':b},ta); ck('note fields',s==201 and n['userId']==a and n['id']!='evil',n)
ck('B edit note',r('PUT','/notes/'+n['id'],{'content':'h'},tb)[0]==404); ck('B del note',r('DELETE','/notes/'+n['id'],t=tb)[0]==404); ck('A edit note',r('PUT','/notes/'+n['id'],{'content':'ok','userId':b},ta)[0]==204)
s,f=r('POST','/forum/posts',{'title':'t','content':'c','userName':'Admin','userId':'system'},ta); ck('forum identity',s==201 and f['userId']==a and f['userName']=='New',f)
ck('vote bad',r('POST','/vote/users/x',{'voteType':'up'},ta)[0]==400); r('POST','/vote/forumPosts/'+f['id'],{'voteType':'down'},ta); ck('downvote=+1',r('GET','/forum/posts/'+f['id'])[1]['downvotes']==1)
ck('comment missing post',r('POST','/forum/posts/nope/comments',{'content':'x'},ta)[0]==404)
r('POST',f'/plans/{pid}/modules/m/lessons',{'lessons':[{'title':'L'},{'title':'L'}]},ta); r('POST',f'/plans/{pid}/lessons/L/complete',{},ta); r('POST',f'/plans/{pid}/modules/m/lessons',{'lessons':[{'title':'Z'}]},ta)
ls=r('GET','/plans/'+pid,t=ta)[1]['modules'][0]['lessons']; ck('lessons kept+unique',[(l['title'],l['completed']) for l in ls]==[('L',True),('L (2)',False)],ls)
r('PUT',f'/plans/{pid}/modules/m/quiz',{'quiz':[],'passed':True,'score':90},ta); r('PUT',f'/plans/{pid}/modules/m/quiz',{'quiz':[],'passed':False,'score':10},ta); m=r('GET','/plans/'+pid,t=ta)[1]['modules'][0]; ck('pass is kept',m['quizPassed'] and m['quizScore']==90,m)
from concurrent.futures import ThreadPoolExecutor as T
with T(6) as ex: list(ex.map(lambda i:r('POST',f'/plans/{pid}/lessons/'+('L%20(2)' if i%2 else 'L')+'/complete',{},ta),range(12)))
ck('parallel updates',all(l['completed'] for l in r('GET','/plans/'+pid,t=ta)[1]['modules'][0]['lessons']))
ck('bad import keeps plans',r('POST',f'/users/{a}/import',{'plans':[{'x':1}]},ta)[0]==400 and len(r('GET',f'/users/{a}/plans',t=ta)[1])==1)
ck('null import',r('POST',f'/users/{a}/import',{},ta)[0]==400)
ck('bad json',r('POST','/auth/login',raw=b'{bad')[0]==400); ck('bad url',r('GET','/plans/%E0%A4%A',t=ta)[0] in(400,404)); ck('object password',r('POST','/auth/login',{'email':'a@a.aa','password':{'x':1}})[0]==400)
ck('short pw',r('POST','/auth/register',{'name':'x','email':'x9@x.xx','password':'1234567'})[0]==400); ck('dup email',r('POST','/auth/register',{'name':'x','email':('SMOKETEST-A-'+TAG+'@example.invalid'),'password':P})[0]==409)
ck('no token',r('GET',f'/users/{a}/plans')[0]==401); ck('forged token',r('GET','/auth/me',t='eyJhbGciOiJub25lIn0.eyJpZCI6IngifQ.')[0]==401)
# invite flow
s,i=r('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'smoketest-b-'+TAG+'@example.invalid'},ta); ck('invite',s==201); ck('A cannot accept',r('PUT','/invitations/'+i['id'],{'status':'accepted'},ta)[0]>=400); ck('bad status',r('PUT','/invitations/'+i['id'],{'status':'x'},tb)[0]==400); ck('B accepts',r('PUT','/invitations/'+i['id'],{'status':'accepted'},tb)[0]==204); ck('B reads',r('GET','/plans/'+pid,t=tb)[0]==200); ck('B cannot delete',r('DELETE','/plans/'+pid,t=tb)[0]==404)
codes=[r('POST','/auth/login',{'email':'rl-'+TAG+'@example.invalid','password':'x'})[0] for _ in range(12)]; ck('login limit',codes[0]==401 and codes[-1]==429,codes)
ck('alive',r('GET','')[0]==200)
import os
if os.environ.get('TOKEN_FILE'): open(os.environ['TOKEN_FILE'],'w').write(ta)
print('FAILED',bad)
sys.exit(1 if bad else 0)
