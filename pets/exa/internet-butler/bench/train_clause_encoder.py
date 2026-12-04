#!/usr/bin/env python3
"""Train the existing own encoder's second layer + listwise head on the admitted 55-row TimeLaw pilot.
No hosted judgments as targets, no network, no private text outside this process.
The 26k TimeLaw corpus is not silently reconstructed. This is a bounded pilot, not Jev parity.
"""
import argparse, base64, hashlib, json, os, pathlib, random, subprocess, tempfile, time
os.environ.setdefault("OPENBLAS_NUM_THREADS","1")
os.environ.setdefault("VECLIB_MAXIMUM_THREADS","2")
import numpy as np
from scipy.optimize import minimize
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(raw): return hashlib.sha256(raw).hexdigest()
def unpack(layer):
    return np.frombuffer(base64.b64decode(layer["weight"]),np.int8).astype(np.float64).reshape(layer["output"],layer["input"])*layer["scale"],np.array(layer["bias"],dtype=np.float64)
def partition(rows,seed):
    # Union all rows with the same provision ignoring dates, and any shared clause body.
    parents=list(range(len(rows))); anchors={}
    def find(i):
        while parents[i]!=i: parents[i]=parents[parents[i]];i=parents[i]
        return i
    for i,r in enumerate(rows):
        for k in ["family:"+r["family"]]+["clause:"+d for d in r["clauseDigests"]]:
            if k in anchors: parents[find(i)]=find(anchors[k])
            else: anchors[k]=i
    clusters={}
    for i,r in enumerate(rows): clusters.setdefault(find(i),[]).append(r)
    groups=list(clusters.values());random.Random(seed).shuffle(groups);groups.sort(key=len,reverse=True)
    split={k:[] for k in ("train","valid","test")};targets={"train":.60*len(rows),"valid":.20*len(rows),"test":.20*len(rows)}
    # Largest first; allocate the cluster to the largest relative remaining deficit.
    for g in groups:
        key=max(split,key=lambda k:(targets[k]-len(split[k]))/targets[k])
        split[key].extend(g)
    assert all(split.values()) and len(groups)>=6
    for k in split:
        for j in split:
            if k==j: continue
            assert not ({x["family"] for x in split[k]}&{x["family"] for x in split[j]})
            assert not ({d for x in split[k] for d in x["clauseDigests"]}&{d for x in split[j] for d in x["clauseDigests"]})
    return split,groups
def batch(rows,h):
    u=[];v=[];lex=[];ranges=[];gold=[]
    for r in rows:
        a=len(u);n=len(r["v"]);u += [h[r["u"]]]*n;v += [h[i] for i in r["v"]];lex += r["lex"];ranges.append(slice(a,a+n));gold.append(np.array(r["gold"],int))
    return np.asarray(u),np.asarray(v),np.asarray(lex),ranges,gold
def unit(z):
    rel=np.maximum(z,0);n=np.maximum(np.linalg.norm(rel,axis=1,keepdims=True),1e-8);return rel/n,n
def forward(b,w2,b2,w,lexonly=False):
    a,c,lex,_,_=b
    if lexonly: return lex@w,(lex,)
    zu=a@w2.T+b2;zv=c@w2.T+b2;u,nu=unit(zu);v,nv=unit(zv)
    f=np.concatenate([lex,4*u,4*v,4*np.abs(u-v),16*u*v],axis=1)
    return f@w,(f,u,v,nu,nv,zu,zv)
def nll(z,b,T=1.,grad=False):
    _,_,_,ranges,gold=b;loss=0.;g=np.zeros(len(z));ps=[]
    for sl,y in zip(ranges,gold):
        zz=z[sl]/T;zz=zz-zz.max();p=np.exp(zz);p/=p.sum();mass=max(p[y].sum(),1e-15)
        loss-=np.log(mass);ps.append(p)
        if grad:
            gg=p.copy();gg[y]-=p[y]/mass;g[sl]=gg/(len(ranges)*T)
    return loss/len(ranges),g,ps
def metrics(z,b,T=1.,threshold=0.):
    loss,_,ps=nll(z,b,T);hits=[];brier=[];conf=[];selected=[]
    for p,y in zip(ps,b[4]):
        tops=np.flatnonzero(p==p.max());correct=float(np.isin(tops,y).mean());hits.append(correct);conf.append(float(p.max()));selected.append(p.max()>=threshold and len(tops)==1)
        # Multiple identical gold clauses share one semantic answer. Treat gold set as a uniform target.
        target=np.zeros(len(p));target[y]=1/len(y);brier.append(float(((p-target)**2).sum()/2))
    hits=np.array(hits);conf=np.array(conf);selected=np.array(selected);n=len(hits);ece=0.
    for i in range(10):
        ids=np.minimum(9,(conf*10).astype(int))==i
        if ids.any(): ece+=float(ids.mean()*abs(conf[ids].mean()-hits[ids].mean()))
    return {"n":n,"accuracy":float(hits.mean()),"logLoss":float(loss),"brier":float(np.mean(brier)),"ece":ece,"coverage":float(selected.mean()),"selectiveAccuracy":float(hits[selected].mean()) if selected.any() else None,"answered":int(selected.sum())}
