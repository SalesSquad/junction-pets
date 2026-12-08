#!/usr/bin/env python3
"""Finnish TyDiQA-GoldP-derived source identity retrieval pilot; not a QA score.

Read exact publisher mirror rows selected for benign public geographic facts.
No model activation, raw corpus redistribution, synthetic negatives claimed as
human unknown labels, or test threshold tuning. Requires only NumPy.
"""
import argparse, collections, hashlib, json, math, os, re, time, unicodedata
from pathlib import Path
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
import numpy as np
PIN='71c95d4376925c4f34a92e7b10428cc206b112d0c8e76445e6749e8739e4c915'
SEED='butler-tydi-geography-v1'
def sha(s): return hashlib.sha256(s.encode() if isinstance(s,str) else s).hexdigest()
def canon(s): return ' '.join(unicodedata.normalize('NFKC',s).casefold().split())
def family(s): return canon(re.sub(r'\s*\([^)]*\)','',s))
def words(s): return re.findall(r'[^\W_]+',canon(s),re.UNICODE)
def grams(s):
    c=collections.Counter()
    for w in words(s):
        w=' '+w+' '
        for n in (2,3,4):
            c.update(w[i:i+n] for i in range(len(w)-n+1))
    return c
def cosine(a,b):
    return sum(v*b.get(k,0) for k,v in a.items())/max(1e-12,math.sqrt(sum(v*v for v in a.values())*sum(v*v for v in b.values())))
def prep(s):
    w=words(s);return w,set(w),grams(s)
def features(q,d):
    qw,qs,qg=q;dw,ds,dg=d
    a=qs&ds
    pref=sum(max((common_prefix(x,y) for y in ds),default=0)/len(x) for x in qs)/max(1,len(qs))
    return [cosine(qg,dg),len(a)/max(1,len(qs)),len(a)/max(1,len(qs|ds)),pref,
        sum(x in ds for x in qw)/max(1,len(qw)), min(1,len(dw)/100), min(1,len(qw)/30)]
def common_prefix(x,y):
    k=0
    for a,b in zip(x,y):
        if a!=b:break
        k+=1
    return k if k>=3 else 0
def cohort(path):
    raw=path.read_bytes()
    if sha(raw)!=PIN: raise ValueError('input digest')
    data=json.loads(raw)
    if len(data)!=103: raise ValueError('input count')
    eligible=[]; ids=set(); rejected=collections.Counter()
    for r in data:
        if r['id'] in ids: raise ValueError('duplicate ID')
        ids.add(r['id'])
        if not r['id'].startswith('finnish-') or r['split'] not in ('publisher-train','publisher-validation'):
            raise ValueError('label scope')
        if not r['context'].strip() or not r['question'].strip(): raise ValueError('empty')
        a=r['answers']
        if not a['text'] or len(a['text'])!=len(a['answer_start']) or not all(
            type(i) is int and 0<=i and r['context'][i:i+len(t)]==t
            for t,i in zip(a['text'],a['answer_start'])):
            rejected['sourceSpanMismatch']+=1;continue
        eligible.append(dict(r,family=family(r['title']),textDigest=sha(canon(r['context'])),questionDigest=sha(canon(r['question']))))
    test=[r for r in eligible if r['split']=='publisher-validation']
    reserved={k:{r[k] for r in test} for k in ('family','textDigest','questionDigest')}
    train=[];dev=[]
    for r in eligible:
        if r['split']!='publisher-train': continue
        if any(r[k] in reserved[k] for k in reserved):
            rejected['publisherValidationOverlap']+=1;continue
        (dev if int(sha(SEED+r['family'])[:8],16)%5==0 else train).append(r)
    for a,b in ((train,dev),(train,test),(dev,test)):
        for k in ('family','textDigest','questionDigest'):
            if {r[k] for r in a}&{r[k] for r in b}: raise ValueError('overlap '+k)
    return {'train':train,'development':dev,'publisherValidation':test},dict(rejected)
def cases(rows):
    # Pool all exact unique passages in this partition; labels are source IDs,
    # not verified relevance labels for all unrelated passages.
    docs={r['textDigest']:r for r in rows}
    keys=sorted(docs)
    ds=[prep(docs[k]['context']) for k in keys]
    out=[]
    for r in sorted(rows,key=lambda r:r['id']):
        q=prep(r['question']); x=np.asarray([features(q,d) for d in ds],dtype=np.float64)
        target=keys.index(r['textDigest'])
        keep=np.asarray([docs[k]['family']!=r['family'] for k in keys],bool)
        out.append((x,target,keep,r['family'],r['id']))
    return out
def train_model(c):
    w=np.zeros(7,dtype=np.float64); history=[]
    for epoch in range(300):
        ds=np.zeros_like(w); loss=0.
        for x,y,_,_,_ in c:
            z=x@w; z-=z.max(); p=np.exp(z); p/=p.sum()
            loss-=math.log(max(p[y],1e-15)); p[y]-=1
            ds+=x.T@p
        w-=0.2*(ds/len(c)+0.01*w)
        if epoch in (0,49,99,199,299):history.append(round(loss/len(c),8))
    return w,history
