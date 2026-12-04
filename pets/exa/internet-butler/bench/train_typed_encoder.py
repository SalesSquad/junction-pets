#!/usr/bin/env python3
"""Train on original TimeLaw construction labels plus authored fictional typed questions.
No hosted judge outputs are used as targets. No provider calls. No raw text exported.
"""
import os
os.environ.setdefault("OPENBLAS_NUM_THREADS","1")
os.environ.setdefault("VECLIB_MAXIMUM_THREADS","2")
import argparse, collections, hashlib, json, math, random, re, sys, time
from pathlib import Path
import numpy as np
from scipy.optimize import minimize
from scipy.stats import beta
from scipy.special import softmax
import pyarrow.parquet as pq
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
from typed_encoder import *
SEED=20261204
def sha(x):return hashlib.sha256(x).hexdigest()
def norm(x):return " ".join(x.casefold().split())
def group_digest(x):return sha(norm(x).encode())
def legal_rows(path,limit):
    raw=Path(path).read_bytes()
    if sha(raw)!="96a993b3b83a4a41e7bf7a75000f684624e7e6ef80c8522b54f5450083f9fa6f":raise ValueError("unexpected TimeLaw data SHA")
    rows=pq.read_table(path).to_pylist();split={k:[] for k in ("train","dev","cal","test")}
    valid_clusters=sorted({x["cluster"] for x in rows if x["split"]=="valid"})
    random.Random(SEED).shuffle(valid_clusters);cal=set(valid_clusters[::2]);excluded=collections.Counter()
    train_clauses={group_digest(c) for r in rows if r["split"]=="train" for c in r["clauses"]}
    for r in rows:
        if not (r["tier"]=="clean" and r["verified"] and 2<=len(r["clauses"])<=16):continue
        k=r["split"];k=("cal" if r["cluster"] in cal else "dev") if k=="valid" else k
        if k!="train" and any(group_digest(c) in train_clauses for c in r["clauses"]):excluded[k]+=1;continue
        if len(r["question"])>24000 or not r["question"].strip():excluded[k]+=1;continue
        cs=r["clauses"];gold=[i for i,c in enumerate(cs) if norm(c)==norm(cs[r["target"]])]
        split[k].append({"source":r["question"],"question":"Which clause applies to the situation?","options":cs,"gold":gold,"kind":"clause","cluster":r["cluster"],"lang":r["lang"],"provision":r["provision"]})
    # Eliminate exact evidence/option overlap between all retained eval splits as well.
    used=set()
    for k in ("dev","cal","test"):
        kept=[]
        for r in split[k]:
            ds={group_digest(c) for c in r["options"]}
            if ds&used:excluded[k]+=1;continue
            kept.append(r)
        split[k]=kept;used.update(group_digest(c) for r in kept for c in r["options"])
    for i,k in enumerate(split):
        for l in list(split)[i+1:]:
            assert not ({r["cluster"] for r in split[k]}&{r["cluster"] for r in split[l]})
            assert not ({group_digest(c) for r in split[k] for c in r["options"]}&{group_digest(c) for r in split[l] for c in r["options"]})
    if limit:
        random.Random(SEED).shuffle(split["train"]);split["train"]=split["train"][:limit]
    return split,{"sha256":sha(raw),"rows":len(rows),"excludedSharedOrInvalid":dict(excluded),"retained":{k:len(v) for k,v in split.items()},"clusterCounts":{k:len({r["cluster"] for r in v}) for k,v in split.items()}}
def synthetic(split,n,seed):
    """Fictional registry; hard negatives reuse exact values/words from different entities."""
    r=random.Random(seed);out=[]
    templates={
      "train":["{e} has a {f} of {v} units.","The {f} recorded for {e} is {v} units."],
      "dev":["Record: {e}; {f}: {v} units."],
      "cal":["For {e}, the listed {f} equals {v} units."],
      "test":["Under {e}, the register shows {v} units as its {f}."]}
    for i in range(n):
        kind=["yesno","choice","score"][i%3]
        names=[split+"-"+str(r.randrange(10000,99999)) for _ in range(3)]
        fields=["quota","reserve"];f=fields[i%2];other=fields[1-i%2];vals=r.sample(range(11,99),3)
        records={(e,f):vals[j] for j,e in enumerate(names)}
        records.update({(e,other):vals[(j+1)%3] for j,e in enumerate(names)})
        target=r.choice(names);value=records[(target,f)];unknown=i%5==0
        if unknown:del records[(target,f)]
        items=list(records.items());r.shuffle(items)
        source=" ".join(r.choice(templates[split]).format(e=e,f=g,v=v) for (e,g),v in items)
        if kind=="yesno":
            claim=value if i%2 else vals[(names.index(target)+1)%3]
            q=f"Does {target} have a {f} of {claim} units?"
            options=["Yes: supported by the register","No: contradicted by the register",UNKNOWN];gold=2 if unknown else int(claim!=value)
        elif kind=="choice":
            q=f"What is the {f} for {target}?"
            options=[f"{v} units" for v in vals]+[UNKNOWN];gold=3 if unknown else vals.index(value)
        else:
            q=f"Which range contains the {f} for {target}?"
            options=["Low: 0 to 39 units","Medium: 40 to 69 units","High: 70 to 100 units",UNKNOWN];gold=3 if unknown else (0 if value<40 else 1 if value<70 else 2)
        order=list(range(len(options)));r.shuffle(order)
        out.append({"source":source,"question":q,"options":[options[j] for j in order],"gold":[order.index(gold)],"unknown":order.index(len(options)-1),"kind":kind,"cluster":f"{split}-synthetic-{i//10}","lang":"English"})
    return out
