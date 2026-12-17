"""Sends a 95 MB PDF in pieces, as the page does, and waits until it is read. Arguments: the app's address, a sign-in token."""
import json,sys,time,urllib.request
base,token=sys.argv[1]+'/api',sys.argv[2]
def r(method,path,body=None):
    raw=isinstance(body,bytes)
    req=urllib.request.Request(base+path,data=body if raw else json.dumps(body).encode() if body is not None else None,method=method,headers={'Authorization':'Bearer '+token,'Content-Type':'application/octet-stream' if raw else 'application/json'})
    with urllib.request.urlopen(req,timeout=120) as x: data=x.read(); return json.loads(data) if data else None
line=b"BT /F 10 Tf 40 700 Td 14 TL "+b"(Leaves turn light, water and air into sugar, and the plant lives on that sugar.) ' "*5+b"ET"
pad=b'x'*95_000_000
objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 1 /Kids [4 0 R] >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
 b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 700 792] /Contents 5 0 R /Resources << /Font << /F 3 0 R >> >> >>',
 b'<< /Length %d >>\nstream\n%s\nendstream'%(len(line),line),b'<< /Length %d >>\nstream\n%s\nendstream'%(len(pad),pad)]
out=bytearray(b'%PDF-1.5\n'); at=[]
for i,o in enumerate(objs): at.append(len(out)); out+=b'%d 0 obj\n'%(i+1)+o+b'\nendobj\n'
xref=len(out)
out+=b'xref\n0 7\n0000000000 65535 f \n'+b''.join(b'%010d 00000 n \n'%a for a in at)+b'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%xref
up=r('POST','/materials/uploads',{'name':'Big book.pdf','size':len(out)})
step=up['pieceBytes']
for i in range(0,len(out),step): r('PUT',f"/materials/uploads/{up['id']}/{i//step}",bytes(out[i:i+step]))
m=r('POST',f"/materials/uploads/{up['id']}/finish",{})
end=time.time()+120
while m['status']=='reading' and time.time()<end: time.sleep(1); m=r('GET','/materials/'+m['id'])
print(m)
sys.exit(0 if m['status']=='ready' and m.get('pages')==1 else 1)
