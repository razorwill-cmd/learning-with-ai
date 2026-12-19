"""The quick review after a lesson: questions are written once, for a lesson that has been opened; answers are checked on
the server and become review cards and weak spots beside the quiz's own; only people on the course can use them; and
rewriting a lesson drops its questions. Arguments: the docker compose command for the test copy."""
import json,os,random,subprocess,sys,time,urllib.error,urllib.request
B=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}"; U=B+'/api'
def r(m,p,b=None,t=None):
    h={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})}
    req=urllib.request.Request(U+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers=h)
    try:
        with urllib.request.urlopen(req,timeout=60) as x: body=x.read(); return x.status,json.loads(body) if body else None
    except urllib.error.HTTPError as x:
        body=x.read()
        try: return x.code,json.loads(body or b'{}')
        except ValueError: return x.code,body[:200]
dc=sys.argv[1:]
def sql(q):
    return subprocess.run(dc+['exec','-T','db','sh','-c','MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -h127.0.0.1 -ulearning learning_ai_db'],input=q,check=True,capture_output=True,text=True).stdout.strip()
bad=0
def ck(name,ok,info=''):
    global bad; bad+=0 if ok else 1; print('PASS' if ok else 'FAIL',name,'' if ok else str(info)[:300],flush=True)
def person(name):
    _,u=r('POST','/auth/register',{'name':name,'email':f'quick{random.randrange(10**9)}@example.invalid','password':'throwaway12'})
    return u['token'],u['user']['id']
def calls(): return int(subprocess.run(dc+['exec','-T','backend','node','-e',"fetch('http://fake-ai:9000/count').then(x=>x.text()).then(console.log)"],check=True,capture_output=True,text=True).stdout)
def wait(get,done,secs=30):
    end=time.time()+secs
    while time.time()<end:
        x=get()
        if done(x): return x
        time.sleep(.5)
    return x
(to,uo),(tc,uc),(ts,us)=[person(f'Quick {k}') for k in ('Owner','Collaborator','Stranger')]
part=lambda t:[{'type':'explanation','header':'Text','content':t}]
quiz=[{'question':'Quiz question?','options':['Yes','No','Maybe','Never'],'correctOptionIndex':0,'explanation':'Yes.'}]
r('POST',f'/users/{uo}/import',{'plans':[{'topic':'Rust','title':'Quick course','autoWrite':False,'modules':[{'title':'Ownership','quiz':quiz,
  'lessons':[{'title':'First','concepts':['c'],'contentParts':part('Each value has one owner.')},{'title':'Second','concepts':['d'],'contentParts':part('Borrowing lends a value.')},{'title':'Unwritten','concepts':['e']}]}]}]},to)
plan=next(p for p in r('GET',f'/users/{uo}/plans',t=to)[1] if p['title']=='Quick course')
pid,mid=plan['id'],plan['modules'][0]['id']; l1,l2,l3=[l['id'] for l in plan['modules'][0]['lessons']]
sql(f"UPDATE learning_plans SET collaborators = JSON_ARRAY('{uc}') WHERE id = '{pid}'")
at=lambda l,x='': f'/plans/{pid}/lessons/{l}/quick-review{x}'

before=calls()
s,_=r('POST',at(l3,'/prepare'),{},to)
ck('a lesson that is not written gets no questions',s==204 and r('GET',at(l3),t=to)[1]=={'questions':[]},s)
for t in (to,tc,to): s,_=r('POST',at(l1,'/prepare'),{},t)
ck('preparing does not keep anyone waiting',s==204,s)
q=wait(lambda: r('GET',at(l1),t=to)[1],lambda x: x.get('questions'))['questions']
ck('opening a written lesson gets two or three questions',len(q)==3 and all(len(x['options'])==4 for x in q),q)
ck('with one AI call, however many people open it',calls()==before+1,(before,calls()))
r('POST',at(l1,'/prepare'),{},to); time.sleep(1)
ck('and none after that',calls()==before+1,calls())
ck('the right answers are not sent along','correct' not in json.dumps(q).lower() and 'explanation' not in json.dumps(q),q)
ck('nor with the course','One owner at a time' not in json.dumps(r('GET',f'/plans/{pid}',t=to)[1]))
ck('a stranger gets nothing',r('GET',at(l1),t=ts)[0] in (403,404) and r('POST',at(l1,'/0'),{'answer':'x'},ts)[0] in (403,404) and r('POST',at(l1,'/prepare'),{},ts)[0] in (403,404))
ck('nor does someone signed out',r('GET',at(l1))[0]==401)