def lexical_fit(data):
    def objective(w):
        s=data["lex"]@w;loss,g=loss_gradient(s,data);return loss+.001*np.dot(w,w),data["lex"].T@g+.002*w
    return minimize(objective,np.zeros(12),jac=True,method="L-BFGS-B",options={"maxiter":100}).x
def subset_scores(s,b,kind):
    ids=[i for i,r in enumerate(b["rows"]) if r["kind"]==kind]
    if not ids:return None,None
    return np.concatenate([s[b["offsets"][i]:b["offsets"][i+1]] for i in ids]),select(b,np.asarray(ids))
def risk_upper(errors,n):
    if not n:return 1.
    return 1. if errors==n else float(beta.ppf(.95,errors+1,n-errors))
def calibrate(scores,data):
    # Temperature uses calibration split only. Threshold search uses Bonferroni-adjusted
    # one-sided exact bounds for the finite grid; still descriptive for clustered samples.
    T=min([.5,.75,1,1.5,2,3,4,6],key=lambda t:metrics(scores,data,t)["nll"])
    grid=[.5,.6,.7,.8,.85,.9,.95,.98,.99]
    for threshold in grid:
        m=metrics(scores,data,T,threshold);n=m["answered"]
        if not n:continue
        errors=round(n*(1-m["selectiveAccuracy"]))
        upper=1. if errors==n else float(beta.ppf(1-.05/len(grid),errors+1,n-errors))
        if n>=100 and upper<=.05:return {"temperature":T,"threshold":threshold,"calUpperRisk":upper,"accepted":n}
    return {"temperature":T,"threshold":1.01,"calUpperRisk":None,"accepted":0}
def per_kind(s,b,cal):
    result={}
    for kind in sorted({r["kind"] for r in b["rows"]}):
        z,d=subset_scores(s,b,kind);c=cal[kind];m=metrics(z,d,c["temperature"],c["threshold"])
        n=m["answered"];m["upperRisk95IID"]=risk_upper(round(n*(1-m["selectiveAccuracy"])) if n else 0,n);result[kind]=m
    return result
def main():
    a=argparse.ArgumentParser();a.add_argument("--parquet",required=True);a.add_argument("--out",required=True);a.add_argument("--epochs",type=int,default=2);a.add_argument("--limit-train",type=int,default=0);a.add_argument("--synthetic-train",type=int,default=3000);args=a.parse_args()
    start=time.monotonic();out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
    split,prov=legal_rows(args.parquet,args.limit_train)
    print(json.dumps({"event":"admission",**prov}),flush=True)
    for i,k in enumerate(split):split[k]+=synthetic(k,args.synthetic_train if k=="train" else 450,SEED+i)
    data={k:pack(v) for k,v in split.items()}
    print(json.dumps({"event":"packed","rows":{k:len(v["rows"]) for k,v in data.items()}}),flush=True)
    w=lexical_fit(data["train"]);p,hist=fit(data["train"],data["dev"],args.epochs)
    report={"schema":"butler.typed-encoder-experiment/v2","dataset":prov,"seed":SEED,"epochs":args.epochs,"trainingRows":len(data["train"]["rows"]),"syntheticTrainingRows":args.synthetic_train,"history":hist,"arms":{},"costExternalUsd":0,"qualification":"experimental, synthetic construction labels; no human gold; no Jev training labels; not deployed","calibrationNote":"Exact binomial bounds assume independent items; cluster dependence means descriptive only. No production authorization."}
    for arm in ("uniform","overlap","lexical","neural"):
        pred=lambda b:np.zeros(len(b["g"])) if arm=="uniform" else b["lex"][:,0] if arm=="overlap" else b["lex"]@w if arm=="lexical" else score_all(p,b)
        cscore=pred(data["cal"]);cal={}
        for kind in sorted({r["kind"] for r in data["cal"]["rows"]}):
            s,b=subset_scores(cscore,data["cal"],kind);cal[kind]=calibrate(s,b)
        test=pred(data["test"]);report["arms"][arm]={"calibration":cal,"test":per_kind(test,data["test"],cal)}
        print(json.dumps({"event":"test","arm":arm,"metrics":report["arms"][arm]}),flush=True)
    # Exact same score from separately prepared evidence, without refitting.
    fixture=data["test"]["rows"][0];packed=pack([fixture]);a=forward(p,packed);b=score_prepared(p,prepare_source(p,fixture["source"]),fixture["source"],fixture["question"],fixture["options"])
    report["sharedSourceParityMaxAbs"]=float(np.max(np.abs(a-b)));assert report["sharedSourceParityMaxAbs"]<1e-4
    report["elapsedSec"]=time.monotonic()-start
    save_model(out/"typed-encoder-v2.json",p,{"datasetSha256":prov["sha256"],"calibration":report["arms"]["neural"]["calibration"],"trainedKinds":["clause","yesno","choice","score"],"modelFamily":"own-shared-chunk-attention","seed":SEED})
    (out/"typed-encoder-receipt.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({"event":"done","elapsedSec":report["elapsedSec"],"parity":report["sharedSourceParityMaxAbs"]}),flush=True)
if __name__=="__main__":main()
