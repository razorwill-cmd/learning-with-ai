"""Security and behavior checks. Run with tests/run.sh, which removes the test accounts afterward."""
import random
TAG=f"{random.randrange(10**9)}"
import json,urllib.request,sys
import os
U=os.environ.get('BASE','http://127.0.0.1:8095')+'/api'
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
s,j=r('PUT','/users/'+a,{'defaultTheme':'dark','accent':'green'},ta); ck('look saved',s==200 and j.get('defaultTheme')=='dark' and j.get('accent')=='green',(s,j))
s,j=r('PUT','/users/'+a,{'accent':'neon'},ta); ck('bad accent ignored',s==200 and j.get('accent')=='green',(s,j))
ck('look in export',r('GET',f'/users/{a}/export',t=ta)[1].get('user',{}).get('accent')=='green')
r('POST',f'/users/{a}/import',{'user':{'name':'New','avatar':ua['avatar'],'defaultTheme':'system','accent':None},'plans':[]},ta); ck('old backup keeps the look',r('GET','/auth/me',t=ta)[1].get('accent')=='green' and r('GET','/auth/me',t=ta)[1].get('defaultTheme')=='dark')
ck('edit other user',r('PUT','/users/'+b,{'name':'h'},ta)[0]==403)
def course(tok,uid,**extra):
    """Adds one course through a backup file (the AI is not needed)."""
    ex=r('GET',f'/users/{uid}/export',t=tok)[1]; keep=ex['plans']
    r('POST',f'/users/{uid}/import',{'plans':keep+[{'topic':'t','title':'T','modules':[{'title':'m','description':'d'},{'title':'m','description':'d'}],**extra}]},tok)
    return [p for p in r('GET',f'/users/{uid}/plans',t=tok)[1] if p['title']==extra.get('title','T')][-1]
