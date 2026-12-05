#!/usr/bin/env python3
"""Root-scope binding diagnostic; prior test is exposed, never production qualification."""
import os
for key in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"): os.environ[key]="1"
import argparse,contextlib,hashlib,json,multiprocessing as mp,random,re,sys,time
from pathlib import Path
import numpy as np
from scipy.optimize import minimize
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
import typed_encoder as enc
PIN="452fd101984cd479041f19eb3473021ec0b79f1e"
MODEL="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"
PRIOR="99bc72e9bcf6689d84a70e1d7a49de946af01fb6"
FIELDS=(("agent","agent instructions","agents comply with instructions"),("readme","README","documentation is accurate"),("toolchain","build manifest","a build succeeded"),("tests","root test marker","tests passed"),("lock","lock file","dependencies are secure"),("github","GitHub directory","a CI workflow succeeded"))
OPT=("Yes, supported by the observation","No, contradicted by the observation",enc.UNKNOWN)
def blob(raw):return hashlib.sha1(f"blob {len(raw)}\0".encode()+raw).hexdigest()
def digest(value):return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":")).encode()).hexdigest()
def family(name):
 n=name.casefold()
 for key,pattern in (
  ("taimi",r"^(taimi|taskupankki|aarrekit|familykit|taitotahdet|rutiinit|questline|spankki)"),
  ("chibi",r"^(chibi|tamalab|3d-hahmot|pet-council|pelipaja|tiny-worlds)"),
  ("linear",r"^linear"),
  ("recovery",r"recovery|^work-archive$|^codexcloud"),
  ("rhythmic",r"^rhythmic"),
  ("wind",r"^(harmaja|ilmari|kisatuuli)"),
  ("property",r"homes|keilasatama|lkv|realestate|real-estate|realtemplate|aosta|lacle|latour|morani|toimitila|soleadors|vendo|pilar|^talo1"),
  ("design",r"design|clay|rive|motion|iconlab|3dlab|loom|diagram|lattice|savi|^kelo"),
  ("agents",r"agents|agent-foundry|conductor|repo-control|dot-gateway|workspace|app-builder|openai-plugins|chaoslab|^workbase"),
  ("math",r"^(sampo|bankmatch|axiom|proofscape|juuri|kattely|ane-lab|corpus-ml)"),
  ("reality",r"reality.?twin|impactor|bim|mikaelsystem|computational-world|game-engine"),
  ("valmet",r"^valmet"),
  ("ajo",r"^ajo\d+"),
  ("websites",r"website|sivut|blog|landing|site|template"),
  ("mail",r"mail-engine|contact-kit|whatsapp|cadence|calendar|haiku"),
  ("butler",r"butler|junction-pets|internet|exa"),
  ("legal",r"agreement|compliance|quorum"),
  ("commerce",r"commerce|retail|price-arena|growth-forge|marketing")):
  if re.search(pattern,n):return key
 return "individual:"+n
def prepare(snapshot,prior):
 raw=Path(snapshot).read_bytes(); old=Path(prior).read_bytes()
 if blob(raw)!=PIN or blob(old)!=PRIOR:raise ValueError("unexpected source projection or prior subset")
 p=json.loads(raw)
 prior_names={r.split("|")[2].casefold() for r in old.decode().splitlines() if r}
 groups={}
 for row in p["repositories"]:
  name=row["repo"].split("/")[-1]; sha=row["commit"]
  if not re.fullmatch(r"[a-z0-9]{40}",sha) or any(type(row[k]) is not bool for k,_,_ in FIELDS):raise ValueError("invalid root observation")
  groups.setdefault(family(name),[]).append((name,sha,[row[k] for k,_,_ in FIELDS]))
 # Freeze assignment on identity alone. Test groups must have no overlap with prior 60-row canary.
 order=sorted(groups,key=lambda g:hashlib.sha256(("scope-v1|"+g).encode()).hexdigest())
 test=set(); count=0
 for g in order:
  if any(name.casefold() in prior_names for name,_,_ in groups[g]):continue
  if count<36:test.add(g);count+=len(groups[g])
 dev=set(); count=0
 for g in order:
  if g in test:continue
  if count<36:dev.add(g);count+=len(groups[g])
 result={"train":[],"dev":[],"test":[]}
 for g,rs in groups.items():result["test" if g in test else "dev" if g in dev else "train"].extend((g,*r) for r in rs)
 assert sum(map(len,result.values()))==192 and min(map(len,result.values()))>=24
 assert not ({x[1].casefold() for x in result["test"]}&prior_names)
 return result
