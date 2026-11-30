"""A job survives the app being restarted while it runs."""
import json,os,subprocess,sys,time,urllib.request,random
U=f"http://127.0.0.1:{os.environ.get('LWA_TEST_PORT','8091')}/api"
def r(m,p,b=None,t=None):
    return json.loads(urllib.request.urlopen(urllib.request.Request(U+p,data=json.dumps(b).encode() if b else None,method=m,headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+t} if t else {})}),timeout=30).read())
e=f'restart{random.randrange(10**9)}@example.invalid'; u=r('POST','/auth/register',{'name':'x','email':e,'password':'throwaway12'}); t=u['token']
j=r('POST','/jobs',{'kind':'plan','topic':'Restart'},t); time.sleep(.4); a=time.time()
subprocess.run(sys.argv[1:],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); took=time.time()-a
for _ in range(60):
    try: x=r('GET','/jobs/'+j['id'],t=t); break
    except Exception: time.sleep(.5)
n=len(r('GET',f"/users/{u['user']['id']}/plans",t=t)[0]['modules'][0]['lessons']) if x['planId'] else 0
ok=x['status']=='done' and n==1
print('PASS' if ok else 'FAIL','job survives a restart',f'(restart waited {took:.1f}s)',x if not ok else ''); sys.exit(0 if ok else 1)