Q=[{'question':f'q{i}','options':['a','b'],'correctOptionIndex':1,'explanation':'e'} for i in range(10)]
pl=course(ta,a,preferences={'level':'some','minutes':20,'depth':'deep','goal':'g'*900,'evil':1},modules=[{'title':'m','description':'d','quiz':Q,'lessons':[{'title':'L','contentParts':[{'type':'explanation','content':'first'}],'sources':[{'title':'ok','url':'https://example.com/a'},{'title':'bad','url':'javascript:alert(1)'},{'title':'bad','url':'data:text/html,x'},{'url':5},None],'checkedAt':1700000000000},{'title':'L'}]},{'title':'m','description':'d'}])
ck('course made',pl['ownerId']==a,pl); ck('same titles, different ids',len({m['id'] for m in pl['modules']})==2,pl)
ck('preferences cleaned',pl.get('preferences')=={'level':'some','minutes':20,'depth':'deep','goal':'g'*300},pl.get('preferences'))
pid=pl['id']; m1,m2=[m['id'] for m in pl['modules']]; L=[l['id'] for l in pl['modules'][0]['lessons']]; ck('two lessons same title',len(set(L))==2,L)
l0=pl['modules'][0]['lessons'][0]; ck('only web links become sources',l0.get('sources')==[{'title':'ok','url':'https://example.com/a'}] and l0['checkedAt']==1700000000000,l0); ck('sources on by default',pl['useSources'] is True)
ck('setting',r('PUT',f'/plans/{pid}/settings',{'useSources':False},ta)[0]==204 and r('GET','/plans/'+pid,t=ta)[1]['useSources'] is False); ck('bad setting',r('PUT',f'/plans/{pid}/settings',{'useSources':'yes'},ta)[0]==400); ck('others cannot set',r('PUT',f'/plans/{pid}/settings',{'useSources':True},tb)[0]==404); ck('nothing to restore',r('POST',f'/plans/{pid}/lessons/{L[0]}/restore',{},ta)[0]==400); ck('others cannot restore',r('POST',f'/plans/{pid}/lessons/{L[0]}/restore',{},tb)[0]==404); ck('cannot update an unwritten lesson',r('POST','/jobs',{'kind':'refresh','planId':pid,'targetId':L[1]},ta)[0]==400)
# a browser may not write course content itself
for m,p,body in(('POST',f'/users/{a}/plans',{'topic':'x','title':'x','modules':[]}),('POST',f'/plans/{pid}/modules/{m2}/lessons',{'lessons':[{'title':'x'}]}),('PUT',f'/plans/{pid}/lessons/{L[1]}/content',{'contentParts':[{'type':'explanation','content':'x'}]}),('PUT',f'/plans/{pid}/lessons/{L[1]}/exercises',{'exercises':[{}]}),('PUT',f'/plans/{pid}/modules/{m2}/quiz',{'quiz':Q}),('POST','/ai/plan',{'topic':'x'}),('POST','/ai/content',{'title':'x'}),('POST','/ai/quiz',{'title':'x'})): ck('no direct writing '+p.split('/')[-1],r(m,p,body,ta)[0]==404)
for m,p,body in(('GET',f'/plans/{pid}',None),('DELETE',f'/plans/{pid}',None),('GET',f'/users/{a}/plans',None),('DELETE',f'/users/{a}/plans',None),('GET',f'/users/{a}/export',None),('POST',f'/users/{a}/import',{'plans':[]}),('GET',f'/users/{a}/notes',None),('POST',f'/plans/{pid}/modules/{m1}/quiz/result',{}),('POST',f'/plans/{pid}/lessons/{L[0]}/complete',{}),('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'q@q.qq'})):
    ck('B blocked '+m+' '+p.split('/')[-1],r(m,p,body,tb)[0] in(403,404))
s,n=r('POST',f'/users/{a}/notes',{'title':'n','content':'c','id':'evil','userId':b},ta); ck('note fields',s==201 and n['userId']==a and n['id']!='evil',n)
ck('B edit note',r('PUT','/notes/'+n['id'],{'content':'h'},tb)[0]==404); ck('B del note',r('DELETE','/notes/'+n['id'],t=tb)[0]==404); ck('A edit note',r('PUT','/notes/'+n['id'],{'content':'ok','userId':b},ta)[0]==204)
s,f=r('POST','/forum/posts',{'title':'t','content':'c','userName':'Admin','userId':'system'},ta); ck('forum identity',s==201 and f['userId']==a and f['userName']=='New',f)
ck('vote bad',r('POST','/vote/users/x',{'voteType':'up'},ta)[0]==400); r('POST','/vote/forumPosts/'+f['id'],{'voteType':'down'},ta); ck('downvote=+1',r('GET','/forum/posts/'+f['id'])[1]['downvotes']==1)
ck('comment missing post',r('POST','/forum/posts/nope/comments',{'content':'x'},ta)[0]==404)
one=lambda tok: r('GET','/plans/'+pid,t=tok)[1]['modules'][0]
ck('created lessons start unfinished',not any(l['completed'] for l in one(ta)['lessons']))
pb=course(tb,b,title='B',modules=[{'title':'x','description':'d'}]); pbid=pb['id']; mb=pb['modules'][0]['id']
ck('foreign lesson id',r('POST',f'/plans/{pbid}/lessons/{L[0]}/complete',{},tb)[0]==404); ck('foreign quiz id',r('POST',f'/plans/{pbid}/modules/{m1}/quiz/result',{'answers':[1]*10},tb)[0]==404)
for k,x in(('quiz',m1),('lessons',m2),('content',L[1]),('exercises',L[0])): ck('foreign job '+k,r('POST','/jobs',{'kind':k,'planId':pbid,'targetId':x},tb)[0]==404)
ck('bad job kind',r('POST','/jobs',{'kind':'constructor','planId':pid,'targetId':m1},ta)[0]==400); ck('empty topic',r('POST','/jobs',{'kind':'plan','topic':'  '},ta)[0]==400); ck('jobs need sign-in',r('POST','/jobs',{'kind':'plan','topic':'x'})[0]==401 and r('GET','/jobs')[0]==401); ck('missing job',r('GET','/jobs/nope',t=ta)[0]==404)
quiz=f'/plans/{pid}/modules/{m1}/quiz'
ck('no quiz yet',r('POST',f'/plans/{pid}/modules/{m2}/quiz/result',{'answers':[]},ta)[0]==400)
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
ck('bad import keeps plans',r('POST',f'/users/{a}/import',{'plans':[{'x':1}]},ta)[0]==400 and len(r('GET',f'/users/{a}/plans',t=ta)[1])==1)
ck('null import',r('POST',f'/users/{a}/import',{},ta)[0]==400)
ck('bad json',r('POST','/auth/login',raw=b'{bad')[0]==400); ck('bad url',r('GET','/plans/%E0%A4%A',t=ta)[0] in(400,404)); ck('object password',r('POST','/auth/login',{'email':'a@a.aa','password':{'x':1}})[0]==400)
ck('short pw',r('POST','/auth/register',{'name':'x','email':'x9@x.xx','password':'1234567'})[0]==400); ck('dup email',r('POST','/auth/register',{'name':'x','email':('SMOKETEST-A-'+TAG+'@example.invalid'),'password':P})[0]==409)
ck('no token',r('GET',f'/users/{a}/plans')[0]==401); ck('forged token',r('GET','/auth/me',t='eyJhbGciOiJub25lIn0.eyJpZCI6IngifQ.')[0]==401)
# Only in the test copy, where the AI is fake and free.
if os.environ.get('BASE'):
    import time
    def wait(j,tok):
        for _ in range(60):
            x=r('GET','/jobs/'+j,t=tok)[1]
            if x['status']!='running': return x
            time.sleep(.3)
    with T(6) as ex: made=list(ex.map(lambda i:r('POST','/jobs',{'kind':'lessons','planId':pid,'targetId':m2},ta),range(6)))
    ck('six clicks make one job',len({j['id'] for s,j in made})==1 and {s for s,j in made}=={202},made); jid=made[0][1]['id']
    ck('job is private',r('GET','/jobs/'+jid,t=tb)[0]==404 and all(j['id']!=jid for j in r('GET','/jobs',t=tb)[1])); ck('job is listed',any(j['id']==jid for j in r('GET','/jobs',t=ta)[1])); r('DELETE','/jobs/'+jid,t=tb); r('DELETE','/jobs/'+jid,t=ta)
    ck('job finishes and saves',wait(jid,ta)['status']=='done' and len(r('GET','/plans/'+pid,t=ta)[1]['modules'][1]['lessons'])==1); n=r('GET','/plans/'+pid,t=ta)[1]['modules'][1]['lessons'][0]['id']
    s,j=r('POST','/jobs',{'kind':'lessons','planId':pid,'targetId':m2},ta); wait(j['id'],ta); ck('doing it again changes nothing',[l['id'] for l in r('GET','/plans/'+pid,t=ta)[1]['modules'][1]['lessons']]==[n])
    s,j=r('POST','/jobs',{'kind':'plan','topic':'RATELIMIT'},ta); x=wait(j['id'],ta); ck('failure is recorded',x['status']=='failed' and 'busy' in x['error'],x); ck('failure is listed once',any(k['id']==j['id'] for k in r('GET','/jobs',t=ta)[1])); r('DELETE','/jobs/'+j['id'],t=tb); ck('others cannot dismiss',any(k['id']==j['id'] for k in r('GET','/jobs',t=ta)[1])); r('DELETE','/jobs/'+j['id'],t=ta); ck('dismissed',all(k['id']!=j['id'] for k in r('GET','/jobs',t=ta)[1]))
    x=r('POST','/auth/register',{'name':'c','email':f'smoketest-c-{TAG}@example.invalid','password':P})[1]; c,tc=x['user']['id'],x['token']
    def written(p): return [bool(l.get('contentParts')) for l in r('GET','/plans/'+p,t=tc)[1]['modules'][0]['lessons']]
    def settle(p):
        for _ in range(120):
            if not any(j['status']=='running' for j in r('GET','/jobs',t=tc)[1]): time.sleep(.6)
            if not any(j['status']=='running' for j in r('GET','/jobs',t=tc)[1]): return written(p)
            time.sleep(.3)
    four=[{'title':'1','lessons':[{'title':f'L{i}'} for i in range(4)]},{'title':'2','lessons':[{'title':'other'}]}]
    def chain(title,**x):
        p=course(tc,c,title=title,modules=four,useSources=False,**x); return p['id'],[l['id'] for l in p['modules'][0]['lessons']]
    c1,ls=chain('Chain'); r('POST','/jobs',{'kind':'content','planId':c1,'targetId':ls[1]},tc); ck('writes one ahead and stops',settle(c1)==[False,True,True,False],written(c1)); ck('other modules are left alone','contentParts' not in r('GET','/plans/'+c1,t=tc)[1]['modules'][1]['lessons'][0])
    r('POST','/jobs',{'kind':'content','planId':c1,'targetId':ls[1]},tc); ck('an existing lesson starts nothing',settle(c1)==[False,True,True,False]); r('POST','/jobs',{'kind':'content','planId':c1,'targetId':ls[0]},tc); ck('skips nothing when the next is written',settle(c1)==[True,True,True,False]); r('POST','/jobs',{'kind':'content','planId':c1,'targetId':ls[3]},tc); ck('last lesson does not spill into the next module',settle(c1)==[True]*4 and 'contentParts' not in r('GET','/plans/'+c1,t=tc)[1]['modules'][1]['lessons'][0])
    c2,ls=chain('Off',autoWrite=False); r('POST','/jobs',{'kind':'content','planId':c2,'targetId':ls[0]},tc); ck('can be turned off',settle(c2)==[True,False,False,False],written(c2))
    c3,ls=chain('Stop'); s,j=r('POST','/jobs',{'kind':'content','planId':c3,'targetId':ls[0]},tc); wait(j['id'],tc); r('PUT',f'/plans/{c3}/settings',{'autoWrite':False},tc); ck('never more than one ahead',settle(c3) in([True,True,False,False],[True,False,False,False]),written(c3)); with_two=chain('Join'); s,j=r('POST','/jobs',{'kind':'content','planId':with_two[0],'targetId':with_two[1][0]},tc); wait(j['id'],tc); r('POST','/jobs',{'kind':'content','planId':with_two[0],'targetId':with_two[1][1]},tc); ck('opening the one being written does not restart the chain',settle(with_two[0])==[True,True,False,False],written(with_two[0]))
    c4,ls=chain('Del'); s,j=r('POST','/jobs',{'kind':'content','planId':c4,'targetId':ls[0]},tc); r('DELETE','/plans/'+c4,t=tc); time.sleep(3); ck('deleting the course stops it',r('GET','/plans/'+c4,t=tc)[0]==404 and r('GET','')[0]==200)
    ahead=lambda p,b,tok=tc: r('POST',f'/plans/{p}/ahead',b,tok)
    def hasquiz(p): return bool(r('GET','/plans/'+p,t=tc)[1]['modules'][0].get('quiz'))
    two=[{'title':'A','lessons':[{'title':'x','contentParts':[{'type':'explanation','content':'c'}]},{'title':'y'},{'title':'z'}]},{'title':'B'},{'title':'C'}]
    p5=course(tc,c,title='Ahead',modules=two,useSources=False); i5=p5['id']; l5=[l['id'] for l in p5['modules'][0]['lessons']]; m5=[m['id'] for m in p5['modules']]
    ck('ahead is private',ahead(i5,{'lessonId':l5[0]},ta)[0]==404 and r('POST',f'/plans/{i5}/ahead',{'lessonId':l5[0]})[0]==401); ck('ahead with nonsense does nothing',ahead(i5,{})==(200,None) and ahead(i5,{'lessonId':L[0]})==(200,None) and ahead(i5,{'moduleId':'x'})==(200,None))
    ck('quiz page prepares nothing before the lessons are done',ahead(i5,{'moduleId':m5[0]})==(200,None))
    with T(6) as ex: got=list(ex.map(lambda i:ahead(i5,{'lessonId':l5[0]})[1]['id'],range(6)))
    ck('opening a lesson writes the next, once',len(set(got))==1 and settle(i5)==[True,True,False],written(i5)); ahead(i5,{'lessonId':l5[0]}); ck('opening it again writes nothing',settle(i5)==[True,True,False])
    ahead(i5,{'lessonId':l5[1]}); ck('opening that one writes the one after',settle(i5)==[True,True,True] and not hasquiz(i5)); ahead(i5,{'lessonId':l5[2]}); settle(i5); ck('the last lesson prepares the quiz',hasquiz(i5) and not r('GET','/plans/'+i5,t=tc)[1]['modules'][1]['lessons'])
    for x in l5: r('POST',f'/plans/{i5}/lessons/{x}/complete',{},tc)
    ahead(i5,{'moduleId':m5[0]}); settle(i5); ms=r('GET','/plans/'+i5,t=tc)[1]['modules']; ck('the quiz prepares the next module and its first lesson only',len(ms[1]['lessons'])==1 and bool(ms[1]['lessons'][0].get('contentParts')) and not ms[2]['lessons'],ms[1:])
    p6=course(tc,c,title='Finish',modules=[{'title':'A','lessons':[{'title':str(k),**({'contentParts':[{'type':'explanation','content':'c'}]} if k<2 else {})} for k in range(5)]}],useSources=False); i6=p6['id']; l6=[l['id'] for l in p6['modules'][0]['lessons']]
    fin=lambda k:r('POST',f'/plans/{i6}/lessons/{l6[k]}/complete',{},tc)
    for k,w in((0,[1,1,1,0,0]),(1,[1,1,1,1,0]),(2,[1,1,1,1,1])): fin(k); ck(f'finishing lesson {k+1} writes the one after the next',settle(i6)==[bool(x) for x in w],written(i6))
    fin(3); settle(i6); ck('finishing the second to last prepares the quiz',hasquiz(i6))
    i5=[p['id'] for p in r('GET',f'/users/{c}/plans',t=tc)[1] if p['title']=='Ahead'][0]; ms=r('GET','/plans/'+i5,t=tc)[1]['modules']
    r('PUT',f'/plans/{i5}/settings',{'autoWrite':False},tc); ck('off means off',ahead(i5,{'lessonId':ms[1]['lessons'][0]['id']})==(200,None))
    made=[r('POST','/jobs',{'kind':'plan','topic':f'many {i}'},ta) for i in range(5)]; ck('three at a time',[s for s,_ in made]==[202,202,202,429,429],[s for s,_ in made])
    for s,j in made[:3]: wait(j['id'],ta)
    for p in r('GET',f'/users/{a}/plans',t=ta)[1]:
        if p['id']!=pid: r('DELETE','/plans/'+p['id'],t=ta)
# Only in the test copy: the tutor must not see another person's lesson.
if os.environ.get('BASE'):
    ask=lambda tok: str(r('POST','/ai/chat',{'planId':pid,'lessonId':L[0],'messages':[{'role':'user','text':'hi'}]},tok)[1])
    ck('tutor sees your own lesson','I can see' in ask(ta)); ck('tutor hides other lessons','I can see' not in ask(tb) and 'Hel' in ask(tb)); ck('tutor needs sign-in',r('POST','/ai/chat',{'planId':pid,'messages':[]})[0]==401)
# invite flow
# The answer to an invite is the same neutral wording whatever happened; the invitee finds it in their own list.
pending=lambda plan,t:[x for x in r('GET','/invitations',t=t)[1] if x['planId']==plan]
s,i=r('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'smoketest-b-'+TAG+'@example.invalid'},ta); ck('invite',s==201); ck('invite answer reveals nothing',set(i)=={'message'},i); i=pending(pid,tb)[0]; ck('A cannot accept',r('PUT','/invitations/'+i['id'],{'status':'accepted'},ta)[0]>=400); ck('bad status',r('PUT','/invitations/'+i['id'],{'status':'x'},tb)[0]==400); ck('B accepts',r('PUT','/invitations/'+i['id'],{'status':'accepted'},tb)[0]==204); mb1=r('GET','/plans/'+pid,t=tb)[1]['modules'][0]; ck('B reads content, not A progress','contentParts' in mb1['lessons'][0] and not mb1['quizPassed'] and 'quizScore' not in mb1 and not any(l['completed'] for l in mb1['lessons']),mb1); r('POST',f'/plans/{pid}/lessons/{L[1]}/complete',{},tb); r('POST',quiz+'/result',{'answers':[0]*10},tb); ck('progress is separate',[l['completed'] for l in one(tb)['lessons']]==[False,True] and not one(tb)['quizPassed'] and one(ta)['quizPassed'] and all(l['completed'] for l in one(ta)['lessons']));
ck('a member\'s typed email gets the neutral answer',r('POST',f'/plans/{pid}/invitations',{'inviteeEmail':'smoketest-b-'+TAG+'@example.invalid'},ta)==(201,{'message':'If they have an account and accept invites, they’ll see it in their Invitations.'}))
ck('collaborator cannot change settings',r('PUT',f'/plans/{pid}/settings',{'useSources':True},tb)[0]==403); bl=r('GET','/plans/'+pid,t=tb)[1]['modules'][0]['lessons'][0]['id']; ck('collaborator cannot update a lesson',r('POST','/jobs',{'kind':'refresh','planId':pid,'targetId':bl},tb)[0]==403 and r('POST',f'/plans/{pid}/lessons/{bl}/restore',{},tb)[0]==403);
s,ex=r('GET',f'/users/{b}/export',t=tb); ck('export has only own plans',[p['id'] for p in ex['plans']]==[pbid],ex);
s,ex=r('GET',f'/users/{a}/export',t=ta); r('POST',f'/users/{a}/import',ex,ta); ip=[p for p in r('GET',f'/users/{a}/plans',t=ta)[1]][0]; ck('backup round trip',ip['id']!=pid and ip['modules'][0]['quizPassed'] and ip['modules'][0]['quizScore']==70 and len(ip['modules'][0]['quiz'])==10 and all(l['completed'] for l in ip['modules'][0]['lessons']) and ip['modules'][0]['lessons'][0]['contentParts'][0]['content']=='first',ip); pid=ip['id']; ck('import removed the old plan',r('GET',f'/plans/{pl["id"]}',t=tb)[0]==404); ck('B cannot delete',r('DELETE','/plans/'+pid,t=tb)[0]==404)
# transcripts: a frozen record of chosen courses, with a public link the owner can withdraw
def reg(k):
    x=r('POST','/auth/register',{'name':f'tr-{k}-{TAG}','email':f'smoketest-tr{k}-{TAG}@example.invalid','password':P})[1]; return x['user']['id'],x['token'],x['user']['email']
(d,td,de),(e,te,ee)=reg('d'),reg('e')
ck('transcript_requires_auth',r('POST','/transcripts',{'planIds':[]})[0]==401 and r('GET','/transcripts')[0]==401 and r('DELETE','/transcripts/abcdefghijkl')[0]==401 and r('GET','/transcripts/courses')[0]==401)
evil='<img src=x onerror=alert(1)>'
pd=course(td,d,title=evil,modules=[{'title':'m1','description':'d','quiz':Q,'lessons':[{'title':'L','contentParts':[{'type':'explanation','content':'c'}]}]},{'title':'m2','description':'d','quiz':Q}])
dm1,dm2=[m['id'] for m in pd['modules']]
r('POST',f'/plans/{pd["id"]}/lessons/{pd["modules"][0]["lessons"][0]["id"]}/complete',{},td)
r('POST',f'/plans/{pd["id"]}/modules/{dm1}/quiz/result',{'answers':[1]*8+[0]*2},td)
pe=course(te,e,title='E course',modules=[{'title':'x','description':'d','quiz':Q}])
ck('transcript_rejects_foreign_course',r('POST','/transcripts',{'planIds':[pe['id']]},td)[0]==403)
ck('transcript_rejects_empty',r('POST','/transcripts',{'planIds':[]},td)[0]==400 and r('POST','/transcripts',{'planIds':'x'},td)[0]==400)
s,el=r('GET','/transcripts/courses',t=td); ck('transcript courses listed',s==200 and [c['id'] for c in el]==[pd['id']] and el[0]['title']==evil,el)
s,t1=r('POST','/transcripts',{'planIds':[pd['id']]},td); ck('transcript issued',s==201 and len(t1.get('code',''))==12,(s,t1))
s,pub=r('GET','/transcripts/'+t1['code']); txt=json.dumps(pub)
ck('transcript_public_has_no_ids',s==200 and de not in txt and d not in txt and 'plan-' not in txt and 'mod-' not in txt and 'les-' not in txt,txt[:400])
c0=pub['data']['courses'][0]
ck('transcript_escapes_html',c0['title']==evil,c0['title'])
ck('transcript content',pub['data']['name']==f'tr-d-{TAG}' and c0['modules'][0]['bestScore']==80 and c0['modules'][0]['passed'] and c0['modules'][0]['passedAt'] and c0['modules'][1]['bestScore'] is None and pub['data']['summary']['quizAverage']==80 and pub['data']['summary']['modulesPassed']==1 and c0['status']=='in_progress' and c0['percent']==50,pub['data'])
for bad_code in('..%2Fx','zzz','A'*12): ck('transcript_bad_code_404 '+bad_code,r('GET','/transcripts/'+bad_code)[0]==404)
r('POST',f'/plans/{pd["id"]}/modules/{dm2}/quiz/result',{'answers':[1]*10},td)
ck('snapshot_is_frozen',r('GET','/transcripts/'+t1['code'])[1]==pub)
first=c0['modules'][0]['passedAt']
r('POST',f'/plans/{pd["id"]}/modules/{dm1}/quiz/result',{'answers':[1]*10},td)
s,t2=r('POST','/transcripts',{'planIds':[pd['id']]},td); c2=r('GET','/transcripts/'+t2['code'])[1]['data']['courses'][0]
ck('pass_date_set_once',c2['modules'][0]['passedAt']==first and c2['modules'][0]['bestScore']==100 and c2['status']=='completed',c2)
ck('transcripts listed',[x['code'] for x in r('GET','/transcripts',t=td)[1]]==[t2['code'],t1['code']] and r('GET','/transcripts',t=te)[1]==[])
ck('other_user_cannot_withdraw',r('DELETE','/transcripts/'+t1['code'],t=te)[0]==404 and r('GET','/transcripts/'+t1['code'])[0]==200)
ck('withdrawn_is_gone',r('DELETE','/transcripts/'+t1['code'],t=td)[0]==204 and r('GET','/transcripts/'+t1['code'])[0]==404 and t1['code'] not in json.dumps(r('GET','/transcripts',t=td)[1]))
r('POST',f'/plans/{pd["id"]}/invitations',{'inviteeEmail':ee},td); i=pending(pd['id'],te)[0]; r('PUT','/invitations/'+i['id'],{'status':'accepted'},te)
r('POST',f'/plans/{pd["id"]}/lessons/{pd["modules"][0]["lessons"][0]["id"]}/complete',{},te)
s,t3=r('POST','/transcripts',{'planIds':[pd['id']]},te); c3=r('GET','/transcripts/'+t3.get('code','x'))[1]
ck('collaborator_gets_own_scores',s==201 and all(m['bestScore'] is None and not m['passed'] for m in c3['data']['courses'][0]['modules']) and c3['data']['name']==f'tr-e-{TAG}',c3)
f,tf,_=reg('f')
pk=course(tf,f,title='Locked',modules=[{'title':'A','description':'d','quiz':Q,'lessons':[{'title':'a'}]},{'title':'B','description':'d','lessons':[{'title':'b'}]},{'title':'C','description':'d','lessons':[{'title':'c'}]}])
r('POST',f'/plans/{pk["id"]}/lessons/{pk["modules"][0]["lessons"][0]["id"]}/complete',{},tf)
s,tk=r('POST','/transcripts',{'planIds':[pk['id']]},tf); km=r('GET','/transcripts/'+tk['code'])[1]['data']['courses'][0]['modules']
ck('locked modules are not started',[m['started'] for m in km]==[True,False,False],km); r('DELETE','/transcripts/'+tk['code'],t=tf)
pi=course(tf,f,title='Imported',modules=[{'title':'A','description':'d','quiz':Q,'quizPassed':True,'quizScore':90,'lessons':[{'title':'a','completed':True}]}])
r('POST',f'/plans/{pi["id"]}/modules/{pi["modules"][0]["id"]}/quiz/result',{'answers':[1]*10},tf)
s,ti=r('POST','/transcripts',{'planIds':[pi['id']]},tf); ri=r('GET','/transcripts/'+ti['code'])[1]['data']
ck('old pass keeps no date after a retake',ri['courses'][0]['modules'][0]['passedAt'] is None and ri['courses'][0]['modules'][0]['bestScore']==100,ri['courses'][0]['modules'][0])
ck('learning since is the study day, not midnight in some zone',ri['learningSince'] is not None and ri['learningSince']%86400000==43200000,ri['learningSince'])
codes=[r('POST','/transcripts',{'planIds':[pe['id']]},te)[0] for _ in range(20)]
ck('transcript_rate_limited',codes[:19]==[201]*19 and codes[-1]==429,codes)
codes=[r('POST','/auth/login',{'email':'rl-'+TAG+'@example.invalid','password':'x'})[0] for _ in range(12)]; ck('login limit',codes[0]==401 and codes[-1]==429,codes)
# Help desk: at most 60 messages a day per person (first messages included); the badge count is all /help/unread gives.
s,hr=r('POST','/help',{'kind':'idea','text':'one'},td); ck('report sent',s==201,hr)
adds=[r('POST','/help/'+hr['id']+'/messages',{'text':'more'},td)[0] for _ in range(60)]
ck('help messages: 60 a day',adds[:59]==[200]*59 and adds[59]==400,adds)
ck('a missing report is not found, even at the cap',r('POST','/help/help-none/messages',{'text':'x'},td)[0]==404)
ck('help unread is only your count',set(r('GET','/help/unread',t=td)[1])=={'count'})
# Kokoro voices (the test copy's fake speech service): signed in only, known voices, sensible text, a limit.
def speak(b,t=None):
    q=urllib.request.Request(U+'/tts',data=json.dumps(b).encode(),method='POST',headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})})
    try: x=urllib.request.urlopen(q,timeout=30)
    except urllib.error.HTTPError as e: x=e
    return x.status,x.headers.get('Content-Type',''),len(x.read())