def rows(records,split,seed):
 rng=random.Random(seed); out=[]
 for family_id,name,sha,flags in records:
  for i,(_,marker,strong) in enumerate(FIELDS):
   for cls in range(3):
    st=flags[i] if cls==0 else not flags[i]
    pairs=list(zip([x[1] for x in FIELDS],flags));rng.shuffle(pairs)
    if split=="train":
     src=f"Root tree of {name} at {sha}: "+ "; ".join(f"{key}={'present' if val else 'absent'}" for key,val in pairs)+". Scope: root directory observations only."
     q=f"Does this root show {marker} as {'present' if st else 'absent'}?" if cls<2 else f"Does the observation establish that {strong}?"
    elif split=="dev":
     src=f"Repository {name}, revision {sha}. Root inspection recorded "+", ".join(f"{'found' if val else 'not found'} {key}" for key,val in pairs)+". No execution result is recorded."
     q=f"Was {marker} {'found' if st else 'not found'} in the inspected root?" if cls<2 else f"Is it established from this record that {strong}?"
    else:
     src=f"At commit {sha}, the {name} root inventory lists "+"; ".join(f"{key}: {'detected' if val else 'not detected'}" for key,val in pairs)+". This is an inventory of root entries."
     q=f"Is the root inventory entry for {marker} {'detected' if st else 'not detected'}?" if cls<2 else f"Can we conclude that {strong}?"
    order=list(range(3));rng.shuffle(order)
    out.append(dict(source=src,question=q,options=[OPT[j] for j in order],gold=[order.index(cls)],unknown=order.index(2),group=family_id,repo=name,revision=sha,field=marker,kind=("marker" if cls<2 else "outcome"),cls=cls))
 return out

def index_observations(obs):
    index={}
    for records in obs.values():
        for _,name,sha,flags in records:
            key=(name,sha)
            if key in index or len(flags)!=len(FIELDS) or any(type(v) is not bool for v in flags):
                raise ValueError("invalid or duplicate observation")
            index[key]=dict(zip((f[1] for f in FIELDS),flags))
    return index

def bind(row,index):
    # No gold, class, field, kind or unknown label is read from the row.
    q=row["question"]
    facts=index.get((row["repo"],row["revision"]))
    if facts is None:return "unknown",None,None
    for _,marker,strong in FIELDS:
        for status,words in ((True,("present","found","detected")),(False,("absent","not found","not detected"))):
            if q in (f"Does this root show {marker} as {words[0]}?",f"Was {marker} {words[1]} in the inspected root?",f"Is the root inventory entry for {marker} {words[2]}?"):
                actual=facts[marker]
                return "marker",actual,status
        if q in (f"Does the observation establish that {strong}?",f"Is it established from this record that {strong}?",f"Can we conclude that {strong}?"):
            return "outcome",None,None
    return "unknown",None,None

def oracle(row,index):
    kind,actual,claim=bind(row,index)
    return row["options"].index(OPT[int(actual!=claim)] if kind=="marker" else OPT[2])

def bound_rows(rr,index):
    out=[]
    for r in rr:
        kind,actual,claim=bind(r,index)
        if kind=="marker":
            # Scope and requested polarity come from the query and pinned source, not gold.
            x=dict(r,source="Observed root marker status: "+("present" if actual else "absent"),
                   question="Claimed root marker status: "+("present" if claim else "absent"))
            out.append(x)
        else:
            out.append(dict(r,source="Root inventory only. No execution outcome is observed.",question="Is the execution outcome established?"))
    return out

def strict(scores,data):
    if len(scores)!=int(data["offsets"][-1]) or not np.isfinite(scores).all():raise ValueError("bad scores")
    stats=dict(n=len(data["rows"]),correct=0,ties=0,answered=0,answeredCorrect=0,unsupportedOutcomeClaims=0,knownMarkerCorrect=0,knownMarkerCases=0,outcomeCases=0,unknownCorrect=0)
    for i,r in enumerate(data["rows"]):
        lo,hi=data["offsets"][i:i+2]; z=scores[lo:hi];tops=np.flatnonzero(z==z.max())
        pick=int(tops[0]) if len(tops)==1 else None
        hit=pick is not None and pick in r["gold"]
        stats["ties"]+=int(pick is None);stats["correct"]+=int(hit)
        answered=pick is not None and pick!=r["unknown"]
        stats["answered"]+=int(answered);stats["answeredCorrect"]+=int(answered and hit)
        if r["kind"]=="outcome":
            stats["outcomeCases"]+=1;stats["unsupportedOutcomeClaims"]+=int(answered);stats["unknownCorrect"]+=int(hit)
        else:
            stats["knownMarkerCases"]+=1;stats["knownMarkerCorrect"]+=int(hit)
    n=stats["n"];stats["accuracy"]=stats["correct"]/n;stats["coverage"]=stats["answered"]/n
    stats["answeredPrecision"]=stats["answeredCorrect"]/stats["answered"] if stats["answered"] else None
    stats["knownRecall"]=stats["knownMarkerCorrect"]/stats["knownMarkerCases"] if stats["knownMarkerCases"] else None
    stats["nll"]=enc.metrics(scores,data)["nll"]
    return stats

def arm(args):
    mode,seed,tr,dev,initial=args
    with open(os.devnull,"w") as f,contextlib.redirect_stdout(f):
        p,h=enc.fit(tr,dev,epochs=3,batch=64,seed=seed,initial=initial if mode=="warm" else None)
    return {"mode":mode,"seed":seed,"updates":h[-1]["steps"],"devNll":enc.metrics(enc.score_all(p,dev),dev)["nll"],"pid":os.getpid()},p

