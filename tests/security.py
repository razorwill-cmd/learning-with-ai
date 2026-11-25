"""Security and behavior checks. Run with tests/run.sh, which removes the test accounts afterward."""
import random
TAG=f"{random.randrange(10**9)}"
import json,urllib.request,sys
import os
U=os.environ.get('BASE','http://127.0.0.1:8090')+'/api'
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
s,pl=r('POST',f'/users/{a}/plans',{'topic':'t','title':'T','preferences':{'level':'some','minutes':20,'depth':'deep','goal':'g'*900,'evil':1},'modules':[{'title':'m','description':'d'},{'title':'m','description':'d'}]},ta); ck('plan',s==201,(s,pl)); ck('same titles, different ids',len({m['id'] for m in pl['modules']})==2,pl)
ck('preferences cleaned',pl.get('preferences')=={'level':'some','minutes':20,'depth':'deep','goal':'g'*300},pl.get('preferences')); s,bp=r('POST',f'/users/{a}/plans',{'topic':'t','title':'bad','preferences':{'level':'admin'},'modules':[]},ta); ck('bad preferences ignored',s==201 and 'preferences' not in bp,bp); r('DELETE','/plans/'+bp['id'],t=ta)
pid=pl['id']; m1,m2=[m['id'] for m in pl['modules']]
r('POST',f'/plans/{pid}/modules/{m1}/lessons',{'lessons':[{'title':'L','completed':True},{'title':'L'}]},ta)
L=[l['id'] for l in r('GET','/plans/'+pid,t=ta)[1]['modules'][0]['lessons']]; ck('two lessons same title',len(set(L))==2,L)
for m,p,body in(('GET',f'/plans/{pid}',None),('DELETE',f'/plans/{pid}',None),('GET',f'/users/{a}/plans',None),('DELETE',f'/users/{a}/plans',None),('GET',f'/users/{a}/export',None),('POST',f'/users/{a}/import',{'plans':[]}),('GET',f'/users/{a}/notes',None),('POST',f'/plans/{pid}/modules/{m1}/lessons',{'lessons':[{'title':'x'}]}),('PUT',f'/plans/{pid}/modules/{m1}/quiz',{}),('POST',f'/plans/{pid}/modules/{m1}/quiz/result',{}),('PUT',f'/plans/{pid}/lessons/{L[0]}/content',{}),('PUT',f'/plans/{pid}/lessons/{L[0]}/exercises',{}),('POST',f'/plans/{pid}/lessons/{L[0]}/complete',{}),('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'q@q.qq'})):
    ck('B blocked '+m+' '+p.split('/')[-1],r(m,p,body,tb)[0] in(403,404))
s,n=r('POST',f'/users/{a}/notes',{'title':'n','content':'c','id':'evil','userId':b},ta); ck('note fields',s==201 and n['userId']==a and n['id']!='evil',n)
ck('B edit note',r('PUT','/notes/'+n['id'],{'content':'h'},tb)[0]==404); ck('B del note',r('DELETE','/notes/'+n['id'],t=tb)[0]==404); ck('A edit note',r('PUT','/notes/'+n['id'],{'content':'ok','userId':b},ta)[0]==204)
s,f=r('POST','/forum/posts',{'title':'t','content':'c','userName':'Admin','userId':'system'},ta); ck('forum identity',s==201 and f['userId']==a and f['userName']=='New',f)
ck('vote bad',r('POST','/vote/users/x',{'voteType':'up'},ta)[0]==400); r('POST','/vote/forumPosts/'+f['id'],{'voteType':'down'},ta); ck('downvote=+1',r('GET','/forum/posts/'+f['id'])[1]['downvotes']==1)
ck('comment missing post',r('POST','/forum/posts/nope/comments',{'content':'x'},ta)[0]==404)
one=lambda tok: r('GET','/plans/'+pid,t=tok)[1]['modules'][0]
ck('created lessons start unfinished',not any(l['completed'] for l in one(ta)['lessons']))
r('POST',f'/plans/{pid}/modules/{m1}/lessons',{'lessons':[{'title':'Z'}]},ta); ck('lessons are kept',[l['id'] for l in one(ta)['lessons']]==L)
ck('empty lessons rejected',r('POST',f'/plans/{pid}/modules/{m2}/lessons',{'lessons':[]},ta)[0]==400)
r('PUT',f'/plans/{pid}/lessons/{L[0]}/content',{'contentParts':[{'type':'explanation','content':'first'}]},ta); r('PUT',f'/plans/{pid}/lessons/{L[0]}/content',{'contentParts':[{'type':'explanation','content':'second'}]},ta); ck('first content wins',one(ta)['lessons'][0]['contentParts'][0]['content']=='first' and 'contentParts' not in one(ta)['lessons'][1])
ck('empty content rejected',r('PUT',f'/plans/{pid}/lessons/{L[1]}/content',{'contentParts':[]},ta)[0]==400)
# ids from another plan must not work through your own plan
s,pb=r('POST',f'/users/{b}/plans',{'topic':'t','title':'B','modules':[{'title':'x','description':'d'}]},tb); pbid=pb['id']; mb=pb['modules'][0]['id']
ck('foreign module id',r('POST',f'/plans/{pbid}/modules/{m2}/lessons',{'lessons':[{'title':'h'}]},tb)[0]==404); ck('foreign lesson id',r('PUT',f'/plans/{pbid}/lessons/{L[1]}/content',{'contentParts':[{'type':'explanation','content':'h'}]},tb)[0]==404); ck('foreign quiz id',r('PUT',f'/plans/{pbid}/modules/{m1}/quiz',{'quiz':[]},tb)[0]==404); ck('foreign complete',r('POST',f'/plans/{pbid}/lessons/{L[0]}/complete',{},tb)[0]==404)
Q=[{'question':f'q{i}','options':['a','b'],'correctOptionIndex':1,'explanation':'e'} for i in range(10)]; quiz=f'/plans/{pid}/modules/{m1}/quiz'
ck('no quiz yet',r('POST',quiz+'/result',{'answers':[]},ta)[0]==400); ck('bad quiz rejected',r('PUT',quiz,{'quiz':[{'question':'x','options':['a'],'correctOptionIndex':5}]},ta)[0]==400)
r('PUT',quiz,{'quiz':Q},ta); r('PUT',quiz,{'quiz':Q[:1]},ta); ck('first quiz wins',len(one(ta)['quiz'])==10)
ck('score cannot be sent',r('POST',quiz+'/result',{'score':100,'passed':True},ta)[0]==400); ck('missing answers',r('POST',quiz+'/result',{'answers':[1]*9},ta)[0]==400)
s,g=r('POST',quiz+'/result',{'answers':[1]*6+[0]*4},ta); ck('60% fails',s==200 and g['score']==60 and not g['passed'] and not one(ta)['quizPassed'],g)
s,g=r('POST',quiz+'/result',{'answers':[1]*7+[0]*3},ta); ck('70% passes',g['passed'] and one(ta)['quizPassed'],g)
r('POST',quiz+'/result',{'answers':[0]*10},ta); ck('pass and best score are kept',one(ta)['quizPassed'] and one(ta)['quizScore']==70)
rv=lambda tok: r('GET','/review?tz=300',t=tok)[1]
ck('review has the quiz',rv(ta)['total']==10,rv(ta)); ck('review is private',rv(tb)['total']==0); ck('review needs sign-in',r('GET','/review')[0]==401); ck('bad timezone',r('GET','/review?tz=abc',t=ta)[0]==200)
ck('cannot answer other cards',r('POST',f'/review/{m1}/0',{'answer':'b'},tb)[0]==404); ck('missing card',r('POST',f'/review/{m1}/99',{'answer':'b'},ta)[0]==404); ck('odd position',r('POST',f'/review/{m1}/x',{'answer':'b'},ta)[0]==404 and r('POST',f'/review/{m1}/-1',{'answer':'b'},ta)[0]==404); ck('answer must be an option',r('POST',f'/review/{m1}/0',{'answer':'zzz'},ta)[0]==400 and r('POST',f'/review/{m1}/0',{'answer':{'x':1}},ta)[0]==400)
if os.environ.get('BASE'): # the test copy has 2-second days
    import time; time.sleep(6.5); v=rv(ta); ck('cards become due',v['due']>=10 and len(v['cards'])>=10,v['due']); ck('answers are not sent ahead','correctOptionIndex' not in json.dumps(v) and 'explanation' not in json.dumps(v))
    s,x=r('POST',f'/review/{m1}/0',{'answer':'a'},ta); ck('wrong answer',s==200 and not x['correct'] and x['correctOption']=='b',x); s,y=r('POST',f'/review/{m1}/0',{'answer':'b'},ta); ck('retry does not change the schedule',y['correct'] and y['nextAt']==x['nextAt'],(x,y))
    s,z=r('POST',f'/review/{m1}/1',{'answer':'b'},ta); ck('right answers wait longer',z['nextAt']>x['nextAt'],z); w=rv(ta); ck('streak counts today',w['streak']==1 and w['reviewedToday'],w); ck('two fewer due',w['due']<=8,w['due'])
from concurrent.futures import ThreadPoolExecutor as T
with T(6) as ex: codes=list(ex.map(lambda i:r('POST',f'/plans/{pid}/lessons/{L[i%2]}/complete',{},ta)[0],range(12)))
ck('parallel completion',set(codes)=={204} and all(l['completed'] for l in one(ta)['lessons']),codes)
with T(6) as ex: list(ex.map(lambda i:r('POST',f'/plans/{pid}/modules/{m2}/lessons',{'lessons':[{'title':'p'},{'title':'q'}]},ta),range(6)))
ck('parallel lesson writing makes one set',len(r('GET','/plans/'+pid,t=ta)[1]['modules'][1]['lessons'])==2)
ck('bad import keeps plans',r('POST',f'/users/{a}/import',{'plans':[{'x':1}]},ta)[0]==400 and len(r('GET',f'/users/{a}/plans',t=ta)[1])==1)
ck('null import',r('POST',f'/users/{a}/import',{},ta)[0]==400)
ck('bad json',r('POST','/auth/login',raw=b'{bad')[0]==400); ck('bad url',r('GET','/plans/%E0%A4%A',t=ta)[0] in(400,404)); ck('object password',r('POST','/auth/login',{'email':'a@a.aa','password':{'x':1}})[0]==400)
ck('short pw',r('POST','/auth/register',{'name':'x','email':'x9@x.xx','password':'1234567'})[0]==400); ck('dup email',r('POST','/auth/register',{'name':'x','email':('SMOKETEST-A-'+TAG+'@example.invalid'),'password':P})[0]==409)
ck('no token',r('GET',f'/users/{a}/plans')[0]==401); ck('forged token',r('GET','/auth/me',t='eyJhbGciOiJub25lIn0.eyJpZCI6IngifQ.')[0]==401)
# Only in the test copy, where the AI is fake and free: the tutor must not see another person's lesson.
if os.environ.get('BASE'):
    ask=lambda tok: str(r('POST','/ai/chat',{'planId':pid,'lessonId':L[0],'messages':[{'role':'user','text':'hi'}]},tok)[1])
    ck('tutor sees your own lesson','I can see' in ask(ta)); ck('tutor hides other lessons','I can see' not in ask(tb) and 'Hel' in ask(tb)); ck('tutor needs sign-in',r('POST','/ai/chat',{'planId':pid,'messages':[]})[0]==401)
# invite flow
s,i=r('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'smoketest-b-'+TAG+'@example.invalid'},ta); ck('invite',s==201); ck('A cannot accept',r('PUT','/invitations/'+i['id'],{'status':'accepted'},ta)[0]>=400); ck('bad status',r('PUT','/invitations/'+i['id'],{'status':'x'},tb)[0]==400); ck('B accepts',r('PUT','/invitations/'+i['id'],{'status':'accepted'},tb)[0]==204); mb1=r('GET','/plans/'+pid,t=tb)[1]['modules'][0]; ck('B reads content, not A progress','contentParts' in mb1['lessons'][0] and not mb1['quizPassed'] and 'quizScore' not in mb1 and not any(l['completed'] for l in mb1['lessons']),mb1); r('POST',f'/plans/{pid}/lessons/{L[1]}/complete',{},tb); r('POST',quiz+'/result',{'answers':[0]*10},tb); ck('progress is separate',[l['completed'] for l in one(tb)['lessons']]==[False,True] and not one(tb)['quizPassed'] and one(ta)['quizPassed'] and all(l['completed'] for l in one(ta)['lessons']));
s,ex=r('GET',f'/users/{b}/export',t=tb); ck('export has only own plans',[p['id'] for p in ex['plans']]==[pbid],ex);
s,ex=r('GET',f'/users/{a}/export',t=ta); r('POST',f'/users/{a}/import',ex,ta); ip=[p for p in r('GET',f'/users/{a}/plans',t=ta)[1]][0]; ck('backup round trip',ip['id']!=pid and ip['modules'][0]['quizPassed'] and ip['modules'][0]['quizScore']==70 and len(ip['modules'][0]['quiz'])==10 and all(l['completed'] for l in ip['modules'][0]['lessons']) and ip['modules'][0]['lessons'][0]['contentParts'][0]['content']=='first',ip); pid=ip['id']; ck('import removed the old plan',r('GET',f'/plans/{pl["id"]}',t=tb)[0]==404); ck('B cannot delete',r('DELETE','/plans/'+pid,t=tb)[0]==404)
codes=[r('POST','/auth/login',{'email':'rl-'+TAG+'@example.invalid','password':'x'})[0] for _ in range(12)]; ck('login limit',codes[0]==401 and codes[-1]==429,codes)
ck('alive',r('GET','')[0]==200)
import os
if os.environ.get('TOKEN_FILE'): open(os.environ['TOKEN_FILE'],'w').write(ta)
print('FAILED',bad)
sys.exit(1 if bad else 0)
