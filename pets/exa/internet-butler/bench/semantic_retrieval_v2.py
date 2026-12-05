#!/usr/bin/env python3
"""Research-only multi-passage target retrieval, hard negatives and refusal.
Weak PR-author text annotations; not a live route or independent gold.
"""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key]='1'
import argparse, contextlib, json, multiprocessing as mp, re, time
from pathlib import Path
import numpy as np
from scipy.special import expit
from scipy.stats import beta
from scipy.optimize import minimize
from sklearn.feature_extraction.text import TfidfVectorizer
from train_repair_span_diagnostic import enc, load_packet, sha
from portfolio_hybrid_ranker import fusion

PROMPT='Which passage is annotated evidence for this statement?'
MISSING='No annotated target passage is present'
GRID=(0.,.25,.5,.6,.7,.8,.9,.95,.99)
MAX_POOL=256


def require(ok,message):
    if not ok: raise ValueError(message)


def pinned_json(path,pin,limit):
    def unique(items):
        d={}
        for k,v in items:
            require(k not in d,'duplicate key');d[k]=v
        return d
    with Path(path).open('rb') as f:raw=f.read(limit+1)
    require(len(raw)<=limit and sha(raw)==pin,'input digest or size')
    return json.loads(raw.decode('utf-8'),object_pairs_hook=unique)


def span(family,source,a,b,pin,text):
    require(isinstance(text,str) and text.strip() and len(text.encode())<=24000,'invalid passage')
    return {'id':f'{source}:{a}:{b}:{pin}','family':family,'source':source,'start':a,'end':b,'sha256':pin,'text':text}


def prior_sets(packet):
    out={}
    for split,rows in packet['rows'].items():
        pool={};queries=[]
        for r,p in zip(rows,packet['provenance'][split],strict=True):
            ids=[]
            for o,t in zip(p['options'],r['options'],strict=True):
                x=span(r['cluster'],p['source_sha256'],o['start'],o['end'],o['sha256'],t)
                require(x['id'] not in pool or pool[x['id']]==x,'inconsistent passage')
                pool[x['id']]=x;ids.append(x['id'])
            queries.append({'id':p['id'],'family':r['cluster'],'language':'fi' if p['id'].endswith('-1') else 'en','claim':r['source'],'target':ids[r['gold'][0]]})
        out[split]={'pool':list(pool.values()),'queries':queries}
    return out


def split_body(raw,family):
    """Partition an entire PR description; omit only whitespace separators."""
    require(0<len(raw)<=48000,'body size');text=raw.decode('utf-8','strict')
    offsets=[0]
    for ch in text:offsets.append(offsets[-1]+len(ch.encode()))
    bounds=[(m.start(),m.end()) for m in re.finditer(r'\n+|(?<=[.!?])\s+(?=[A-ZÄÖÅ\-`])',text)]+[(len(text),len(text))]
    result=[];begin=0;source=sha(raw)
    for a,b in bounds:
        lo,hi=begin,a
        while lo<hi and text[lo].isspace():lo+=1
        while hi>lo and text[hi-1].isspace():hi-=1
        if hi>lo:
            i,j=offsets[lo],offsets[hi];result.append(span(family,source,i,j,sha(raw[i:j]),text[lo:hi]))
        begin=b
    require(0<len(result)<=MAX_POOL,'body passage count');return result


