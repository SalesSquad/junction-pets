"""Frozen incumbent encoder / output-head transfer. Fictional data only."""
import os
for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"): os.environ[k]="1"
import concurrent.futures, hashlib, json, random, time, subprocess
from pathlib import Path
import numpy as np
from scipy.optimize import minimize
import typed_encoder as enc
from scipy.stats import beta
HERE=Path(__file__).resolve().parent
SOURCE="511cd5692423f510ccca553a4e02dcaa3e7ebadb"
SRC_BLOB="918c7608b5beda603a1cc08d32135c68a6baf9bb"
MODEL_BLOB="7d13e16cf1dd313b55c5f7cb07ad693cb3c316b4"
SPLITS={
"train":(("archive","archive {entity} {field} reports {status}."),("schema","Schema review {field} on {entity}: {status}."),("access","Access record for {entity} lists {field} as {status}.")),
"dev":(("latency","Recorded {status} for {entity} on {field}."),),
"cal":(("backup","For {entity}, {field} result was {status}."),),
"test":(("render","Outcome {status} is listed for {field} of {entity}."),("migration","For {field} the recorded state of {entity} is {status}.")),
}
FIELDS={"train":["snapshot","format","consent","schema"],"dev":["p99","throughput"],"cal":["restore","retention"],"test":["viewport","migration","rollback"]}
def sha(b):return hashlib.sha256(b).hexdigest()
def gitblob(b):return hashlib.sha1(("blob %d\0"%len(b)).encode()+b).hexdigest()
def generate(split,n,seed):
    r=random.Random(seed); out=[]
    for i in range(n):
        family,t=r.choice(SPLITS[split]); names=["P"+str(r.randrange(10**9,10**10)) for _ in range(3)]
        if len(set(names))!=3:raise ValueError("fixture identity collision")
        fields=r.sample(FIELDS[split],2); target=names[0]; field=fields[0]; gold=i%3
        claim=r.choice(["passed","failed"]); other="failed" if claim=="passed" else "passed"
        records={(e,f):r.choice(["passed","failed"]) for e in names for f in fields}
        records[names[1],field]=claim
        if gold==2:del records[target,field]
        else:records[target,field]=claim if gold==0 else other
        order=list(records);r.shuffle(order)
        source=" ".join(t.format(entity=e,field=f,status=records[e,f]) for e,f in order)
        question=f"Did {field} for {target} record {claim}?"
        options=["Yes: supported by the evidence","No: contradicted by the evidence",enc.UNKNOWN]
        perm=[0,1,2];r.shuffle(perm)
        out.append(dict(source=source,question=question,options=[options[j] for j in perm],gold=[perm.index(gold)],unknown=perm.index(2),kind="yesno",cluster=family+"-"+target,family=family))
    return out
def hiddens(p,b):
    return enc.forward(p,b,True)[1][-1].astype(np.float64)
def run_arm(args):
    trial,lam,h,tr,hd,dev,anchor=args
    def objective(v):
        loss,g=enc.loss_gradient(h@v,tr);diff=v-anchor
        return float(loss+lam*np.dot(diff,diff)),h.T@g+2*lam*diff
    v=minimize(objective,anchor.copy(),jac=True,method="L-BFGS-B",options={"maxiter":120,"ftol":1e-10}).x.astype(np.float32)
    return dict(trial=trial,lambdaAnchor=lam,pid=os.getpid(),dev=enc.metrics(hd@v,dev)),v
def calibrate(z,d):
    T=min((.5,.75,1,1.5,2,3,4),key=lambda t:enc.metrics(z,d,t)["nll"])
    grid=[.5,.6,.7,.8,.9,.95,.98,.99]
    for th in grid:
        m=enc.metrics(z,d,T,th);n=m["answered"]
        err=round(n*(1-(m["selectiveAccuracy"] or 0)))
        upper=1 if not n or err==n else float(beta.ppf(1-.05/len(grid),err+1,n-err))
        if n>=100 and upper<=.05:return T,th,upper
    return T,1.01,None
