#!/usr/bin/env python3
"""Local-only experimental decision runtime. Never authorizes an action or a source.
One source encoding per request; unknown is distinct from low confidence.
No external calls, no implicit fallback, no persisted request text.
"""
import hashlib, json, math, re, time
from typing import Protocol

UNKNOWN="Insufficient evidence to decide"
SCHEMA="butler.typed-shadow/v1"
MAX_QUESTIONS=100
MAX_OPTIONS=16
MAX_SOURCE=24000
MAX_TEXT=6000
MAX_REQUEST_CHARS=160000

def exact_text(x,limit):
    if not isinstance(x,str) or not x.strip() or len(x)>limit: raise ValueError("invalid bounded text")
    return x
def canonical(x):
    return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False)
def digest(x):
    return hashlib.sha256(canonical(x).encode("utf-8")).hexdigest()
def compile_question(q):
    if not isinstance(q,dict) or not isinstance(q.get("name"),str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}",q["name"]):raise ValueError("invalid question name")
    name=q["name"];kind=q.get("kind")
    if kind not in ("yesno","choice","score"):raise ValueError("unsupported question kind")
    instructions=exact_text(q.get("instructions"),MAX_TEXT)
    if kind=="yesno":
        if set(q)-{"name","kind","instructions","yes","no"}:raise ValueError("unexpected binary fields")
        yes=q.get("yes","supported by the evidence");no=q.get("no","contradicted by the evidence")
        if ("yes" in q)!=("no" in q):raise ValueError("both binary criteria required")
        values=["Yes: "+exact_text(yes,MAX_TEXT),"No: "+exact_text(no,MAX_TEXT)]
        keys=["yes","no"]
    elif kind=="choice":
        if set(q)-{"name","kind","instructions","options"}:raise ValueError("unexpected choice fields")
        opts=q.get("options")
        if not isinstance(opts,dict) or not 2<=len(opts)<MAX_OPTIONS:raise ValueError("invalid options")
        keys=list(opts)
        if any(not re.fullmatch(r"[A-Za-z0-9_-]{1,64}",k) for k in keys):raise ValueError("invalid option identifier")
        values=[exact_text(opts[k],MAX_TEXT) for k in keys]
    else:
        if set(q)-{"name","kind","instructions","levels"}:raise ValueError("unexpected score fields")
        values=q.get("levels")
        if not isinstance(values,list) or not 2<=len(values)<=10:raise ValueError("invalid score levels")
        values=[exact_text(x,MAX_TEXT) for x in values];keys=list(map(str,range(len(values))))
    if len(set(values))!=len(values) or UNKNOWN in values:raise ValueError("duplicate or reserved option")
    return {"name":name,"kind":kind,"question":instructions,"keys":keys,"options":values+[UNKNOWN],"unknown":len(values)}
def validate_request(req):
    if not isinstance(req,dict) or set(req)!={"schema","mode","source","questions"} or req["schema"]!=SCHEMA or req["mode"]!="shadow":raise ValueError("explicit shadow request required")
    s=exact_text(req["source"],MAX_SOURCE);qs=req["questions"]
    if not isinstance(qs,list) or not 1<=len(qs)<=MAX_QUESTIONS:raise ValueError("invalid question count")
    if len(canonical(req))>MAX_REQUEST_CHARS:raise ValueError("request exceeds character budget")
    compiled=[compile_question(q) for q in qs]
    if len({q["name"] for q in compiled})!=len(compiled):raise ValueError("duplicate question names")
    return s,compiled
def softmax(z,T):
    if not math.isfinite(T) or T<=0 or not z or any(not math.isfinite(float(x)) for x in z):raise ValueError("invalid logits or temperature")
    m=max(z);e=[math.exp((float(x)-float(m))/T) for x in z];s=sum(e)
    return [x/s for x in e]