def raw(scores,y):
    # Ties pessimistic. No arbitrary candidate index advantage.
    rank=int((scores>=scores[y]-1e-12).sum())
    return rank
def decisions(c,score,threshold=None):
    ranks=[]; records=[]; timings=[]
    for x,y,keep,f,k in c:
        t=time.perf_counter_ns(); s=score(x); timings.append((time.perf_counter_ns()-t)/1e6)
        rank=raw(s,y);ranks.append(rank)
        for unknown,ss in ((False,s),(True,s[keep])):
            if not len(ss):continue
            vals=np.sort(ss); top=vals[-1]; margin=top-vals[-2] if len(vals)>1 else math.inf
            # Exact unique score only; confidence margin calibrated on dev.
            accepted=threshold is not None and margin>1e-12 and margin>=threshold
            correct=(not unknown and rank==1)
            records.append((unknown,accepted,correct,margin,f))
    n=len(ranks); known=[x for x in records if not x[0]]; missing=[x for x in records if x[0]]
    accepted=[r for r in records if r[1]]; wrong=[r for r in accepted if not r[2]]
    return {'rows':n,'families':len({x[3] for x in c}),'hit1':sum(x==1 for x in ranks),'hit3':sum(x<=3 for x in ranks),
      'mrr':sum(1/x for x in ranks)/n,'knownAccepted':sum(x[1] for x in known),'knownCorrectAccepted':sum(x[1] and x[2] for x in known),
      'missingControls':len(missing),'missingAccepted':sum(x[1] for x in missing),'missingRefused':sum(not x[1] for x in missing),
      'acceptedTotal':len(accepted),'wrongAcceptedTotal':len(wrong),'wrongAcceptedFamilies':len({x[4] for x in wrong}),
      'scoreOnlyP95Milliseconds':float(np.percentile(timings,95))},records
def calibrate(c,score):
    _,r=decisions(c,score)
    candidates=sorted({0.,*(float(x[3])+1e-10 for x in r if math.isfinite(x[3]))})
    passing=[]
    for t in candidates:
        m,_=decisions(c,score,t)
        if not m['wrongAcceptedTotal']: passing.append((m['knownCorrectAccepted'],-t,t))
    # Fail shut if no dev zero-error threshold exists.
    return max(passing)[2] if passing else math.inf
def main():
    p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('out',type=Path);a=p.parse_args()
    rows,rejected=cohort(a.source); c={k:cases(v) for k,v in rows.items()}
    if not all(len(v)>=5 for v in c.values()):raise ValueError('too few rows')
    w,history=train_model(c['train'])
    models={'lexicalWordOverlap':lambda x:x[:,1],'lexicalCharacterCosine':lambda x:x[:,0],
      'fixedLexicalBlend':lambda x:.5*x[:,0]+.5*x[:,1],
      'learnedNumpyPairRanker':lambda x:x@w,
      'questionOnlyNoCandidateFeatures':lambda x:np.zeros(len(x))}
    report={'schema':'butler.tydi-geography-pair-rank-v1','sourceRowsSha256':PIN,'seed':SEED,
      'sourceRevision':'da78f23f9119363459acbaf46bf89426ff26c259',
      'publisher':'google-research-datasets/tydiqa','license':'Dataset metadata Apache-2.0; underlying Wikipedia 2019 CC-BY-SA, internal research only',
      'sourceRows':103,'rejected':rejected,'split':{k:{'rows':len(v),'families':len({r['family'] for r in v}),
      'uniquePassages':len({r['textDigest'] for r in v}),'manifestSha256':sha(json.dumps(sorted((r['id'],r['family'],r['textDigest'],r['questionDigest']) for r in v),ensure_ascii=False))}
      for k,v in rows.items()},'sourceIdentityOnly':True,'missingControls':'target family removed; no human unanswerability annotations',
      'training':{'method':'L2 regularized listwise softmax gradient descent','epochs':300,'lr':.2,'l2':.01,'loss':history,'weights':w.tolist(),'ownTypedCheckpointUsed':False},
      'results':{},'productionEligible':False,'rawCorpusRetainedInReport':False}
    for name,score in models.items():
        t=calibrate(c['development'],score)
        report['results'][name]={'threshold':t if math.isfinite(t) else None}
        for k,v in c.items():
            report['results'][name][k]=decisions(v,score,t)[0]
    a.out.write_text(json.dumps(report,indent=2,sort_keys=True,allow_nan=False,default=lambda v:v.item())+'\n')
    print(json.dumps(report,indent=2,sort_keys=True,allow_nan=False,default=lambda v:v.item()))
if __name__=='__main__':main()