def main():
    start=time.monotonic(); model=HERE/"incumbent.json"; raw=model.read_bytes(); src=(HERE/"typed_encoder.py").read_bytes()
    if gitblob(raw)!=MODEL_BLOB or gitblob(src)!=SRC_BLOB:raise ValueError("source or model blob mismatch")
    p,meta=enc.load_model(model)
    rows={s:generate(s,n,seed) for s,n,seed in [("train",1800,361804),("dev",300,381143),("cal",300,449403),("test",600,570112)]}
    manifest={s:{"n":len(r),"sha256":sha(json.dumps(r,sort_keys=True,separators=(",",":")).encode()),"families":sorted({x["family"] for x in r})} for s,r in rows.items()}
    for i,s in enumerate(rows):
        for t in list(rows)[i+1:]:
            if set(manifest[s]["families"])&set(manifest[t]["families"]) or {r["source"] for r in rows[s]}&{r["source"] for r in rows[t]}:raise ValueError("split overlap")
    b={s:enc.pack(r) for s,r in rows.items()};h={s:hiddens(p,b[s]) for s in ("train","dev")}
    anchor=p["v"].astype(np.float64)
    trials=[(i,x,h["train"],b["train"],h["dev"],b["dev"],anchor) for i,x in enumerate((0,.0001,.001,.005,.01,.03,.05,.1,.3,1,3,10))]
    with concurrent.futures.ProcessPoolExecutor(max_workers=4) as ex:res=list(ex.map(run_arm,trials))
    winner,v=min(res,key=lambda r:(r[0]["dev"]["nll"],r[0]["trial"]))
    candidate={k:x.copy() for k,x in p.items()};candidate["v"]=v
    # Test and calibration are scored only after dev selection.
    ca=enc.score_all(candidate,b["cal"]);T,threshold,upper=calibrate(ca,b["cal"])
    ts=enc.score_all(candidate,b["test"]);bs=enc.score_all(p,b["test"])
    def obj(w):
        loss,g=enc.loss_gradient(b["train"]["lex"]@w,b["train"])
        return loss+.001*np.dot(w,w),b["train"]["lex"].T@g+.002*w
    w=minimize(obj,np.zeros(12),jac=True,method="L-BFGS-B").x
    receipt=dict(schema="butler.incumbent-head-transfer/v1",sourceRevision=SOURCE,sourceBlob=SRC_BLOB,baseModelBlob=MODEL_BLOB,baseModelSha256=sha(raw),dataset=manifest,workerPids=sorted({x[0]["pid"] for x in res}),trials=[x[0] for x in res],selected=winner,headWeights=v.tolist(),frozenTensors=["E","W","b"],calibration=dict(temperature=T,threshold=threshold,upperRisk=upper),test=dict(incumbent=enc.metrics(bs,b["test"]),trained=enc.metrics(ts,b["test"]),trainedCalibrated=enc.metrics(ts,b["test"],T,threshold),fittedLexical=enc.metrics(b["test"]["lex"]@w,b["test"]),uniform=enc.metrics(np.zeros(len(ts)),b["test"])),productionEligible=False,promotion="none",exportedThreshold=1.01,externalCalls=0,elapsedSec=time.monotonic()-start,limits="Fictional status statements, not TimeLaw/ContractNLI or natural data. Twelve regularization trials, four process workers, dev-only selection, untouched test. Only v updated. Do not activate; compare against original domain holdouts before considering any promotion.")
    for key in ["E","W","b"]:
        if not np.array_equal(candidate[key],p[key]):raise ValueError("frozen tensor changed")
    (HERE/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n")
    print(json.dumps({k:receipt[k] for k in ("baseModelSha256","workerPids","selected","calibration","test","elapsedSec")},indent=2))
if __name__=="__main__":main()
