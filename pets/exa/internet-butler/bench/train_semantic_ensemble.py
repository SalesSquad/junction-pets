#!/usr/bin/env python3
"""ContractNLI research diagnostic; closed 17 hypotheses, previously exposed test.
No live service, no external inference, no production authority.
Koreeda & Manning (2021), CC BY 4.0, upstream TERMS.
"""
import os
for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"): os.environ[k]="1"
import argparse,collections,hashlib,itertools,json,math,multiprocessing as mp,sys,time
from pathlib import Path
import numpy as np
from scipy import sparse
from scipy.special import softmax
from scipy.stats import beta
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from train_contractnli import load,retrieve_data,make_rows,metric,cluster_ci,ARCHIVE,labels_of,SEED
import typed_encoder as enc
from self_correction import route,choose,changes,full_view
PIN="a34f1fd47b0032af3e09902e7a2cf7d91f3dcc26ee2074bd59aad7a5b2285dba"
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def nll(p,y):
    return float(-np.log(np.clip(p[np.arange(len(y)),y],1e-12,1)).mean())
def group_check(rows):
    groups={k:{r["cluster"] for r in v} for k,v in rows.items()}
    for a,b in itertools.combinations(groups,2):
        if groups[a]&groups[b]:raise ValueError("cross-split cluster overlap")
    return {k:len(v) for k,v in groups.items()}
def prob(z,T=1):
    if not np.isfinite(z).all() or not math.isfinite(T) or T<=0:raise ValueError("invalid logits/temperature")
    return softmax(z/T,axis=1)
def mix(a,b,w):
    if a.shape!=b.shape or not 0<=w<=1:raise ValueError("invalid blend")
    return (1-w)*a+w*b
def select_blend(preds,y):
    # All selection on dev only; candidate list deterministic.
    best=None
    for a,b in itertools.combinations_with_replacement(sorted(preds),2):
        for w in ([0.] if a==b else [0.,.25,.5,.75,1.]):
            for T in [.5,.75,1.,1.25,1.5,2.,3.]:
                p=prob(np.log(np.clip(mix(preds[a],preds[b],w),1e-12,1)),T)
                key=(nll(p,y),a,b,w,T)
                if best is None or key<best:best=key
    return best
def apply_blend(preds,choice):
    _,a,b,w,T=choice
    return prob(np.log(np.clip(mix(preds[a],preds[b],w),1e-12,1)),T)
def cluster_risk(p,rows,threshold,alpha=.05):
    # One Bernoulli event per accepted source cluster: ANY wrong decision.
    # This is cluster-level risk, not IID per-item confidence.
    y=labels_of(rows);pick=p.argmax(1);unique=(p==p.max(1,keepdims=True)).sum(1)==1
    accepted=unique&(pick!=2)&(p.max(1)>=threshold)
    groups=collections.defaultdict(list)
    for i,r in enumerate(rows):
        if accepted[i]:groups[r["cluster"]].append(bool(pick[i]!=y[i]))
    n=len(groups);errors=sum(any(g) for g in groups.values())
    upper=None if not n else (1. if errors==n else float(beta.ppf(1-alpha,errors+1,n-errors)))
    return {"accepted":int(accepted.sum()),"coverage":float(accepted.mean()),"acceptedClusters":n,"wrongClusters":errors,"upperClusterRisk":upper,"wrongAnswers":int((accepted&(pick!=y)).sum())}
def qualify(p,rows):
    grid=[.5,.6,.7,.8,.85,.9,.95,.98,.99]
    results=[dict(threshold=t,**cluster_risk(p,rows,t,.05/len(grid))) for t in grid]
    passing=[r for r in results if r["coverage"]>=.7 and r["upperClusterRisk"] is not None and r["upperClusterRisk"]<=.05]
    return (passing[0]["threshold"] if passing else 1.01),results