def decode(q,raw,cal):
    if len(raw)!=len(q["options"]):raise ValueError("missing option logits")
    T=cal.get("temperature",1.0);threshold=cal.get("threshold",1.01)
    if not isinstance(threshold,(int,float)) or not math.isfinite(threshold) or not 0<=threshold<=1.01:raise ValueError("invalid threshold")
    ps=softmax(raw,T);k=ps.index(max(ps));unk=ps[-1];tie=ps.count(max(ps))>1
    diagnostic={"name":q["name"],"kind":q["kind"],"probabilities":dict(zip(q["keys"],ps[:-1])),
                "unknownProbability":unk,"confidence":ps[k],"wouldAbstain":k==q["unknown"] or tie or ps[k]<threshold,
                "abstentionReason":"unknown" if k==q["unknown"] else "tie" if tie else "low_confidence" if ps[k]<threshold else None}
    # These are unconditional probability masses. No renormalization hides unknown.
    if q["kind"]=="yesno":diagnostic["p"]=ps[0]
    elif q["kind"]=="choice":diagnostic["choice"]=q["keys"][k] if k!=q["unknown"] else None
    else:
        diagnostic["score"]=sum(i*p for i,p in enumerate(ps[:-1]))/(1-unk) if unk<1 else None
        diagnostic["scoreConditionalOnAnswerable"]=True
    return diagnostic
