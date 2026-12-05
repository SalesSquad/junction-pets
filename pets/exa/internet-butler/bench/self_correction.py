"""Offline diagnostic second-pass router. Never authorizes a model or external action."""
import itertools
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from train_contractnli import examples,annotations,LABELS,SEED

def checked(p):
    p=np.asarray(p,dtype=float)
    if p.ndim!=2 or p.shape[1]!=3 or not len(p) or not np.isfinite(p).all() or (p<0).any() or not np.allclose(p.sum(1),1,atol=1e-6,rtol=0):
        raise ValueError("invalid probability matrix")
    return p

def route(primary,alternate,policy):
    a,b=checked(primary),checked(alternate)
    if a.shape!=b.shape:raise ValueError("different case counts")
    cap,floor,weight=policy
    if not all(np.isfinite([cap,floor,weight])) or not 0<=cap<=1 or not 0<=floor<=1 or not 0<=weight<=1:raise ValueError("invalid policy")
    # Second view only changes low-confidence disagreements; ties never trigger.
    ap,bp=a.argmax(1),b.argmax(1)
    unique=(a==a.max(1,keepdims=True)).sum(1)==1
    unique&=(b==b.max(1,keepdims=True)).sum(1)==1
    mask=unique&(ap!=bp)&(a.max(1)<=cap)&(b.max(1)>=floor)&(weight>0)
    out=a.copy();out[mask]=(1-weight)*a[mask]+weight*b[mask]
    return out,mask

def choose(primary,alternate,y):
    # No-op is a candidate; dev only. Penalize harmful replacements before NLL tie-break.
    a,b=checked(primary),checked(alternate);y=np.asarray(y)
    if y.shape!=(len(a),) or not np.isin(y,[0,1,2]).all():raise ValueError("invalid labels")
    base=a.argmax(1)==y
    candidates=[]
    for policy in [(0.,1.,0.)]+list(itertools.product([.55,.65,.75,.85,.95,1.],[.5,.65,.8,.9],[.5,.75,1.])):
        p,m=route(a,b,policy);hit=p.argmax(1)==y
        gain=int((~base&hit).sum());harm=int((base&~hit).sum())
        loss=float(-np.log(np.clip(p[np.arange(len(y)),y],1e-12,1)).mean())
        candidates.append((-(gain-harm),harm,int(m.sum()),loss,policy))
    return min(candidates)[-1]

def changes(primary,corrected,mask,y):
    a=checked(primary);b=checked(corrected);y=np.asarray(y);m=np.asarray(mask)
    if a.shape!=b.shape or y.shape!=(len(a),) or m.shape!=(len(a),) or m.dtype!=bool:raise ValueError("unaligned audit")
    before=a.argmax(1)==y;after=b.argmax(1)==y
    return dict(escalated=int(m.sum()),corrected=int((~before&after).sum()),regressed=int((before&~after).sum()),unchangedWrong=int((~before&~after).sum()),n=len(a))

def full_view(docs,labels,rankers,rows):
    # Whole-document classifier supplies a different evidence view. Fit exclusively on train.
    train=[]
    for d in docs["train"]:
        for h,a in annotations(d).items():
            if h in labels and a["choice"] in LABELS:train.append((d["text"],h,LABELS.index(a["choice"])))
    tf=TfidfVectorizer(analyzer="char",ngram_range=(3,5),min_df=3,max_features=40000,dtype=np.float32,sublinear_tf=True)
    tf.fit(list(dict.fromkeys(t[0] for t in train)))
    X=tf.transform([t[0] for t in train]);h=np.array([t[1] for t in train]);y=np.array([t[2] for t in train])
    out={};aligned={}
    for k in ("dev","cal","test"):
        entries=[]
        for d in docs[k]:
            for row in examples([d],labels,rankers):entries.append((row,d["text"]))
        if len(entries)!=len(rows[k]) or any(r!=s for (r,_),s in zip(entries,rows[k])):raise ValueError("full-view alignment mismatch")
        aligned[k]=(tf.transform([t for _,t in entries]),np.array([r["hypothesis"] for r,_ in entries]))
        out[k]=np.zeros((len(entries),3))
    for key in sorted(labels):
        ids=np.flatnonzero(h==key);yy=y[ids];prior=np.bincount(yy,minlength=3)+1
        model=LogisticRegression(C=4,max_iter=150,solver="lbfgs",random_state=SEED).fit(X[ids],yy) if len(set(yy))>=2 else None
        for k,(xx,hh) in aligned.items():
            ix=np.flatnonzero(hh==key)
            if not len(ix):continue
            if model is None:out[k][ix]=prior/prior.sum()
            else:
                q=np.full((len(ix),3),1e-6);q[:,model.classes_]=model.predict_proba(xx[ix]);q/=q.sum(1,keepdims=True);out[k][ix]=q
    return {k:checked(v) for k,v in out.items()}