def fresh_set(manifest,bodies,old_families):
    require(isinstance(manifest,list) and 1<=len(manifest)<=32 and isinstance(bodies,dict),'fresh sources')
    pool=[];queries=[];families=set();sources=set();ids=set()
    for d in manifest:
        require(isinstance(d,dict) and set(d)=={'repo','pr','head','body_sha256','body_bytes','queries'},'source pointer')
        require(isinstance(d['repo'],str) and re.fullmatch(r'SalesSquad/[A-Za-z0-9_.-]+',d['repo']) and type(d['pr']) is int and d['pr']>0 and isinstance(d['head'],str) and re.fullmatch(r'[a-f0-9]{40}',d['head']),'source identity')
        family=d['repo'].split('/')[1].casefold();require(family not in families and family not in old_families,'family overlap')
        body=bodies.get(f"{d['repo']}#{d['pr']}");require(isinstance(body,dict) and body.get('head')==d['head'] and isinstance(body.get('body'),str),'PR head mismatch')
        raw=body['body'].encode();source=sha(raw)
        require(source==d['body_sha256'] and type(d['body_bytes']) is int and len(raw)==d['body_bytes'] and source not in sources,'body digest or duplicate')
        parts=split_body(raw,family);pool.extend(parts);families.add(family);sources.add(source)
        require(isinstance(d['queries'],list) and 1<=len(d['queries'])<=32,'annotations')
        for q in d['queries']:
            require(isinstance(q,dict) and set(q)=={'id','language','claim','start','end','sha256'},'query fields')
            a,b=q['start'],q['end']
            require(isinstance(q['id'],str) and q['id'] and q['id'] not in ids and q['language'] in ('en','fi') and isinstance(q['claim'],str) and 0<len(q['claim'])<=6000 and q['claim'].strip() and type(a) is int and type(b) is int and 0<=a<b<=len(raw) and sha(raw[a:b])==q['sha256'],'annotation pin')
            target=[x['id'] for x in parts if x['start']<=a and b<=x['end']];require(len(target)==1,'annotation crosses passage boundary')
            ids.add(q['id']);queries.append({**{k:q[k] for k in ('id','language','claim')},'family':family,'target':target[0]})
    require(1<len(pool)<=MAX_POOL,'fresh pool budget');return {'pool':pool,'queries':queries}


class Sparse:
    def __init__(self,dataset):
        texts=[p['text'] for p in dataset['pool']]+[q['claim'] for q in dataset['queries']]
        self.char=TfidfVectorizer(analyzer='char_wb',ngram_range=(2,4),sublinear_tf=True,max_features=100000).fit(texts)
        self.word=TfidfVectorizer(analyzer='word',ngram_range=(1,2),sublinear_tf=True,max_features=100000,token_pattern=r'(?u)\b\w+\b').fit(texts)
    def score(self,claim,texts):
        def one(v):return np.asarray(v.transform(texts).multiply(v.transform([claim])).sum(1)).ravel()
        return one(self.char),one(self.word)


def variants(dataset):
    pool=dataset['pool'];byid={p['id']:p for p in pool}
    require(1<len(pool)<=MAX_POOL and len(byid)==len(pool),'retrieval pool')
    for q in dataset['queries']:
        target=byid.get(q['target']);require(target is not None and target['family']==q['family'],'unbound target')
        for absent in (False,True):
            selected=[p for p in pool if not absent or p['family']!=q['family']]
            require(selected,'empty withheld pool');yield q,absent,selected


def hard_rows(dataset,sparse,seed):
    rng=np.random.default_rng(seed);rows=[]
    for q,absent,pool in variants(dataset):
        scores=sparse.score(q['claim'],[p['text'] for p in pool])[0];byid={p['id']:p for p in pool}
        ranked=sorted(zip(scores,pool),key=lambda x:(-x[0],x[1]['id']))
        ids=[] if absent else [q['target']]+[p['id'] for p in pool if p['family']==q['family'] and p['id']!=q['target']]
        ids=list(dict.fromkeys(ids+[p['id'] for _,p in ranked]))[:7]
        opts=[byid[i]['text'] for i in ids]+[MISSING];gold=len(ids) if absent else ids.index(q['target']);perm=list(rng.permutation(len(opts)))
        rows.append({'source':q['claim'],'question':PROMPT,'options':[opts[i] for i in perm],'gold':[perm.index(gold)],'unknown':perm.index(len(ids)),'cluster':q['family']})
    return rows


def fit_one(args):
    arm,seed,tr,dev,initial,epochs=args
    with open(os.devnull,'w') as f,contextlib.redirect_stdout(f):
        p,h=enc.fit(tr,dev,epochs=epochs,batch=16,seed=seed,initial=initial if arm=='warm' else None)
    return {'arm':arm,'seed':seed,'pid':os.getpid(),'updates':h[-1]['steps'],'devNll':enc.metrics(enc.score_all(p,dev),dev)['nll']},p