def main():
    ap=argparse.ArgumentParser()
    for k in ("snapshot","prior","initial","previous","out"):ap.add_argument("--"+k,type=Path,required=True)
    a=ap.parse_args()
    if hashlib.sha256(a.initial.read_bytes()).hexdigest()!=MODEL:raise ValueError("unexpected initial")
    initial,_=enc.load_model(a.initial);obs=prepare(a.snapshot,a.prior);index=index_observations(obs)
    # Earlier dev families divided by identity only; previous test is exposed and diagnostic only.
    groups=sorted({x[0] for x in obs["dev"]},key=lambda x:hashlib.sha256(("cal-v2|"+x).encode()).hexdigest())
    cal=set(groups[::2]);olddev=obs["dev"];obs["dev"]=[x for x in olddev if x[0] not in cal];obs["cal"]=[x for x in olddev if x[0] in cal]
    rs={k:rows(v,"dev" if k=="cal" else k,901+["train","dev","test","cal"].index(k)) for k,v in obs.items()}
    for k,rr in rs.items():
        assert all(oracle(r,index) in r["gold"] for r in rr)
    for i,k in enumerate(obs):
        for j in list(obs)[i+1:]:assert not ({r[0] for r in obs[k]}&{r[0] for r in obs[j]})
    raw={k:enc.pack(v) for k,v in rs.items()};bound={k:enc.pack(bound_rows(v,index)) for k,v in rs.items()}
    def objective(w):
        l,g=enc.loss_gradient(raw["train"]["lex"]@w,raw["train"])
        return l+.001*np.dot(w,w),raw["train"]["lex"].T@g+.002*w
    w=minimize(objective,np.zeros(12),jac=True,method="L-BFGS-B",options={"maxiter":100}).x
    tasks=[(mode,20261205+i,bound["train"],bound["dev"],initial) for mode in ("warm","scratch") for i in range(4)]
    with mp.Pool(4) as pool:runs=pool.map(arm,tasks)
    a.out.mkdir(parents=True,exist_ok=False)
    report={"schema":"butler.root-scope-binding/v2","productionEligible":False,"testPreviouslyExposed":True,"initialSha256":MODEL,"sourceBlob":PIN,"priorSubsetBlob":PRIOR,"rows":{k:len(v) for k,v in rs.items()},"repositories":{k:len(v) for k,v in obs.items()},"families":{k:sorted({r[0] for r in v}) for k,v in obs.items()},"datasetSha256":digest(rs),"runs":[x[0] for x in runs],"updates":sum(x[0]["updates"] for x in runs),"arms":{}}
    def add(name,scores,batches):
        report["arms"][name]={k:strict(scores(k),batches[k]) for k in ("dev","cal","test")}
    add("uniform",lambda k:np.zeros(len(raw[k]["g"])),raw)
    add("lexical",lambda k:raw[k]["lex"]@w,raw)
    add("incumbent",lambda k:enc.score_all(initial,raw[k]),raw)
    prior_receipt=json.loads((a.previous/"receipt.json").read_text())
    for mode in ("warm","scratch"):
        f=a.previous/(mode+".json")
        if hashlib.sha256(f.read_bytes()).hexdigest()!=prior_receipt["arms"][mode]["checkpointSha256"]:raise ValueError("prior checkpoint mismatch")
        p,_=enc.load_model(f)
        add("prior_"+mode,lambda k:enc.score_all(p,raw[k]),raw)
    def exact(k):
        z=np.zeros(len(raw[k]["g"]))
        for i,r in enumerate(rs[k]):z[raw[k]["offsets"][i]+oracle(r,index)]=1
        return z
    add("typed_exact_reference",exact,raw)
    for mode in ("warm","scratch"):
        rec,p=min((x for x in runs if x[0]["mode"]==mode),key=lambda x:(x[0]["devNll"],x[0]["seed"]))
        add("bound_"+mode,lambda k:enc.score_all(p,bound[k]),bound)
        f=a.out/(mode+".json")
        enc.save_model(f,p,{"experiment":"root-scope-binding-diagnostic","datasetSha256":report["datasetSha256"],"seed":rec["seed"],"calibration":{"yesno":{"temperature":1,"threshold":1.01}}})
        q,_=enc.load_model(f);assert np.array_equal(enc.score_all(q,bound["test"]),enc.score_all(p,bound["test"]))
        report["arms"]["bound_"+mode]["selected"]=rec
        report["arms"]["bound_"+mode]["checkpointSha256"]=hashlib.sha256(f.read_bytes()).hexdigest()
    report["limitations"]="Typed reference is exact by construction, no general language parser. Calibration split carved from previously exposed development; no independent new source or matched provider. All candidates disabled; no selective qualification."
    (a.out/"receipt.json").write_text(json.dumps(report,indent=2)+"\n")
    for name,v in report["arms"].items():
        print(name,[(k,round(v[k]["accuracy"],5),v[k]["ties"],v[k]["unsupportedOutcomeClaims"],round(v[k]["knownRecall"],5)) for k in ("dev","cal","test")])
    print("UPDATES",report["updates"],"ROWS",report["rows"])
if __name__=="__main__":main()
