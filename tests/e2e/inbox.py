"""Learner Inbox: privacy, permissions, limits, group sends, notices, and the old DM endpoints.
Arguments: the docker compose command for the test copy (used to make an admin and read tables)."""
import json,os,random,subprocess,sys,urllib.error,urllib.request
U=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}/api"
def r(m,p,b=None,t=None):
    req=urllib.request.Request(U+p,data=json.dumps(b).encode() if b is not None else None,method=m,headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})})
    try:
        with urllib.request.urlopen(req,timeout=60) as x: body=x.read(); return x.status,json.loads(body) if body else None
    except urllib.error.HTTPError as x:
        body=x.read()
        try: return x.code,json.loads(body or b'{}')
        except ValueError: return x.code,{}
dc=sys.argv[1:]
def sql(q,out=False):
    p=subprocess.run(dc+['exec','-T','db','sh','-c',f'MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -h127.0.0.1 -ulearning learning_ai_db -e "{q}"'],check=True,capture_output=True,text=True)
    return p.stdout.strip()
bad=0
def ck(name,ok,info=''):
    global bad; bad+=0 if ok else 1; print('PASS' if ok else 'FAIL',name,'' if ok else str(info)[:300])
TAG=random.randrange(10**9)
def person(n):
    s,u=r('POST','/auth/register',{'name':f'Inbox {n}','email':f'inbox-{n}-{TAG}@example.invalid','password':'throwaway12'})
    assert s==201,(s,u); return u['user']['id'],u['token']