def fitted_lexical(rows,sparse):
    packed=enc.pack(rows)
    def feat(claim,texts):
        a,b=sparse.score(claim,texts)
        return np.column_stack((np.array([enc.lexical(claim,PROMPT+'\n'+t) for t in texts]),a,b,[int(t==MISSING) for t in texts]))
    x=np.concatenate([feat(r['source'],r['options']) for r in rows])
    def objective(w):
        loss,g=enc.loss_gradient(x@w,packed);return loss+.01*np.dot(w,w),x.T@g+.02*w
    opt=minimize(objective,np.zeros(x.shape[1]),method='L-BFGS-B',jac=True);require(opt.success,'lexical fit failed')
    return lambda claim,texts:feat(claim,texts)@opt.x


def target_result(q,absent,pool,scores,confidence,eligible):
    a=np.asarray(scores,dtype=float);require(a.shape==(len(pool),) and np.isfinite(a).all() and np.isfinite(confidence) and 0<=confidence<=1,'retrieval score')
    top=np.flatnonzero(a==a.max());target=[i for i,p in enumerate(pool) if p['id']==q['target']]
    require(len(target)==(0 if absent else 1),'target presence mismatch')
    rank=None if absent else int(np.sum(a>=a[target[0]]))
    return {'family':q['family'],'language':q['language'],'absent':absent,'rank':rank,'correct':bool(not absent and len(top)==1 and top[0]==target[0]),'confidence':float(confidence),'eligible':bool(eligible and len(top)==1)}


def evaluate(dataset,sparse,models,lexical):
    out={k:[] for k in ('char','word','lexical','prior','warm','scratch','hybridV1')}
    for q,absent,pool in variants(dataset):
        claim=q['claim'];texts=[p['text'] for p in pool];a,b=sparse.score(claim,texts)
        for name,z in [('char',a),('word',b)]:out[name].append(target_result(q,absent,pool,z,float(np.clip(z.max(),0,1)),z.max()>0))
        zz=lexical(claim,texts+[MISSING]);margin=float(zz[:-1].max()-zz[-1]);out['lexical'].append(target_result(q,absent,pool,zz[:-1],expit(margin),margin>0))
        sem={}
        for name,p in models.items():
            z=enc.score_prepared(p,enc.prepare_source(p,claim),claim,PROMPT,texts+[MISSING]);sem[name]=z[:-1]
            margin=float(z[:-1].max()-z[-1]);out[name].append(target_result(q,absent,pool,z[:-1],expit(margin),margin>0))
        z=fusion((a,b,sem['prior']),(.5,.25,.25));top=np.sort(z)[-2:];conf=float((top[1]-top[0])/top[1]) if len(top)>1 else 0.
        out['hybridV1'].append(target_result(q,absent,pool,z,conf,conf>0))
    return out


def retrieval(rows):
    known=[r for r in rows if not r['absent']];absent=[r for r in rows if r['absent']]
    return {'queries':len(known),'families':len({r['family'] for r in known}),'hit1':sum(r['correct'] for r in known),'recall5':sum(r['rank']<=5 for r in known),'mrr':float(np.mean([1/r['rank'] for r in known])),
            'languages':{lang:{'hit1':sum(r['correct'] for r in known if r['language']==lang),'n':sum(r['language']==lang for r in known)} for lang in ('en','fi')},'knownEligible':sum(r['eligible'] for r in known),'withheldRefused':sum(not r['eligible'] for r in absent),'withheld':len(absent)}


def selective(rows,threshold,alpha):
    accepted=[r for r in rows if r['eligible'] and r['confidence']>=threshold];families={r['family'] for r in accepted};bad={r['family'] for r in accepted if not r['correct']};n,k=len(families),len(bad)
    upper=float(beta.ppf(1-alpha,k+1,n-k)) if 0<=k<n else 1.
    return {'threshold':threshold,'accepted':len(accepted),'knownCoverage':sum(not r['absent'] for r in accepted)/sum(not r['absent'] for r in rows),'correct':sum(r['correct'] for r in accepted),'withheldAccepted':sum(r['absent'] for r in accepted),'acceptedFamilies':n,'errorFamilies':k,'familyRiskUpper':upper}