def warm_job(args):
    p,tr,dev,seed,lr,mixfrac=args
    p={k:np.asarray(v,dtype=np.float32).copy() for k,v in p.items()}
    start={k:v.copy() for k,v in p.items()}
    rng=np.random.default_rng(seed);labels=np.array([r["gold"][0] for r in tr["rows"]])
    score=enc.score_all(p,tr).reshape(-1,3)
    loss=-np.log(np.clip(prob(score)[np.arange(len(labels)),labels],1e-12,1))
    ids=rng.choice(len(labels),2048,replace=False);parts=[]
    for k in range(3):
        pool=np.flatnonzero(labels==k);n=int((labels[ids]==k).sum());h=int(n*mixfrac)
        hard=pool[np.argsort(-loss[pool],kind="stable")[:h]]
        rest=rng.choice(np.setdiff1d(pool,hard),n-h,replace=False)
        parts.append(np.concatenate([hard,rest]))
    order=rng.permutation(np.concatenate(parts));m={k:np.zeros_like(v) for k,v in p.items()};v={k:np.zeros_like(x) for k,x in p.items()}
    step=0
    for i in range(0,len(order),64):
        batch=enc.select(tr,order[i:i+64]);s,a=enc.forward(p,batch,True);_,ds=enc.loss_gradient(s,batch)
        grads=enc.backward(p,batch,a,ds);step+=1
        for k,g in grads.items():
            g=np.clip(g,-1,1);m[k]=.9*m[k]+.1*g;v[k]=.999*v[k]+.001*g*g
            p[k]-=lr*(m[k]/(1-.9**step))/(np.sqrt(v[k]/(1-.999**step))+1e-8)
    z=enc.score_all(p,dev).reshape(-1,3)
    return {"seed":seed,"lr":lr,"hardFraction":mixfrac,"updates":step,"devNll":nll(prob(z),labels_of(dev["rows"])),"maxWeightDelta":max(float(np.max(np.abs(p[k]-start[k]))) for k in p),"pid":os.getpid()},p