(adm,ta),(l1,t1),(l2,t2),(l3,t3)=person('admin'),person('one'),person('two'),person('three')
sql(f"UPDATE users SET isAdmin=1 WHERE id='{adm}'")
ids=lambda tok,view='inbox': [t['id'] for t in r('GET',f'/inbox/threads?view={view}',t=tok)[1]]
unread=lambda tok: r('GET','/inbox/unread',t=tok)[1]['count']
try:
    r('PUT','/admin/features',{'learnerConversations':True},ta)  # start from the default
    # Learners write to admins only.
    s,j=r('POST','/inbox/threads',{'to':{'userId':l2},'subject':'hi','body':'hello'},t1); ck('learner cannot message a learner',s==403,(s,j))
    before=unread(ta)
    s,j=r('POST','/inbox/threads',{'to':{'userId':adm},'subject':'Question','body':'How do I start?'},t1)
    ck('learner can message an admin',s==201 and len(j['threadIds'])==1,(s,j)); q=j['threadIds'][0]
    ck('admin sees it unread',unread(ta)==before+1,(before,unread(ta)))
    ck('learner cannot read another\'s thread',r('GET',f'/inbox/threads/{q}',t=t2)[0]==404)
    ck('learner cannot reply in another\'s thread',r('POST',f'/inbox/threads/{q}/messages',{'body':'x'},t2)[0]==404)
    s,j=r('POST',f'/inbox/threads/{q}/messages',{'body':'Start with module 1.'},ta); ck('admin replies',s==201,(s,j))
    msgs=r('GET',f'/inbox/threads/{q}',t=t1)[1]['messages']; ck('reply reaches the learner',[m['body'] for m in msgs]==['How do I start?','Start with module 1.'],msgs)
    ck('reading clears unread',q not in ids(t1,'unread'))
    # Flags move the thread between views.
    r('PATCH',f'/inbox/threads/{q}',{'starred':True},t1); ck('star',q in ids(t1,'starred'))
    r('PATCH',f'/inbox/threads/{q}',{'archived':True},t1); ck('archive',q in ids(t1,'archived') and q not in ids(t1))
    r('PATCH',f'/inbox/threads/{q}',{'unread':True},t1); ck('mark unread',q in ids(t1,'unread'))
    r('POST',f'/inbox/threads/{q}/messages',{'body':'And then?'},ta); ck('a new message un-archives',q in ids(t1) and q not in ids(t1,'archived'))
    ck('sent view has my conversation',q in ids(t1,'sent'))
    # Limits.
    s,j=r('POST','/inbox/threads',{'to':{'userId':adm},'subject':'s'*300,'body':'b'*5000},t1)
    th=r('GET',f'/inbox/threads/{j["threadIds"][0]}',t=t1)[1]; ck('subject over 150 and body over 4000 are cut',len(th['thread']['subject'])==150 and len(th['messages'][0]['body'])==4000,(s,j))
    ck('empty body',r('POST','/inbox/threads',{'to':{'userId':adm},'subject':'x','body':'  '},t1)[0]==400)
    ck('empty reply',r('POST',f'/inbox/threads/{q}/messages',{'body':''},t1)[0]==400)
    codes=[r('POST','/inbox/threads',{'to':{'userId':adm},'subject':f'n{i}','body':'b'},t1)[0] for i in range(9)]
    ck('eleventh new conversation in a day is refused',codes[:8]==[201]*8 and codes[8]==429,codes)
    ck('old DM route counts toward the daily limit',r('POST',f'/chat/dm/{adm}',{'content':'sneaky'},t1)[0]==429)
    ck('replies are not limited',r('POST',f'/inbox/threads/{q}/messages',{'body':'still here'},t1)[0]==201)
    # The site switch.
    r('PUT','/admin/features',{'learnerConversations':False},ta)
    s,j=r('POST','/inbox/threads',{'to':{'userId':adm},'subject':'x','body':'y'},t2); ck('setting off refuses learners',s==403 and j.get('message'),(s,j))
    ck('recipients say learners cannot start',r('GET','/inbox/recipients',t=t2)[1].get('canStart') is False)
    ck('recipients list no admins when learners cannot start',r('GET','/inbox/recipients',t=t2)[1].get('admins')==[])
    ck('setting off: old DM route refuses a new learner conversation',r('POST',f'/chat/dm/{adm}',{'content':'x'},t2)[0]==403)
    ck('admins still can',r('POST','/inbox/threads',{'to':{'userId':l2},'subject':'x','body':'y'},ta)[0]==201)
    r('PUT','/admin/features',{'learnerConversations':True},ta)
    ck('features report the switch',r('GET','/admin/features',t=ta)[1].get('learnerConversations') is True)
    rec=r('GET','/inbox/recipients',t=t2)[1]; ck('learners see admins without emails',any(a['id']==adm for a in rec['admins']) and 'email' not in json.dumps(rec),rec)
    # A cohort send makes private copies.
    r('POST',f'/users/{adm}/import',{'plans':[{'topic':'t','title':'Inbox Course','modules':[{'title':'m','description':'d'}]}]},ta)
    pid=[p for p in r('GET',f'/users/{adm}/plans',t=ta)[1] if p['title']=='Inbox Course'][0]['id']
    s,c=r('POST','/admin/cohorts',{'name':f'Inbox cohort {TAG}','planId':pid,'memberIds':[l2,l3]},ta); cid=c.get('id'); ck('cohort made',s in (200,201) and cid,(s,c))
    s,j=r('POST','/inbox/threads',{'to':{'cohortId':cid},'subject':'Week 1','body':'Welcome all'},ta)
    ck('admin cohort send makes private copies',s==201 and len(j['threadIds'])==2,(s,j))
    mine=[t for t in r('GET','/inbox/threads?view=sent',t=ta)[1] if t['subject']=='Week 1']
    ck('each sent copy names its learner',sorted((t.get('with') or {}).get('id','') for t in mine)==sorted([l2,l3]) and all(t['with']['name'] for t in mine),mine)
    a2=[t for t in r('GET','/inbox/threads',t=t2)[1] if t['subject']=='Week 1']; a3=[t for t in r('GET','/inbox/threads',t=t3)[1] if t['subject']=='Week 1']
    ck('each learner has one copy',len(a2)==1 and len(a3)==1 and a2[0]['id']!=a3[0]['id'],(a2,a3))
    full=json.dumps(r('GET',f'/inbox/threads/{a2[0]["id"]}',t=t2)[1]); ck('a copy never names the other learner',l3 not in full and 'Inbox three' not in full)
    r('POST',f'/inbox/threads/{a2[0]["id"]}/messages',{'body':'Thanks!'},t2)
    ck('reply reaches only the sender','Thanks!' not in json.dumps(r('GET',f'/inbox/threads/{a3[0]["id"]}',t=t3)[1]))
    # Old DM endpoint lands in the pair thread.
    s,_=r('POST',f'/chat/dm/{l3}',{'content':'old path'},ta); ck('old DM endpoint still sends',s==201,s)
    pair=[t for t in r('GET','/inbox/threads',t=t3)[1] if t['subject']=='Messages with Inbox three']
    ck('old DM endpoint lands in the pair thread',len(pair)==1 and pair[0]['snippet']=='old path',pair)
    ck('old DM read still works',[m['content'] for m in r('GET',f'/chat/dm/{adm}',t=t3)[1]][-1:]==['old path'])
    r('PUT','/admin/features',{'learnerConversations':False},ta)
    ck('setting off: a learner can still reply on the old DM route',r('POST',f'/chat/dm/{adm}',{'content':'thanks'},t3)[0]==201)
    r('PUT','/admin/features',{'learnerConversations':True},ta)
    # Notices from the app.
    notes=lambda tok,kind: [t for t in r('GET','/inbox/threads?view=inbox',t=tok)[1] if t['kind']=='notice' and t['noticeType']==kind]
    ck('cohort add posts a notice',any(t['subject']==f'Added to cohort: Inbox cohort {TAG}' for t in notes(t2,'cohort')),notes(t2,'cohort'))
    dm_before=sql("SELECT COUNT(*) FROM direct_messages")
    s,_=r('POST',f'/admin/cohorts/{cid}/nudge',{'message':'Keep going!'},ta)
    rem=[t for t in notes(t3,'cohort') if t['subject']=='Cohort reminder: Inbox Course']
    ck('nudge posts a cohort notice and no DM',s==200 and len(rem)==1 and rem[0]['snippet']=='Keep going!' and sql("SELECT COUNT(*) FROM direct_messages")==dm_before,(s,rem))
    ck('a notice cannot be replied to',r('POST',f'/inbox/threads/{rem[0]["id"]}/messages',{'body':'x'},t3)[0]==400)
    ov=lambda body: r('PUT','/admin/gradebook/override',{'planId':pid,'userId':l2,**body},ta)[0]
    grade=lambda: [t for t in notes(t2,'grade')]+[t for t in r('GET','/inbox/threads?view=archived',t=t2)[1] if t['noticeType']=='grade']
    ck('override saves',ov({'overrideScore':87,'feedback':'Solid work'}) in (200,204))
    g=grade(); ck('grade override posts a notice',len(g)==1 and g[0]['subject']=='Grade updated: Inbox Course' and g[0]['unread'],g)
    body=r('GET',f'/inbox/threads/{g[0]["id"]}',t=t2)[1]['messages']
    ck('grade notice shows score, letter and feedback',body[0]['body']=='Score: 87% (B)\nFeedback: Solid work',body)
    ov({'overrideScore':87,'feedback':'Solid work'}); ck('same override twice posts once',len(r('GET',f'/inbox/threads/{g[0]["id"]}',t=t2)[1]['messages'])==1)
    r('PATCH',f'/inbox/threads/{g[0]["id"]}',{'archived':True},t2)
    ov({'overrideScore':87,'feedback':'Even better now'}); g2=grade()
    ck('feedback change appends to the same notice',len(g2)==1 and g2[0]['id']==g[0]['id'] and g2[0]['unread'] and not g2[0]['archived'] and len(r('GET',f'/inbox/threads/{g[0]["id"]}',t=t2)[1]['messages'])==2,g2)
    ov({'overrideScore':'','feedback':''}); ck('clearing posts nothing',len(r('GET',f'/inbox/threads/{g[0]["id"]}',t=t2)[1]['messages'])==2)
    ov({'feedback':'Feedback only'}); last=r('GET',f'/inbox/threads/{g[0]["id"]}',t=t2)[1]['messages'][-1]['body']
    ck('feedback without a score shows no score',last=='Feedback: Feedback only',last)
    s,_=r('POST',f'/plans/{pid}/invitations',{'inviteeEmail':f'inbox-one-{TAG}@example.invalid'},ta)
    inv=notes(t1,'invitation'); ck('invitation posts a notice',s in (200,201,204) and len(inv)==1 and inv[0]['subject']=='Course invitation: Inbox Course' and inv[0]['link']=='/invitations',(s,inv))
    conv=r('GET','/inbox/unread?kind=conversation',t=t2)[1]['count']; ck('the Messages count leaves out notices',1<=conv<unread(t2),(conv,unread(t2)))
    ck('the bell points to the Inbox',any(n.get('to')=='/inbox' for n in r('GET','/notifications',t=t3)[1]),r('GET','/notifications',t=t3)[1][:3])
except Exception as e:
    ck('ran to the end',False,repr(e))
finally:
    sql(f"DELETE FROM users WHERE id IN ('{adm}','{l1}','{l2}','{l3}')")
print('DONE',bad,'failed'); sys.exit(1 if bad else 0)