def train(arm,tr,va,w0,b0,seed,init_head=None,select=True):
    lexical=arm=="lexical";tune=arm in ("fine_tuned","random_e2")
    rng=np.random.default_rng(seed)
    initw=rng.normal(0,.05,w0.shape) if arm=="random_e2" else w0.copy()
    initb=np.zeros_like(b0) if arm=="random_e2" else b0.copy()
    d=12 if lexical else 396;nw=initw.size
    head0=np.zeros(d) if init_head is None else np.asarray(init_head).copy()
    initial=np.r_[head0,initw.ravel(),initb] if tune else head0
    def parse(p):return (p[:d],p[d:d+nw].reshape(initw.shape),p[d+nw:]) if tune else (p,initw,initb)
    def objective(p):
        w,w2,b2=parse(p);z,aux=forward(tr,w2,b2,w,lexical);loss,g,_=nll(z,tr,grad=True)
        f=aux[0];reg=.002;loss+=reg*np.sum(w*w)/2;dw=f.T@g+reg*w
        if not tune:return loss,dw
        _,u,v,nu,nv,zu,zv=aux;gf=g[:,None]*w[None,12:]
        gu,gv,gd,gp=np.split(gf,4,axis=1);sg=np.sign(u-v)
        du=4*gu+4*gd*sg+16*gp*v;dv=4*gv-4*gd*sg+16*gp*u
        dzu=(du-u*np.sum(du*u,axis=1,keepdims=True))/nu*(zu>0)
        dzv=(dv-v*np.sum(dv*v,axis=1,keepdims=True))/nv*(zv>0)
        anchor=.002;delta=w2-initw;dbdelta=b2-initb;loss+=anchor*(np.sum(delta*delta)+np.sum(dbdelta*dbdelta))/2
        dW=dzu.T@tr[0]+dzv.T@tr[1]+anchor*delta;dB=dzu.sum(0)+dzv.sum(0)+anchor*dbdelta
        return loss,np.r_[dw,dW.ravel(),dB]
    candidates=[]
    def record(p):
        w,w2,b2=parse(p);z,_=forward(va,w2,b2,w,lexical)
        candidates.append((nll(z,va)[0],p.copy()))
    record(initial)
    # Fixed training budget; validation chooses the checkpoint, never the test.
    steps=[0]
    def callback(p):
        steps[0]+=1
        if steps[0]%5==0:record(p)
    opt=minimize(objective,initial,jac=True,method="L-BFGS-B",callback=callback,options={"maxiter":60,"ftol":1e-10,"maxls":30})
    record(opt.x);best=min(candidates,key=lambda x:x[0])[1] if select else opt.x;w,w2,b2=parse(best)
    zv,_=forward(va,w2,b2,w,lexical)
    T=min([.5,.75,1,1.5,2,3,4,6,8],key=lambda t:nll(zv,va,t)[0])
    thresholds=[.6,.7,.8,.85,.9,.95,.98]
    threshold=1.01
    for t in thresholds:
        m=metrics(zv,va,T,t)
        if m["answered"]>=8 and m["selectiveAccuracy"]>=.95:threshold=t;break
    return w,w2,b2,T,threshold,{"iterations":int(opt.nit),"optimizerSuccess":bool(opt.success),"validationCheckpointCandidates":len(candidates),"trainLoss":float(objective(best)[0]),"encoderDeltaL2":float(np.linalg.norm(w2-w0)),"encoderBiasDeltaL2":float(np.linalg.norm(b2-b0)),"finalEncoderDeltaL2":float(np.linalg.norm(parse(opt.x)[1]-w0)),"finalTrainLoss":float(objective(opt.x)[0])}
