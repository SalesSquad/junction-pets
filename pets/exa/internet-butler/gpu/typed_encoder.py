#!/usr/bin/env python3
"""Experimental shared-evidence neural option scorer. NumPy/SciPy CPU, no network.
The model is deliberately not a legal authority or a production DecisionProvider.
One evidence representation per group; learned query/option attention and shared head.
"""
import base64, hashlib, json, math, os, re, tempfile, time
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import HashingVectorizer
from scipy.special import logsumexp, softmax

DIM, WIDTH, CHUNKS, HIDDEN = 4096, 32, 4, 48
UNKNOWN = "Insufficient evidence to decide"
SCHEMA = "butler.typed-encoder/v2"
VEC = HashingVectorizer(n_features=DIM, analyzer="char_wb", ngram_range=(2,4),
                        alternate_sign=True, norm="l2", dtype=np.float32,
                        lowercase=True)
def chunks(text):
    if not isinstance(text,str) or not text.strip() or len(text)>24000:
        raise ValueError("invalid bounded evidence")
    ws=text.split(); k=min(CHUNKS,len(ws))
    return [" ".join(ws[i*len(ws)//k:(i+1)*len(ws)//k]) for i in range(k)]+[""]*(CHUNKS-k)
def _lexical_source(s):
    lower=s.lower(); a=re.findall(r"[^\W_]+",lower,re.UNICODE)
    aa=set(a); an={x for x in a if x.isdigit()}; ag=set(zip(a,a[1:]))
    return lower,len(a),aa,an,ag

def _lexical_with_source(source,q):
    lower,na,aa,an,ag=source
    qlower=q.lower(); b=re.findall(r"[^\W_]+",qlower,re.UNICODE)
    bb=set(b); both=len(aa&bb); bn={x for x in b if x.isdigit()}
    bg=set(zip(b,b[1:]))
    neg={"no","not","never","ei","nicht","kein","inte","without"}
    return [both/max(1,len(bb)),both/max(1,len(aa)),both/max(1,len(aa|bb)),
            len(ag&bg)/max(1,len(bg)),len(an&bn)/max(1,len(bn)),
            float(bool(bn-an)),float(bool(an)),float(bool(bn)),
            float(bool(aa&neg)!=bool(bb&neg)),min(1,len(b)/max(1,na)),
            float(qlower in lower),min(1,na/100)]

def lexical(s,q):
    return _lexical_with_source(_lexical_source(s),q)
def gold_indices(row, n):
    gold=row.get("gold")
    if (not isinstance(gold,(list,tuple)) or not gold
        or any(type(g) is not int or not 0<=g<n for g in gold)
        or len(set(gold))!=len(gold)):
        raise ValueError("invalid gold option indices")
    return np.asarray(gold,dtype=np.intp)

def unknown_index(row,n):
    if "unknown" not in row:return None
    u=row["unknown"]
    if type(u) is not int or not 0<=u<n:raise ValueError("invalid unknown option index")
    return u

def pack(rows):
    sources,opts,lex,groups,offsets,mask=[],[],[],[],[0],[]
    for i,r in enumerate(rows):
        cs=chunks(r["source"]); sources.extend(cs); mask.append([bool(c) for c in cs])
        if not isinstance(r["options"],(list,tuple)) or not 2<=len(r["options"])<=32:raise ValueError("invalid option group")
        gold_indices(r,len(r["options"]))
        unknown_index(r,len(r["options"]))
        source_lex=_lexical_source(r["source"])
        for o in r["options"]:
            text=r["question"]+"\n"+o
            opts.append(text); lex.append(_lexical_with_source(source_lex,text));groups.append(i)
        offsets.append(len(opts))
    return {"s":VEC.transform(sources),"q":VEC.transform(opts),"lex":np.array(lex,np.float32),
            "g":np.asarray(groups,np.int32),"offsets":np.asarray(offsets,np.int32),
            "mask":np.asarray(mask,bool),"rows":rows}
def init(seed=20261204):
    r=np.random.default_rng(seed)
    return {"E":r.normal(0,.24,(DIM,WIDTH)).astype("f"),"W":r.normal(0,.10,(4*WIDTH+12,HIDDEN)).astype("f"),
            "b":np.zeros(HIDDEN,"f"),"v":r.normal(0,.04,HIDDEN).astype("f")}
def select(data,idx):
    ids=np.concatenate([np.arange(data["offsets"][i],data["offsets"][i+1]) for i in idx])
    counts=np.diff(data["offsets"])[idx]
    return {"s":data["s"][(idx[:,None]*CHUNKS+np.arange(CHUNKS)).ravel()],
            "q":data["q"][ids],"lex":data["lex"][ids],
            "g":np.repeat(np.arange(len(idx)),counts),
            "offsets":np.r_[0,np.cumsum(counts)],"mask":data["mask"][idx],
            "rows":[data["rows"][i] for i in idx]}
def forward(p,b,cache=False):
    S=np.tanh(b["s"]@p["E"]).reshape(-1,CHUNKS,WIDTH)
    Q=np.tanh(b["q"]@p["E"])
    G=b["g"]; SG=S[G]
    A=softmax(np.where(b["mask"][G],np.einsum("pkd,pd->pk",SG,Q)/math.sqrt(WIDTH),-1e9),axis=1)
    C=np.einsum("pk,pkd->pd",A,SG)
    F=np.concatenate([Q,C,Q*C,np.abs(Q-C),b["lex"]],axis=1)
    H=np.tanh(F@p["W"]+p["b"]); scores=H@p["v"]
    return (scores,(S,Q,G,SG,A,C,F,H)) if cache else scores
def checked_scores(scores,b):
    z=np.asarray(scores)
    offsets=np.asarray(b["offsets"])
    n=len(b["rows"])
    if (z.ndim!=1 or z.dtype.kind not in "fiu" or not np.isfinite(z).all()
        or not n or offsets.ndim!=1 or offsets.dtype.kind not in "iu"
        or len(offsets)!=n+1 or offsets[0]!=0 or offsets[-1]!=len(z)
        or np.any(offsets[1:]<=offsets[:-1])):
        raise ValueError("invalid score batch or offsets")
    return z if z.dtype.kind=="f" else z.astype("d")
def finite_scalar(x):
    try:
        return isinstance(x,(int,float,np.integer,np.floating)) and not isinstance(x,(bool,np.bool_)) and math.isfinite(x)
    except OverflowError:
        return False
def loss_gradient(scores,b):
    scores=checked_scores(scores,b)
    grad=np.zeros_like(scores); total=0.
    for i,row in enumerate(b["rows"]):
        lo,hi=b["offsets"][i:i+2]; z=scores[lo:hi].astype("d")
        if not np.isfinite(z).all(): raise ValueError("unrepresentable score range")
        with np.errstate(over="ignore",invalid="ignore"):
            centered=z-z.max()
        if not np.isfinite(centered).all(): raise ValueError("unrepresentable score range")
        p=softmax(z)
        gold=gold_indices(row,len(z))
        # Compute the conditional gold distribution independently: its mass
        # can underflow in the full softmax even for finite model scores.
        z=centered
        total+=float(logsumexp(z)-logsumexp(z[gold]))
        p[gold]-=softmax(z[gold]);grad[lo:hi]=p
    if not math.isfinite(total): raise ValueError("unrepresentable aggregate loss")
    return total/len(b["rows"]),grad/len(b["rows"])
def backward(p,b,aux,ds):
    S,Q,G,SG,A,C,F,H=aux
    dH=ds[:,None]*p["v"]*(1-H*H)
    dF=dH@p["W"].T
    dq,dc,dp,da=np.split(dF[:,:4*WIDTH],4,axis=1)
    sign=np.sign(Q-C)
    dq=dq+dp*C+da*sign;dc=dc+dp*Q-da*sign
    dA=np.einsum("pd,pkd->pk",dc,SG)
    dL=A*(dA-(A*dA).sum(axis=1,keepdims=True))/math.sqrt(WIDTH)
    dq+=np.einsum("pk,pkd->pd",dL,SG)
    dSG=A[:,:,None]*dc[:,None,:]+dL[:,:,None]*Q[:,None,:]
    dS=np.zeros_like(S);np.add.at(dS,G,dSG)
    return {"E":np.asarray(b["s"].T@(dS*(1-S*S)).reshape(-1,WIDTH)+b["q"].T@(dq*(1-Q*Q))),
            "W":F.T@dH,"b":dH.sum(axis=0),"v":H.T@ds}
def fit(data,dev,epochs=3,seed=20261204,batch=64,initial=None):
    p=init(seed) if initial is None else {k:np.asarray(v,dtype=np.float32).copy() for k,v in initial.items()};m={k:np.zeros_like(v) for k,v in p.items()};v={k:np.zeros_like(x) for k,x in p.items()}
    rng=np.random.default_rng(seed);history=[];step=0;best=None;best_loss=float("inf")
    for ep in range(epochs):
        order=rng.permutation(len(data["rows"]));ls=[]
        for i in range(0,len(order),batch):
            b=select(data,order[i:i+batch]);s,a=forward(p,b,True);loss,ds=loss_gradient(s,b)
            grads=backward(p,b,a,ds);step+=1;ls.append(loss)
            for k,g in grads.items():
                g=np.clip(g,-1,1);m[k]=.9*m[k]+.1*g;v[k]=.999*v[k]+.001*g*g
                p[k]-=.004*(m[k]/(1-.9**step))/(np.sqrt(v[k]/(1-.999**step))+1e-8)
        d=metrics(score_all(p,dev),dev);entry={"epoch":ep+1,"trainNll":float(np.mean(ls)),"dev":d,"steps":step};history.append(entry)
        print(json.dumps({"event":"epoch",**entry}),flush=True)
        if d["nll"]<best_loss:best_loss=d["nll"];best={k:x.copy() for k,x in p.items()}
    return best,history
def score_all(p,data,batch=96):
    return np.concatenate([forward(p,select(data,np.arange(i,min(i+batch,len(data["rows"]))))) for i in range(0,len(data["rows"]),batch)])
def metrics(scores,b,T=1.,threshold=0.):
    scores=checked_scores(scores,b)
    if not finite_scalar(T) or T<=0 or not finite_scalar(threshold) or threshold<0:
        raise ValueError("invalid calibration temperature or threshold")
    hit=[];nll=[];br=[];conf=[];selected=[];unknown=[]
    for i,r in enumerate(b["rows"]):
        lo,hi=b["offsets"][i:i+2];raw=scores[lo:hi].astype("d")
        with np.errstate(over="ignore",invalid="ignore"):
            z=raw/T
            if not np.isfinite(z).all(): z=(raw-raw.max())/T
            z-=z.max()
        if not np.isfinite(z).all(): raise ValueError("unrepresentable calibrated score range")
        p=softmax(z);gold=gold_indices(r,len(z))
        best=int(np.argmax(p));tops=np.flatnonzero(p==p.max());correct=float(np.isin(tops,gold).mean())
        hit.append(correct);conf.append(float(p.max()));nll.append(float(logsumexp(z)-logsumexp(z[gold])))
        y=np.zeros(len(p));y[gold]=1/len(gold);br.append(float(((p-y)**2).sum()/2))
        u=unknown_index(r,len(z));unknown.append(u is not None and best==u)
        selected.append(len(tops)==1 and p.max()>=threshold and not unknown[-1])
    h=np.array(hit);c=np.array(conf);s=np.array(selected);e=0.
    for j in range(10):
        ids=np.minimum(9,(c*10).astype(int))==j
        if ids.any():e+=float(ids.mean()*abs(c[ids].mean()-h[ids].mean()))
    with np.errstate(over="ignore",invalid="ignore"):
        mean_nll=float(np.mean(nll))
    if not math.isfinite(mean_nll): raise ValueError("unrepresentable aggregate loss")
    return {"n":len(h),"accuracy":float(h.mean()),"nll":mean_nll,"brierHalfSum":float(np.mean(br)),
            "ece":e,"coverage":float(s.mean()),"answered":int(s.sum()),
            "selectiveAccuracy":float(h[s].mean()) if s.any() else None}
_MODEL_SHAPES={"E":(DIM,WIDTH),"W":(4*WIDTH+12,HIDDEN),"b":(HIDDEN,),"v":(HIDDEN,)}
_MODEL_KEYS={"schema","productionEligible","dimensions","arrays"}
def _unique_object(pairs):
    obj={}
    for key,value in pairs:
        if key in obj: raise ValueError("duplicate checkpoint key")
        obj[key]=value
    return obj

def _finite_json_float(token):
    value=float(token)
    if not math.isfinite(value): raise ValueError("nonfinite checkpoint metadata")
    return value

def _checkpoint_json(text):
    return json.loads(text,object_pairs_hook=_unique_object,
                      parse_float=_finite_json_float,parse_constant=_finite_json_float)

def save_model(path,p,meta):
    if (not isinstance(meta,dict) or any(type(k) is not str for k in meta)
        or _MODEL_KEYS.intersection(meta)):
        raise ValueError("reserved or invalid checkpoint metadata")
    # Round-trip metadata alone to reject duplicate coerced keys and nonfinite values.
    _checkpoint_json(json.dumps(meta,allow_nan=False))
    if not isinstance(p,dict) or set(p)!=set(_MODEL_SHAPES):
        raise ValueError("invalid tensor keys")
    arrays={}
    for k,v in p.items():
        raw=np.asarray(v)
        if raw.shape!=_MODEL_SHAPES[k] or raw.dtype.kind not in "fiu":
            raise ValueError("invalid tensor shape or dtype")
        with np.errstate(over="ignore",invalid="ignore"):
            x=raw.astype("<f4")
        if not np.isfinite(x).all(): raise ValueError("nonfinite checkpoint tensor")
        arrays[k]={"shape":list(x.shape),"f32le":base64.b64encode(x.tobytes()).decode()}
    payload=json.dumps({"schema":SCHEMA,"productionEligible":False,"dimensions":[DIM,WIDTH,CHUNKS,HIDDEN],"arrays":arrays,**meta},separators=(",",":"),allow_nan=False)+"\n"
    if len(payload.encode("utf-8")) > MAX_MODEL_BYTES:
        raise ValueError("model exceeds byte limit")
    target=Path(path); tmp=None
    try:
        with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",dir=target.parent,
                                         prefix=".encoder-",delete=False) as out:
            tmp=Path(out.name); out.write(payload); out.flush(); os.fsync(out.fileno())
        os.replace(tmp,target)
    finally:
        if tmp is not None: tmp.unlink(missing_ok=True)

MAX_MODEL_BYTES=4*1024*1024
_UNPINNED=object()
def load_model(path,expected_sha256=_UNPINNED):
    with Path(path).open("rb") as stream:
        raw=stream.read(MAX_MODEL_BYTES+1)
    if len(raw)>MAX_MODEL_BYTES:raise ValueError("model exceeds byte limit")
    if expected_sha256 is not _UNPINNED and (not isinstance(expected_sha256,str) or hashlib.sha256(raw).hexdigest()!=expected_sha256):
        raise ValueError("model digest mismatch")
    j=_checkpoint_json(raw.decode("utf-8","strict"))
    if (not isinstance(j,dict) or j.get("schema")!=SCHEMA or j.get("productionEligible") is not False
        or j.get("dimensions")!=[DIM,WIDTH,CHUNKS,HIDDEN]
        or not all(type(d) is int for d in j["dimensions"])):
        raise ValueError("unqualified model")
    arrays=j.get("arrays")
    if not isinstance(arrays,dict) or set(arrays)!=set(_MODEL_SHAPES):
        raise ValueError("invalid tensor keys")
    p={}
    for k,shape in _MODEL_SHAPES.items():
        a=arrays[k]
        if (not isinstance(a,dict) or set(a)!={"shape","f32le"}
            or not isinstance(a["shape"],list) or tuple(a["shape"])!=shape
            or not all(type(d) is int for d in a["shape"]) or not isinstance(a["f32le"],str)):
            raise ValueError("invalid tensor shape or encoding")
        x=np.frombuffer(base64.b64decode(a["f32le"],validate=True),dtype="<f4")
        if x.size!=math.prod(shape) or not np.isfinite(x).all():raise ValueError("invalid tensors")
        p[k]=x.reshape(shape).copy()
    return p,j
def prepare_source(p,text):
    cs=chunks(text)
    return np.tanh(VEC.transform(cs)@p["E"]),np.asarray([bool(c) for c in cs])
def score_prepared(p,prepared,source,question,options):
    S,mask=prepared;Q=np.tanh(VEC.transform([question+"\n"+x for x in options])@p["E"])
    A=softmax(np.where(mask[None,:],Q@S.T/math.sqrt(WIDTH),-1e9),axis=1);C=A@S
    source_lex=_lexical_source(source)
    L=np.asarray([_lexical_with_source(source_lex,question+"\n"+x) for x in options],np.float32)
    F=np.concatenate([Q,C,Q*C,np.abs(Q-C),L],axis=1)
    return np.tanh(F@p["W"]+p["b"])@p["v"]