def main():
    a=argparse.ArgumentParser()
    for k in ("archive","initial","out"):a.add_argument("--"+k,type=Path,required=True)
    arg=a.parse_args();start=time.monotonic()
    if sha(arg.initial)!=PIN:raise ValueError("incumbent mismatch")
    initial,_=enc.load_model(arg.initial)
    docs,labels,provenance=load(arg.archive);retrieve_data(docs,labels);rows,rankers=make_rows(docs,labels)
    groups=group_check(rows);print("ROWS", {k:len(v) for k,v in rows.items()},groups,flush=True)
    # Identical candidate evidence for every comparator. Keep exposed test out of selection.
    data={k:enc.pack(v) for k,v in rows.items()}
    Y={k:labels_of(v) for k,v in rows.items()};pred={k:{} for k in ("dev","cal","test")}
    for k in pred:pred[k]["incumbent"]=prob(enc.score_all(initial,data[k]).reshape(-1,3))
    jobs=[(initial,data["train"],data["dev"],SEED+i,lr,mixfrac) for i,(lr,mixfrac) in enumerate(itertools.product([.0001,.0004],[0.,.25]))]
    with mp.Pool(4) as pool:runs=pool.map(warm_job,jobs)
    chosen,p=min(runs,key=lambda x:(x[0]["devNll"],x[0]["seed"]))
    for k in pred:pred[k]["warm"]=prob(enc.score_all(p,data[k]).reshape(-1,3))
    print("WARM", [x[0] for x in runs],flush=True)
    texts=lambda rs:[r["question"]+"\n"+r["source"] for r in rs]
    tv=TfidfVectorizer(analyzer="char",ngram_range=(3,5),min_df=3,max_features=50000,dtype=np.float32,sublinear_tf=True)
    X=tv.fit_transform(texts(rows["train"]));clf=LogisticRegression(C=4,max_iter=150,solver="lbfgs",random_state=SEED).fit(X,Y["train"])
    for k in pred:pred[k]["sparseChar"]=clf.predict_proba(tv.transform(texts(rows[k])))
    # Hypothesis-specific classification: target semantics varies by hypothesis,
    # use train-only word+character evidence features rather than a global label shortcut.
    word=TfidfVectorizer(ngram_range=(1,2),min_df=2,max_features=35000,sublinear_tf=True,dtype=np.float32)
    char=TfidfVectorizer(analyzer="char",ngram_range=(3,5),min_df=3,max_features=35000,sublinear_tf=True,dtype=np.float32)
    src=lambda rs:[r["source"] for r in rs]
    word.fit(src(rows["train"]));char.fit(src(rows["train"]))
    matrices={k:sparse.hstack([word.transform(src(v)),char.transform(src(v))],format="csr") for k,v in rows.items()}
    hyp={k:np.array([r["hypothesis"] for r in v]) for k,v in rows.items()}
    for k in pred:pred[k]["perHypothesis"]=np.zeros((len(rows[k]),3))
    for h in sorted(labels):
        ii=np.flatnonzero(hyp["train"]==h); yy=Y["train"][ii];counts=np.bincount(yy,minlength=3)+1
        model=None if len(set(yy))<2 else LogisticRegression(C=4,max_iter=150,solver="lbfgs",random_state=SEED).fit(matrices["train"][ii],yy)
        for k in pred:
            jj=np.flatnonzero(hyp[k]==h)
            if not len(jj):continue
            if model is None:pred[k]["perHypothesis"][jj]=counts/counts.sum()
            else:
                q=np.full((len(jj),3),1e-6);q[:,model.classes_]=model.predict_proba(matrices[k][jj]);q/=q.sum(1,keepdims=True);pred[k]["perHypothesis"][jj]=q
    for k in pred:
        if not np.allclose(pred[k]["perHypothesis"].sum(1),1):raise ValueError("missing hypothesis")
    choice=select_blend(pred["dev"],Y["dev"])
    for k in pred:pred[k]["ensemble"]=apply_blend(pred[k],choice)
    full=full_view(docs,labels,rankers,rows)
    policy=choose(pred["dev"]["ensemble"],full["dev"],Y["dev"])
    correction={}
    for k in pred:
        pred[k]["fullView"]=full[k]
        pred[k]["corrected"],mask=route(pred[k]["ensemble"],full[k],policy)
        correction[k]=changes(pred[k]["ensemble"],pred[k]["corrected"],mask,Y[k])
    threshold,cal=qualify(pred["cal"]["corrected"],rows["cal"])
    report={"schema":"butler.semantic-ensemble/v2","productionEligible":False,"testPreviouslyExposed":True,"archiveSha256":ARCHIVE,"initialSha256":PIN,"provenance":provenance,"rows":{k:len(v) for k,v in rows.items()},"clusters":groups,"runs":[x[0] for x in runs],"updates":sum(x[0]["updates"] for x in runs),"warmSelected":chosen,"blendDevOnly":list(choice),"calibrationThreshold":threshold,"calibrationGrid":cal,"arms":{},"correctionPolicy":list(policy),"correctionAudit":correction}
    for arm in pred["dev"]:
        report["arms"][arm]={k:metric(pred[k][arm],rows[k],threshold if arm=="corrected" else 1.01) for k in pred}
        report["arms"][arm]["vsIncumbentExposedTest"]=cluster_ci(pred["test"][arm],pred["test"]["incumbent"],rows["test"])
    report["ensembleTestClusterRisk"]=cluster_risk(pred["test"]["corrected"],rows["test"],threshold)
    report["limitations"]="Old test is exposed; fixed hypotheses; no new independent labels or provider comparison. Calibration clusters too few to establish 5% risk. Sparse estimators not exported; only warm research checkpoint saved, not the ensemble."
    arg.out.mkdir(parents=True,exist_ok=False)
    enc.save_model(arg.out/"warm.json",p,{"experiment":"semantic-ensemble-warm","datasetSha256":ARCHIVE,"calibration":{"yesno":{"temperature":1,"threshold":1.01}},"seed":chosen["seed"]})
    reload,_=enc.load_model(arg.out/"warm.json")
    assert np.array_equal(enc.score_all(reload,data["dev"]),enc.score_all(p,data["dev"]))
    report["warmCheckpointSha256"]=sha(arg.out/"warm.json");report["elapsedSec"]=time.monotonic()-start
    (arg.out/"receipt.json").write_text(json.dumps(report,indent=2)+"\n")
    for arm,v in report["arms"].items():print(arm,[(k,round(v[k]["accuracy"],5),round(v[k]["nll"],5),round(v[k]["unknownRecall"],5)) for k in ("dev","cal","test")],v["vsIncumbentExposedTest"],flush=True)
    print("BLEND",choice,"THRESHOLD",threshold,"UPDATES",report["updates"],"ELAPSED",report["elapsedSec"],flush=True)
if __name__=="__main__":main()
