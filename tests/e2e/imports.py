"""A course from the learner's own file: a 20 MB book arrives in pieces, only its owner can see or remove it, the
lesson's page references are checked against it, and an import cut off by a restart says so.
Arguments: the docker compose command for the test copy."""
import json,os,random,subprocess,sys,time,urllib.error,urllib.request
B=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}"; U=B+'/api'
def r(m,p,b=None,t=None):
    raw=isinstance(b,bytes)
    h={'Content-Type':'application/octet-stream' if raw else 'application/json',**({'Authorization':'Bearer '+t} if t else {})}
    req=urllib.request.Request(U+p,data=b if raw else json.dumps(b).encode() if b is not None else None,method=m,headers=h)
    try:
        with urllib.request.urlopen(req,timeout=60) as x: body=x.read(); return x.status,json.loads(body) if body else None
    except urllib.error.HTTPError as x:
        body=x.read()
        try: return x.code,json.loads(body or b'{}')
        except ValueError: return x.code,body[:200]
dc=sys.argv[1:]
def sql(q):
    return subprocess.run(dc+['exec','-T','db','sh','-c',f'MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -h127.0.0.1 -ulearning learning_ai_db -e "{q}"'],check=True,capture_output=True,text=True).stdout.strip()
bad=0
def ck(name,ok,info=''):
    global bad; bad+=0 if ok else 1; print('PASS' if ok else 'FAIL',name,'' if ok else str(info)[:300],flush=True)
def person(name):
    _,u=r('POST','/auth/register',{'name':name,'email':f'import{random.randrange(10**9)}@example.invalid','password':'throwaway12'})
    return u['token'],u['user']['id']
def wait(get,done,secs=90):
    end=time.time()+secs
    while time.time()<end:
        x=get()
        if done(x): return x
        time.sleep(1)
    return x

PAGES=['Chloroplasts hold chlorophyll, the green pigment that absorbs red and blue light during photosynthesis.',
 'Roots take up water and dissolved minerals through fine root hairs, which multiply the surface touching the soil.',
 'Stomata are small openings on leaves. Guard cells swell and shrink to open and close them, saving water at night. PAGEREFS.']  # the last word asks the fake AI for a lesson with page references
def pdf(padding):
    objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 3 /Kids [4 0 R 6 0 R 8 0 R] >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    for i,t in enumerate(PAGES):
        s=b"BT /F 10 Tf 40 700 Td 14 TL "+b''.join(b"(%s) ' "%l.encode() for l in [t]*3)+b'ET'
        objs+=[b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 700 792] /Contents %d 0 R /Resources << /Font << /F 3 0 R >> >> >>'%(5+2*i),b'<< /Length %d >>\nstream\n%s\nendstream'%(len(s),s)]
    objs.append(b'<< /Length %d >>\nstream\n%s\nendstream'%(padding,b'x'*padding))
    out=b'%PDF-1.5\n'; at=[]
    for i,o in enumerate(objs): at.append(len(out)); out+=b'%d 0 obj\n%s\nendobj\n'%(i+1,o)
    n=len(objs)+1
    return out+b'xref\n0 %d\n0000000000 65535 f \n'%n+b''.join(b'%010d 00000 n \n'%a for a in at)+b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%(n,len(out))
def send(data,name,t):
    s,u=r('POST','/materials/uploads',{'name':name,'size':len(data)},t)
    if s>=300: return s,u
    for i in range(0,len(data),u['pieceBytes']):
        s,x=r('PUT',f"/materials/uploads/{u['id']}/{i//u['pieceBytes']}",data[i:i+u['pieceBytes']],t)
        if s>=300: return s,x
    return r('POST',f"/materials/uploads/{u['id']}/finish",{},t)
(to,uo),(ts,us)=[person(f'Import {k}') for k in ('Owner','Stranger')]

s,_=r('POST','/materials/uploads',{'name':'big.pdf','size':100_000_001},to)
ck('a file over 100 MB is refused before it is sent',s==413,s)
s,_=r('POST','/materials/uploads',{'name':'a.pdf','size':10})
ck('sending a file needs a sign-in',s==401,s)
s,m=send(pdf(20_000_000),'Plants.pdf',to)
ck('a 20 MB book arrives through nginx in pieces',s<300,(s,m))
mid=m['id']
m=wait(lambda: r('GET',f'/materials/{mid}',t=to)[1],lambda x: x.get('status')!='reading')
ck('it is read, with its pages',m.get('status')=='ready' and m.get('pages')==3,m)
s,_=r('GET',f'/materials/{mid}',t=ts); s2,cur=r('GET','/materials/current',t=ts)
ck("a stranger can't see it",s==404 and not cur,(s,cur))
r('DELETE',f'/materials/{mid}',t=ts)
ck("a stranger can't remove it",r('GET',f'/materials/{mid}',t=to)[0]==200)
s,j=r('POST','/jobs',{'kind':'plan','topic':'Plants','materialId':mid},ts)
ck("a stranger can't build a course from it",s>=400,(s,j))

def job(body):
    s,j=r('POST','/jobs',body,to)
    return wait(lambda: r('GET',f"/jobs/{j['id']}",t=to)[1],lambda x: x.get('status') not in ('queued','running')) if s<300 else j
j=job({'kind':'plan','topic':'Plants','materialId':mid})
ck('a course is built from it',j.get('status')=='done',j)
plan=lambda: next(iter(r('GET',f'/users/{uo}/plans',t=to)[1]),{'modules':[]})
p=plan(); pid,mod=p['id'],p['modules'][0]['id']
j=job({'kind':'lessons','planId':pid,'targetId':mod})
lid=sql(f"SELECT id FROM plan_lessons WHERE moduleId = '{mod}' LIMIT 1")
j=job({'kind':'content','planId':pid,'targetId':lid})
ck('its lesson is written',j.get('status')=='done',j)
text=json.loads(sql(f"SELECT JSON_EXTRACT(contentParts, '\\$[0].content') FROM plan_lessons WHERE id = '{lid}'") or '""')
ck('a right page reference stays','during photosynthesis (p. 1).' in text,text)
ck('a wrong one is corrected to the page that says it','dissolved minerals (p. 2).' in text,text)
ck('a page that does not exist is gone','9999' not in text and 'at night' in text,text)
ck('the lesson is marked as checked',sql(f"SELECT referencesChecked FROM plan_lessons WHERE id = '{lid}'")=='1')
s,pg=r('GET',f'/plans/{pid}/material/pages/2',t=to)
ck('the page a reference points to opens',s==200 and 'root hairs' in json.dumps(pg),(s,pg))

left=sql("SELECT CONCAT('mat-',UUID())")
sql(f"INSERT INTO plan_materials (id,userId,name,text,createdAt,status,language) VALUES ('{left}','{uo}','Cut off.pdf','',UNIX_TIMESTAMP()*1000,'reading','eng')")
subprocess.run(dc+['restart','backend'],check=True,capture_output=True)
m=wait(lambda: r('GET',f'/materials/{left}',t=to)[1],lambda x: isinstance(x,dict) and x.get('status')=='failed',60)
ck('a file cut off by a restart says so',isinstance(m,dict) and m.get('status')=='failed' and 'restarted' in (m.get('message') or ''),m)
print('IMPORTS FAILED',bad)