class _NativeComparison:
    """Owner-local AXIOM text+numeric shadow. Original diagnostics remain authoritative.

    Host-only configuration, no caller-supplied path or command. Copy the exact
    binary into a private directory; never persist request data or emit errors
    containing source material. Native output cannot authorize answers.
    """
    MODEL_SHA="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"
    MAX_BYTES=16*1024*1024
    def __init__(self,path,pin,model_sha,p):
        from pathlib import Path
        import struct
        import numpy as np
        if model_sha!=self.MODEL_SHA or not re.fullmatch(r"[0-9a-f]{64}",pin):raise ValueError("unqualified native comparison")
        with Path(path).open("rb") as stream:binary=stream.read(self.MAX_BYTES+1)
        if not binary or len(binary)>self.MAX_BYTES or hashlib.sha256(binary).hexdigest()!=pin:raise ValueError("native binary identity")
        self.binary=binary;self.binary_sha256=pin
        raw=lambda x:np.asarray(x,dtype=">f4").tobytes()
        self.embedding=b"AXBUTL01"+raw(p["E"])
        n,h=p["W"].shape
        self.head=b"AXDENSE1"+bytes([4,1])+struct.pack(">3I",n,h,1)+raw(p["W"])+raw(p["b"])+raw(p["v"])+raw([0.])
    def compare(self,source,qs,scores,calibration):
        from pathlib import Path
        import struct,subprocess,tempfile
        def u(n):return struct.pack(">I",n)
        def enc(s):
            b=s.encode("utf-8");return u(len(b))+b
        wire=b"AXBTXT01"+u(len(qs))+b"".join(enc(source)+enc(q["question"])+u(len(q["options"]))+b"".join(enc(o) for o in q["options"]) for q in qs)
        count=sum(len(q["options"]) for q in qs)
        if len(wire)>self.MAX_BYTES:raise ValueError("native comparison budget")
        with tempfile.TemporaryDirectory(prefix="butler-axiom-shadow-") as name:
            root=Path(name);exe,emb,head,inp,out=[root/x for x in ("runner","embedding","head","input","output")]
            exe.write_bytes(self.binary);exe.chmod(0o700);emb.write_bytes(self.embedding);head.write_bytes(self.head);inp.write_bytes(wire)
            subprocess.run([str(exe),"--text",str(emb),str(head),str(inp),str(out)],cwd=root,env={"LANG":"C"},check=True,timeout=10,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            with out.open("rb") as stream:raw=stream.read(count*4+1)
        if len(raw)!=count*4:raise ValueError("native score shape")
        values=struct.unpack(">"+"f"*count,raw);offset=0;worst=0.;matches=0
        for q,original in zip(qs,scores):
            n=len(original);z=values[offset:offset+n];offset+=n
            if not all(math.isfinite(x) for x in z):raise ValueError("native nonfinite")
            worst=max(worst,max(abs(float(x)-y) for x,y in zip(original,z)))
            old=decode(q,list(original),calibration.get(q["kind"],{}));new=decode(q,list(z),calibration.get(q["kind"],{}))
            # Exact decision/abstention boundaries, not approximate confidence admission.
            if old["wouldAbstain"]==new["wouldAbstain"] and old["abstentionReason"]==new["abstentionReason"] and max(range(n),key=lambda i:original[i])==max(range(n),key=lambda i:z[i]):matches+=1
        return {"status":"compared" if matches==len(qs) and worst<=1e-4 else "held", "groups":len(qs),"matchingDecisions":matches,"maxScoreDelta":worst,"binarySha256":self.binary_sha256,"served":"original"}

class EncoderBackend:
    def __init__(self,path,sha256,*,native_binary=None,native_sha256=None):
        from typed_encoder import load_model
        self.p,self.meta=load_model(path,expected_sha256=sha256)
        self.id="own-shared-chunk-attention/v2";self.sha256=sha256;self.calibration=self.meta["calibration"]
        self.native=None
        # Optional owner-only configuration is evaluated at backend construction.
        # Default requests keep the original score path and response exactly.
        import os
        native_binary=native_binary if native_binary is not None else os.environ.get("BUTLER_AXIOM_NATIVE_BINARY")
        native_sha256=native_sha256 if native_sha256 is not None else os.environ.get("BUTLER_AXIOM_NATIVE_BINARY_SHA256")
        if native_binary is not None or native_sha256 is not None:
            if not native_binary or not native_sha256:raise ValueError("complete native identity required")
            self.native=_NativeComparison(native_binary,native_sha256,sha256,self.p)
    def score_batch(self,source,qs):
        from typed_encoder import prepare_source, VEC, lexical, WIDTH
        import numpy as np
        from scipy.special import softmax as sf
        S,mask=prepare_source(self.p,source)
        options=[(q["question"],o) for q in qs for o in q["options"]]
        Q=np.tanh(VEC.transform([a+"\n"+b for a,b in options])@self.p["E"])
        A=sf(np.where(mask[None,:],Q@S.T/math.sqrt(WIDTH),-1e9),axis=1);C=A@S
        L=np.asarray([lexical(source,a+"\n"+b) for a,b in options],np.float32)
        F=np.concatenate([Q,C,Q*C,np.abs(Q-C),L],axis=1)
        z=(np.tanh(F@self.p["W"]+self.p["b"])@self.p["v"]).tolist()
        n=0;out=[]
        for q in qs:
            k=len(q["options"]);out.append(z[n:n+k]);n+=k
        counts={"sourceEncodes":1,"optionScores":len(options)}
        if self.native is not None:
            try:counts["axiomShadow"]=self.native.compare(source,qs,out,self.calibration)
            except Exception:counts["axiomShadow"]={"status":"refused","served":"original","binarySha256":self.native.binary_sha256}
        return out,counts
def analyze(req,backends):
    source,qs=validate_request(req);t=time.perf_counter();reports=[]
    for backend in backends:
        start=time.perf_counter()
        try:
            scores,counts=backend.score_batch(source,qs)
            if len(scores)!=len(qs):raise ValueError("missing question logits")
            ds=[decode(q,list(z),backend.calibration.get(q["kind"],{})) for q,z in zip(qs,scores)]
            reports.append({"backend":backend.id,"modelSha256":backend.sha256,"diagnostics":ds,"counts":counts,"ms":(time.perf_counter()-start)*1000})
        except Exception as exc:
            # no raw exception message: it may contain user material
            reports.append({"backend":backend.id,"modelSha256":backend.sha256,"error":type(exc).__name__,"diagnostics":[],"ms":(time.perf_counter()-start)*1000})
    # Deliberately never promote: qualification is independent of model-supplied confidence.
    return {"schema":SCHEMA,"provider":"own-decisions-shadow","model":"unqualified research candidate",
            "productionEligible":False,"advisoryOnly":True,"requestDigest":digest(req),
            "answers":[{"name":q["name"],"kind":q["kind"],"refused":True} for q in qs],
            "reports":reports,"usage":{"inputTokens":0,"cachedTokens":0},"ms":(time.perf_counter()-t)*1000}