ck('voices need sign-in',r('GET','/tts/voices')[0]==401)
s,v=r('GET','/tts/voices',t=tf); ck('Kokoro voices are listed',s==200 and [x['id'] for x in v.get('voices',[])]==['af_heart','bm_george'],v)
ck('speech needs sign-in',speak({'text':'Hi.','voice':'af_heart'})[0]==401)
s,mime,n=speak({'text':'Hello there.','voice':'af_heart'},tf); ck('a paragraph becomes audio',s==200 and mime.startswith('audio/') and n>1000,(s,mime,n))
ck('an unknown voice is refused',speak({'text':'Hi.','voice':'nope'},tf)[0]==400)
ck('no text, or too much, is refused',speak({'text':'  ','voice':'af_heart'},tf)[0]==400 and speak({'text':'x'*501,'voice':'af_heart'},tf)[0]==400 and speak({'text':'x '*250,'voice':'af_heart'},tf)[0]==200)
# At most 4 at once for one person (the speech service makes one at a time, for everyone).
import threading
FAKE=os.environ.get('BASE','http://127.0.0.1:8095')
urllib.request.urlopen(FAKE+'/tts-slow')
try:
    at_once=[]; ths=[threading.Thread(target=lambda k=k: at_once.append(speak({'text':f'At once {k}.','voice':'af_heart'},tf)[0])) for k in range(6)]
    [x.start() for x in ths]; [x.join() for x in ths]
finally: urllib.request.urlopen(FAKE+'/tts-fast')
ck('4 at once for one person, then wait',sorted(at_once)==[200]*4+[429]*2,sorted(at_once))
asked=11  # the 1 + 1 + 3 above and these 6, all counted towards the quarter-hour limit
codes=[speak({'text':'Hi.','voice':'af_heart'},tf)[0] for _ in range(300)]
ck('300 parts in 15 minutes, then a pause',429 in codes and codes.index(429)==300-asked and set(codes[:300-asked])=={200},codes[300-asked-3:300-asked+2])
ck('the projects list loads',r('GET','/projects',t=td)[0]==200,r('GET','/projects',t=td))
ck('alive',r('GET','')[0]==200)
import os
if os.environ.get('TOKEN_FILE'): open(os.environ['TOKEN_FILE'],'w').write(ta)
print('FAILED',bad)
sys.exit(1 if bad else 0)
