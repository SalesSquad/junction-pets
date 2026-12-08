import json,hashlib
from pathlib import Path
def sha(b):return hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
PINS=['129c24b3aebd3635edc8822dced49b55354ed215e1805706b7cd97913c10e961','6c79529a02a38e994df3afab2c7beefa2063794f1cf37cbe7d6571fb5f29795a']
s={tuple(d[k] for k in ('repository','revision','path')):d for d in json.load(open('sources.json'))}
out=[]; labels=[]
for i,name in enumerate(['exposed36','prospective20']):
 raw=Path(f'panel{i}.json').read_bytes()
 if sha(raw)!=PINS[i]:raise ValueError('panel digest')
 a=json.loads(raw); by={}
 for d in a['documents']:
  if d['origin']=='authored_synthetic_conflict_control': t=d['text']
  else:
   src=s[tuple(d[k] for k in ('repository','revision','path'))]; b=src['content'].encode()
   if len(b)!=d['sourceBytes'] or blob(b)!=d['gitBlob'] or src['blob']!=d['gitBlob'] or sha(b)!=d['sourceSha256']:raise ValueError('source digest '+d['id'])
   x=b[d['excerptStart']:d['excerptEnd']]
   if sha(x)!=d['excerptSha256']:raise ValueError('excerpt digest')
   t=x.decode()
  if len(t)>1600:raise ValueError('truncation not admitted')
  by[d['id']]={'id':d['id'],'partition':d['partition'],'text':t}
 for q in a['queries']:
  for ans in q['expected']['answers']:
   d=by[ans['documentId']]
   if d['partition']!=q['partition'] or d['text'].encode()[ans['startByte']:ans['endByte']].decode()!=ans['answer']:raise ValueError('answer span')
  labels.append({'panel':name,'id':q['id'],'locale':q['locale'],'partition':q['partition'],'expectedState':q['expected']['state'],'targetIds':[a['documentId'] for a in q['expected']['answers']]})
 out.append({'panel':name,'documents':list(by.values()),'queries':[{k:q[k] for k in ['id','partition','locale','question']} for q in a['queries']]})
for panel in out:
 print(panel['panel'],len(panel['documents']),len(panel['queries']))
 for d in panel['documents']: print(d['id'],len(d['text']),repr(d['text'][:100]))
b=json.dumps(out,ensure_ascii=False,separators=(',',':')).encode()
Path('model-input.json').write_bytes(b)
Path('labels.json').write_text(json.dumps(labels,ensure_ascii=False,separators=(',',':')))
print('inputSHA',sha(b),len(b))