def encode(x):return base64.b64encode(np.asarray(x,dtype="<f4").tobytes()).decode("ascii")
def main():
    a=argparse.ArgumentParser();a.add_argument("--node",required=True);a.add_argument("--out",required=True);a.add_argument("--seed",type=int,default=20261204);a.add_argument("--augment",action="store_true");args=a.parse_args()
    start=time.monotonic();out=pathlib.Path(args.out);out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        path=pathlib.Path(tmp)/"inputs.json";subprocess.run([args.node,str(ROOT/"bench/prepare_clause_encoder.mjs"),str(path)],check=True,cwd=ROOT)
        inp=json.loads(path.read_text())
    split,clusters=partition(inp["rows"],args.seed)
    if args.augment:
        with tempfile.TemporaryDirectory() as tmp:
            path=pathlib.Path(tmp)/"inputs.json";admitted=pathlib.Path(tmp)/"train.json";admitted.write_text(json.dumps([r["index"] for r in split["train"]]))
            subprocess.run([args.node,str(ROOT/"bench/prepare_clause_encoder.mjs"),str(path),str(admitted)],check=True,cwd=ROOT)
            inp=json.loads(path.read_text())
        assert all(r["index"] in {x["index"] for x in split["train"]} for r in inp["augment"])
        split,clusters=partition(inp["rows"],args.seed)
    raw=(ROOT/"bench/models/warpfield-v2-encoder.json").read_bytes();back=json.loads(raw);w1,b1=unpack(back["layers"]["e1"]);w0,b0=unpack(back["layers"]["e2"])
    h=np.maximum(np.asarray(inp["vectors"],dtype=np.float64)@w1.T+b1,0)
    B={k:batch(v,h) for k,v in split.items()}
    report={"schema":"butler.clause-encoder-training/v1","seed":args.seed,"sourceSha256":inp["sourceSha256"],"backboneSha256":sha(raw),"backboneSource":back["source"],"split":{k:{"rows":len(v),"families":sorted(set(r["family"] for r in v)),"indices":[r["index"] for r in v],"pairs":sum(len(r["v"]) for r in v)} for k,v in split.items()},"clusters":len(clusters),"arms":{},"scope":"historical generator-recovered pilot only; no Jev output used as label; no independent human gold; not deployed"}
    # Read historical Jev correctness only AFTER all training and validation selection.
    trained={}
    for arm in ("lexical","frozen","fine_tuned","random_e2"):
        w,w2,b2,T,t,details=train(arm,B["train"],B["valid"],w0,b0,args.seed)
        z,_=forward(B["valid"],w2,b2,w,arm=="lexical");report["arms"][arm]={"validation":metrics(z,B["valid"],T,t),"temperature":T,"threshold":t,**details}
        trained[arm]=(w,w2,b2,T,t)
    if args.augment:
        aug=inp["augment"]
        assert len(aug)>100
        report["augmentation"]={"rows":len(aug),"families":sorted(set(r["family"] for r in aug)),"scope":"known source-origin retrieval only; not generated legal applicability labels; exclusively training families"}
        pre=batch(aug,h)
        for arm in ("lexical","frozen","fine_tuned","random_e2"):
            wpre,w2pre,b2pre,_,_,prestats=train(arm,pre,B["valid"],w0,b0,args.seed,select=False)
            downstream="fine_tuned" if arm in ("fine_tuned","random_e2") else arm
            w,w2,b2,T,t,details=train(downstream,B["train"],B["valid"],w2pre,b2pre,args.seed,init_head=wpre)
            name=arm+"_aug";z,_=forward(B["valid"],w2,b2,w,arm=="lexical")
            report["arms"][name]={"validation":metrics(z,B["valid"],T,t),"temperature":T,"threshold":t,"pretraining":prestats,"totalEncoderDeltaL2":float(np.linalg.norm(w2-w0)),**details}
            trained[name]=(w,w2,b2,T,t)
    chosen=min(report["arms"],key=lambda k:report["arms"][k]["validation"]["logLoss"]);report["selectedByValidationNll"]=chosen
    for arm,(w,w2,b2,T,t) in trained.items():
        z,_=forward(B["test"],w2,b2,w,arm.startswith("lexical"));report["arms"][arm]["test"]=metrics(z,B["test"],T,t)
    overlap=B["test"][2][:,0];report["overlapBaseline"]=metrics(overlap,B["test"])
    # Preserve the actual fine-tuned encoder even if the conventional baseline won.
    export_arm="fine_tuned_aug" if args.augment else "fine_tuned";w,w2,b2,T,t=trained[export_arm];model={"schema":"butler.clause-encoder/v1","arm":"fine_tuned","trainingArm":export_arm,"sourceBlob":back["source"]["blob"],"e2Weight":encode(w2),"e2Bias":encode(b2),"w":np.asarray(w,dtype=np.float32).tolist(),"temperature":T,"threshold":t,"productionEligible":False}
    # Re-read exported float32 model for reference parity against JS on held-out clauses.
    w2q=np.frombuffer(base64.b64decode(model["e2Weight"]),dtype="<f4").reshape(w0.shape).astype(float);b2q=np.frombuffer(base64.b64decode(model["e2Bias"]),dtype="<f4").astype(float)
    zz,_=forward(B["test"],w2q,b2q,np.asarray(model["w"]),False)
    report["parity"]=[{"index":r["index"],"scores":zz[sl].tolist()} for r,sl in zip(split["test"],B["test"][3])]
    report["exportedArm"]=export_arm;report["exportedEncoderDeltaL2"]=float(np.linalg.norm(w2-w0));report["elapsedSec"]=time.monotonic()-start
    (out/"clause-encoder-v1.json").write_text(json.dumps(model,separators=(",",":"))+"\n")
    (out/"clause-encoder-training.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="parity"},indent=2))
if __name__=="__main__":main()
