import sys,json,hashlib,os,subprocess,time,math,platform
from pathlib import Path
P='2b8fdc62b6c5196ffe2c3657d0dc7802c639409b38ce7a76fba1abb594268734'
BIN=Path.home()/'.local/state/taimi-evidence/nl_embed'
B='40c87951280b72703ab0eeaba9a0f6fbe0e436d047893d112adc7c6c43f47c7a'
if hashlib.sha256(BIN.read_bytes()).hexdigest()!=B: raise SystemExit('binary pin mismatch')
print('READY_INPUT',flush=True)
raw=sys.stdin.buffer.readline().rstrip(b'\r\n')
if hashlib.sha256(raw).hexdigest()!=P:raise SystemExit('input pin mismatch')
data=json.loads(raw)
if len(data)!=2 or sum(len(p['queries']) for p in data)!=56:raise SystemExit('incorrect panel count')
def vectors(rows,lang,key):
    t=time.perf_counter()
    try:
        result=subprocess.run([str(BIN),'--language',lang],input=json.dumps([x[key] for x in rows],ensure_ascii=False).encode(),capture_output=True,timeout=60,check=True)
        aa=json.loads(result.stdout)
        if not isinstance(aa,list) or len(aa)!=len(rows):raise ValueError('count mismatch')
        good=[]; bad=0
        for a in aa:
            if not isinstance(a,list) or len(a)!=512 or any(not isinstance(v,(int,float)) or not math.isfinite(v) for v in a):good.append(None);bad+=1;continue
            n=math.sqrt(sum(v*v for v in a))
            if n<=1e-12:good.append(None);bad+=1;continue
            good.append([v/n for v in a])
        digest=hashlib.sha256(result.stdout).hexdigest()
        return good,{'language':lang,'n':len(rows),'invalid':bad,'wallMs':round((time.perf_counter()-t)*1000,4),'outputSha256':digest,'exit':0}
    except Exception as e:
        return [None]*len(rows),{'language':lang,'n':len(rows),'invalid':len(rows),'wallMs':round((time.perf_counter()-t)*1000,4),'errorType':type(e).__name__}
out=[]
for p in data:
    docs=p['documents']; dv,dstatus=vectors(docs,'en','text')
    rows=[]; batches=[{'kind':'documents',**dstatus}]
    for lang in ('en','fi'):
        queries=[q for q in p['queries'] if q['locale']==lang]
        qv,qstatus=vectors(queries,lang,'question');batches.append({'kind':'queries',**qstatus})
        for q,v in zip(queries,qv):
            pool=[(d,w) for d,w in zip(docs,dv) if d['partition']==q['partition']]
            scores=[] if v is None else [(sum(a*b for a,b in zip(v,w)),d['id']) for d,w in pool if w is not None]
            scores=sorted(scores,key=lambda x:(-x[0],x[1]))
            unique=bool(scores and (len(scores)==1 or scores[0][0]-scores[1][0]>1e-12))
            rows.append({'id':q['id'],'locale':lang,'partition':q['partition'],'rankIds':[s[1] for s in scores] if unique else [],'queryInvalid':v is None,'unscoredDocs':sum(w is None for _,w in pool),'poolCount':len(pool),'topCosine':scores[0][0] if scores else None,'margin':scores[0][0]-scores[1][0] if len(scores)>1 else None})
    out.append({'panel':p['panel'],'batches':batches,'rows':rows})
print('RESULT_BEGIN '+json.dumps({'schema':'butler.apple-contextual-frozen-transfer/v1','runtime':platform.mac_ver()[0],'arch':platform.machine(),'binarySha256':B,'inputSha256':P,'dimensions':512,'panels':out},separators=(',',':'),allow_nan=False),flush=True)