RIGHT={'How many owners does a value have?':'One owner at a time','What does borrowing do?':'Lends the value','When is a value dropped?':'When its owner goes out of scope'}
ck('an answer that is not offered is refused',r('POST',at(l1,'/0'),{'answer':'Seven'},to)[0]==400 and r('POST',at(l1,'/0'),{},to)[0]==400)
ck('so is a question that is not there',r('POST',at(l1,'/7'),{'answer':'x'},to)[0]==404 and r('POST',at(l1,'/x'),{'answer':'x'},to)[0]==404)
s,a=r('POST',at(l1,'/0'),{'answer':RIGHT[q[0]['question']]},to)
ck('a right answer says so, with the reason',s==200 and a['correct'] is True and a['explanation'],(s,a))
wrong=next(o for o in q[1]['options'] if o!=RIGHT[q[1]['question']])
s,a=r('POST',at(l1,'/1'),{'answer':wrong},to)
ck('a wrong one gives the right answer',s==200 and a['correct'] is False and a['correctOption']==RIGHT[q[1]['question']],(s,a))
s,a=r('POST',at(l1,'/1'),{'answer':wrong},to)
cards=sql(f"SELECT position,stage,lapses FROM review_cards WHERE userId='{uo}' ORDER BY position")
ck('each answer leaves one card, and answering twice changes nothing',s==200 and cards=='1000\t1\t0\n1001\t0\t1',cards)
ck('only what is left is asked next time',[x['n'] for x in r('GET',at(l1),t=to)[1]['questions']]==[2])
ck('each person answers for themselves',len(r('GET',at(l1),t=tc)[1]['questions'])==3)

r('POST',f'/plans/{pid}/lessons/{l1}/complete',{},to)
look={c['lessonId']:c['strength'] for k in r('GET','/knowledge-graph',t=to)[1]['courses'] for c in k['concepts'] if c['planId']==pid}
ck('a miss marks its own lesson on the knowledge map, not the lessons after it',look.get(l1)=='weak' and 'weak' not in [v for k,v in look.items() if k!=l1] and look.get(l2)=='unstarted',look)
work=[(x['kind'],x['lessonId'],x['missed'],x['questions']) for x in r('GET','/learning/analytics',t=to)[1].get('needsWork',[]) if x['planId']==pid]
ck('and Analytics sends the learner back to that one',work==[('practice',l1,1,2)],work)

spots=r('GET','/weak-spots',t=to)[1]['items']
ck('the miss is a weak spot, by its own words',[(x['question'],x['answer'],x['moduleTitle'],x['missed']) for x in spots]==[(q[1]['question'],RIGHT[q[1]['question']],'Ownership',1)],spots)
s,e=r('POST',f'/weak-spots/{mid}/1001/explain',{},to)
ck('"Explain it" works on it',s==200,(s,e))
r('POST',f'/plans/{pid}/modules/{mid}/quiz/result',{'answers':[1]},to)
sql(f"UPDATE review_cards SET dueAt=1 WHERE userId='{uo}'")
rev=r('GET','/review',t=to)[1]
ck('Review brings back lesson and quiz questions together',rev['due']==3 and {c['question'] for c in rev['cards']}=={'Quiz question?',q[0]['question'],q[1]['question']},rev)
s,a=r('POST',f'/review/{mid}/1001',{'answer':RIGHT[q[1]['question']]},to)
ck('and answers to them count there',s==200 and a['correct'] is True and sql(f"SELECT stage FROM review_cards WHERE userId='{uo}' AND position=1001")=='1',(s,a))
ck('the quiz question still works',r('POST',f'/review/{mid}/0',{'answer':'Yes'},to)[1].get('correct') is True)
ck('the module quiz is not passed by any of this',not r('GET',f'/plans/{pid}',t=to)[1]['modules'][0].get('quizPassed'))

r('POST',at(l2,'/prepare'),{},tc); wait(lambda: r('GET',at(l2),t=tc)[1],lambda x: x.get('questions'))
r('POST',at(l2,'/0'),{'answer':RIGHT[q[0]['question']]},tc)
def refresh(l):
    s,j=r('POST','/jobs',{'kind':'refresh','planId':pid,'targetId':l},to)
    return wait(lambda: r('GET',f"/jobs/{j['id']}",t=to)[1],lambda x: x.get('status')!='running',60)
j=refresh(l1)
left=sql(f"SELECT userId='{uo}',position FROM review_cards c WHERE moduleId='{mid}' ORDER BY 1,2")
ck('rewriting a lesson drops its questions and cards, and no others',j.get('status')=='done' and r('GET',at(l1),t=to)[1]=={'questions':[]} and left=='0\t1010\n1\t0',(j,left))
ck('Review goes on without them',r('GET','/review',t=to)[0]==200 and r('GET','/weak-spots',t=to)[0]==200)
r('POST',at(l1,'/prepare'),{},to); wait(lambda: r('GET',at(l1),t=to)[1],lambda x: x.get('questions'))
r('POST',at(l1,'/0'),{'answer':RIGHT[q[0]['question']]},to)
s,_=r('POST',f'/plans/{pid}/lessons/{l1}/restore',{},to)
ck('so does switching to the other version',s==204 and r('GET',at(l1),t=to)[1]=={'questions':[]} and sql(f"SELECT COUNT(*) FROM review_cards WHERE moduleId='{mid}' AND position BETWEEN 1000 AND 1009")=='0')
print('QUICK-REVIEW FAILED',bad)