def calibrate(rows):
    grid=[selective(rows,t,.05/len(GRID)) for t in GRID];eligible=[r for r in grid if r['knownCoverage']>=.7 and r['familyRiskUpper']<=.05]
    t=max(eligible,key=lambda r:(r['knownCoverage'],r['threshold']))['threshold'] if eligible else 1.01
    return {'threshold':t,'qualified':False,'grid':grid,'reason':'weak_labels_not_release_evidence' if eligible else 'insufficient_grouped_risk_evidence'}


def run(a):
    start=time.monotonic();sets=prior_sets(load_packet(a.packet,a.packet_sha256));old={p['family'] for d in sets.values() for p in d['pool']}
    sets['fresh']=fresh_set(pinned_json(a.manifest,a.manifest_sha256,128*1024),pinned_json(a.bodies,a.bodies_sha256,2*1024*1024),old)
    sparse=Sparse(sets['train']);trrows=hard_rows(sets['train'],sparse,8800);devrows=hard_rows(sets['dev'],sparse,8801);tr,dev=enc.pack(trrows),enc.pack(devrows)
    initial,_=enc.load_model(a.model,expected_sha256=a.model_sha256);lexical=fitted_lexical(trrows,sparse)
    jobs=[(arm,8810+i,tr,dev,initial,a.epochs) for arm in ('warm','scratch') for i in range(6)]
    with mp.Pool(12) as pool:runs=pool.map(fit_one,jobs,chunksize=1)
    selected={arm:min((x for x in runs if x[0]['arm']==arm),key=lambda x:(x[0]['devNll'],x[0]['seed'])) for arm in ('warm','scratch')}
    models={'prior':initial,**{k:v[1] for k,v in selected.items()}};result={k:evaluate(sets[k],sparse,models,lexical) for k in ('dev','cal','test','fresh')}
    calibration={n:calibrate(v) for n,v in result['cal'].items()};a.out.mkdir(parents=True,exist_ok=False);pins={}
    for arm,(info,p) in selected.items():
        target=a.out/(arm+'.json');enc.save_model(target,p,{'experiment':'semantic-retrieval-v2-weak-label','seed':info['seed'],'calibration':{'threshold':1.01}});pins[arm]=sha(target.read_bytes());restored,_=enc.load_model(target,expected_sha256=pins[arm]);np.testing.assert_array_equal(enc.score_all(restored,dev),enc.score_all(p,dev))
    report={'schema':'butler.semantic-retrieval-v2-diagnostic/v1','sourcePins':{'packet':a.packet_sha256,'manifest':a.manifest_sha256,'privateBodies':a.bodies_sha256,'priorModel':a.model_sha256,'encoder':sha(Path(enc.__file__).read_bytes())},'sets':{k:{'families':len({p['family'] for p in d['pool']}),'passages':len(d['pool']),'queries':len(d['queries'])} for k,d in sets.items()},'hardRows':{'train':len(trrows),'dev':len(devrows)},'runs':[r for r,_ in runs],'selected':{k:v[0] for k,v in selected.items()},'retrieval':{k:{n:retrieval(v) for n,v in s.items()} for k,s in result.items()},'calibration':calibration,'selective':{k:{n:selective(v,calibration[n]['threshold'],.05) for n,v in s.items()} for k,s in result.items() if k in ('test','fresh')},'modelSha256':pins,'trainingAdmitted':False,'productionEligible':False,'elapsedSeconds':time.monotonic()-start}
    (a.out/'receipt.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n');print(json.dumps({k:v for k,v in report.items() if k not in ('runs','calibration')},indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for n in ('packet','manifest','bodies','model','out'):p.add_argument('--'+n,type=Path,required=True)
    for n in ('packet','manifest','bodies','model'):p.add_argument('--'+n+'-sha256',required=True)
    p.add_argument('--epochs',type=int,default=8);a=p.parse_args();require(1<=a.epochs<=20,'epoch budget');run(a)
