#!/usr/bin/env python3
"""ContractNLI original public dataset: document-level typed yes/no/unknown.
No Jev labels, no hosted inference, no gold spans at inference.
Citation: Koreeda & Manning, ContractNLI, Findings EMNLP 2021,
https://aclanthology.org/2021.findings-emnlp.164/ ; CC BY 4.0, upstream TERMS.
"""
import os
os.environ.setdefault("OPENBLAS_NUM_THREADS","1")
os.environ.setdefault("VECLIB_MAXIMUM_THREADS","2")
import argparse, collections, hashlib, json, math, random, sys, time, zipfile
from pathlib import Path
import numpy as np
from scipy import sparse
from scipy.special import softmax
from scipy.stats import beta
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
from typed_encoder import pack, fit, score_all, load_model, save_model
from typed_shadow import UNKNOWN
ARCHIVE="e03fc77bbf8b53e2976a250e81d8a294bc3d5e5fb014521e477dee9340d6287b"
LABELS=["Entailment","Contradiction","NotMentioned"]
OPTS=["Yes: supported by the evidence","No: contradicted by the evidence",UNKNOWN]
SEED=20261204
def sha(x):return hashlib.sha256(x).hexdigest()
def load(path):
    if sha(Path(path).read_bytes())!=ARCHIVE:raise ValueError("unapproved ContractNLI archive")
    with zipfile.ZipFile(path) as z:
        docs={k:json.loads(z.read("contract-nli/"+k+".json")) for k in ("train","dev","test")}
        licenses={k:sha(z.read("contract-nli/"+k)) for k in ("LICENSE","TERMS")}
    labels=docs["train"]["labels"]
    for x in docs.values():
        assert x["labels"]==labels
    # Near-duplicate screening only: text similarity is not a fitted model feature.
    all_docs=[(k,d) for k,x in docs.items() for d in x["documents"]]
    vec=TfidfVectorizer(analyzer="char",ngram_range=(4,4),min_df=2,max_features=40000,dtype=np.float32)
    X=vec.fit_transform([d["text"] for _,d in all_docs]);sim=(X@X.T).toarray()
    parents=list(range(len(all_docs)))
    def find(i):
        while parents[i]!=i:parents[i]=parents[parents[i]];i=parents[i]
        return i
    for i,j in zip(*np.where(np.triu(sim>=.90,1))):
        parents[find(int(i))]=find(int(j))
    # Preserve official test only if disjoint from prior split document clusters.
    out={k:[] for k in docs};used={};excluded=collections.Counter()
    for i,(k,d) in enumerate(all_docs):
        cluster=find(i)
        if cluster in used and used[cluster]!=k:excluded[k]+=1;continue
        used[cluster]=k
        d=dict(d);d["_cluster"]=str(cluster)
        d["_spans"]=[d["text"][a:b] for a,b in d["spans"]]
        if not d["_spans"] or not d["text"].strip():excluded[k]+=1;continue
        out[k].append(d)
    groups=sorted({d["_cluster"] for d in out["dev"]});random.Random(SEED).shuffle(groups);cal=set(groups[::2])
    out["cal"]=[d for d in out["dev"] if d["_cluster"] in cal]
    out["dev"]=[d for d in out["dev"] if d["_cluster"] not in cal]
    keys=list(out)
    for i,k in enumerate(keys):
        for l in keys[i+1:]:assert not ({d["_cluster"] for d in out[k]}&{d["_cluster"] for d in out[l]})
    return out,labels,{"archiveSha256":ARCHIVE,"licenseFilesSha256":licenses,"nearDuplicateCosine":.90,"excluded":dict(excluded),"documents":{k:len(v) for k,v in out.items()},"documentClusters":{k:len({d["_cluster"] for d in v}) for k,v in out.items()}}
def annotations(d):
    return d["annotation_sets"][0]["annotations"]
def retrieve_data(docs,labels):
    # Train-only vectorizer. All downstream evidence selection is blind to annotations.
    tf=TfidfVectorizer(ngram_range=(1,2),min_df=2,max_features=30000,sublinear_tf=True,dtype=np.float32)
    tf.fit([s for d in docs["train"] for s in d["_spans"] if s.strip()])
    hyp={k:tf.transform([v["hypothesis"]]) for k,v in labels.items()}
    for ds in docs.values():
        for d in ds:
            d["_X"]=tf.transform(d["_spans"])
            d["_bm"]={k:(d["_X"]@h.T).toarray().ravel() for k,h in hyp.items()}
    return tf
def train_retrievers(ds,labels,seed):
    rng=np.random.default_rng(seed);result={}
    for k in labels:
        xs=[];ys=[]
        for d in ds:
            ann=annotations(d).get(k)
            if not ann:continue
            pos=set(ann["spans"]);neg=[i for i in np.argsort(-d["_bm"][k]) if i not in pos]
            # Hard lexical negatives plus random document-matched negatives.
            neg=list(neg[:6])+list(rng.choice(neg[6:],min(4,len(neg[6:])),replace=False))
            ids=sorted(pos)+neg
            if ids:xs.append(d["_X"][ids]);ys.extend([1]*len(pos)+[0]*len(neg))
        if xs and len(set(ys))==2:
            result[k]=LogisticRegression(C=2,class_weight="balanced",solver="liblinear",max_iter=100,random_state=seed).fit(sparse.vstack(xs),ys)
    return result
def select_spans(d,k,rankers):
    bm=d["_bm"][k];n=len(bm)
    # Combine learned span score and lexical retrieval, using reciprocal ranks.
    lex=np.argsort(-bm,kind="stable")
    if k not in rankers:return sorted(lex[:min(8,n)].tolist())
    learned=np.argsort(-rankers[k].decision_function(d["_X"]),kind="stable")
    score=np.zeros(n);score[lex]+=1/(12+np.arange(n));score[learned]+=2/(12+np.arange(n))
    return sorted(np.argsort(-score,kind="stable")[:min(8,n)].tolist())
def examples(ds,labels,rankers):
    out=[]
    for d in ds:
        for k,ann in annotations(d).items():
            if k not in labels or ann["choice"] not in LABELS:continue
            ids=select_spans(d,k,rankers)
            source="\n".join(d["_spans"][i] for i in ids).strip()
            if not source or len(source)>24000:continue
            q="Does the evidence support the following statement: "+labels[k]["hypothesis"]+"?"
            out.append({"source":source,"question":q,"options":OPTS,"gold":[LABELS.index(ann["choice"])],"unknown":2,"kind":"yesno","cluster":d["_cluster"],"hypothesis":k,
                        "spanRecall":len(set(ids)&set(ann["spans"]))/len(set(ann["spans"])) if ann["spans"] else None,
                        "spanAny":bool(set(ids)&set(ann["spans"])) if ann["spans"] else None})
    return out
def make_rows(docs,labels):
    groups=sorted({d["_cluster"] for d in docs["train"]});random.Random(SEED).shuffle(groups)
    folds={g:i%3 for i,g in enumerate(groups)};train=[]
    for i in range(3):
        fit_docs=[d for d in docs["train"] if folds[d["_cluster"]]!=i]
        held=[d for d in docs["train"] if folds[d["_cluster"]]==i]
        rankers=train_retrievers(fit_docs,labels,SEED+i)
        train+=examples(held,labels,rankers)
        print(json.dumps({"event":"oof_retrieval","fold":i,"trainDocs":len(fit_docs),"heldDocs":len(held),"rankers":len(rankers)}),flush=True)
    full=train_retrievers(docs["train"],labels,SEED)
    return {"train":train,**{k:examples(docs[k],labels,full) for k in ("dev","cal","test")}},full
def priors(rows):
    counts=collections.defaultdict(lambda:np.ones(3))
    for r in rows:counts[r["hypothesis"]][r["gold"][0]]+=1
    return {k:v/v.sum() for k,v in counts.items()}
def labels_of(rows):return np.array([r["gold"][0] for r in rows])
def metric(ps,rows,threshold=0):
    y=labels_of(rows);pick=ps.argmax(1);hit=pick==y;conf=ps.max(1);accepted=(conf>=threshold)&(pick!=2)
    counts=np.zeros((3,3),int);np.add.at(counts,(y,pick),1);den=counts.sum(1)
    true_unknown=y==2;known=y!=2
    ece=sum(float(idx.mean()*abs(conf[idx].mean()-hit[idx].mean())) for j in range(10) if (idx:=np.minimum(9,(conf*10).astype(int))==j).any())
    upper=None;errs=int((~hit&accepted).sum());n=int(accepted.sum())
    if n:upper=1. if errs==n else float(beta.ppf(.95,errs+1,n-errs))
    return {"n":len(rows),"accuracy":float(hit.mean()),"balancedAccuracy":float(np.mean(np.diag(counts)[den>0]/den[den>0])),
            "confusion":counts.tolist(),"brierHalfSum":float(np.mean(np.sum((ps-np.eye(3)[y])**2,axis=1)/2)),
            "nll":float(-np.log(np.maximum(1e-12,ps[np.arange(len(y)),y])).mean()),"ece":ece,
            "unknownRecall":float((pick[true_unknown]==2).mean()) if true_unknown.any() else None,
            "falseUnknown":float((pick[known]==2).mean()) if known.any() else None,
            "coverage":n/len(y),"accepted":n,"selectiveAccuracy":float(hit[accepted].mean()) if n else None,"selectiveRiskUpper95IID":upper}
def calfit(z,rows):
    y=labels_of(rows);temps=[.5,.75,1,1.5,2,3,4,6]
    T=min(temps,key=lambda t:-np.log(np.maximum(1e-12,softmax(z/t,axis=1)[np.arange(len(y)),y])).mean())
    ps=softmax(z/T,axis=1);grid=[.5,.6,.7,.8,.85,.9,.95,.98,.99]
    for threshold in grid:
        pick=ps.argmax(1);a=(ps.max(1)>=threshold)&(pick!=2);n=int(a.sum());e=int((a&(pick!=y)).sum())
        if n>=100 and e<n and beta.ppf(1-.05/len(grid),e+1,n-e)<=.05:return T,threshold
    return T,1.01
def cluster_ci(a,b,rows):
    y=labels_of(rows);diff=(a.argmax(1)==y).astype(float)-(b.argmax(1)==y)
    groups=collections.defaultdict(list)
    for i,r in enumerate(rows):groups[r["cluster"]].append(i)
    ix=[np.asarray(x) for x in groups.values()];rng=np.random.default_rng(SEED)
    values=[]
    for _ in range(1000):
        s=np.concatenate([ix[i] for i in rng.integers(0,len(ix),len(ix))]);values.append(diff[s].mean())
    return {"delta":float(diff.mean()),"clusterBootstrap95":[float(np.quantile(values,.025)),float(np.quantile(values,.975))],"clusters":len(ix)}
def main():
    a=argparse.ArgumentParser();a.add_argument("--archive",required=True);a.add_argument("--initial",required=True);a.add_argument("--out",required=True);a.add_argument("--epochs",type=int,default=3);args=a.parse_args()
    start=time.monotonic();out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
    docs,labels,prov=load(args.archive);print(json.dumps({"event":"admission",**prov}),flush=True)
    retrieve_data(docs,labels);rows,_=make_rows(docs,labels)
    print(json.dumps({"event":"rows","counts":{k:len(v) for k,v in rows.items()}}),flush=True)
    report={"schema":"butler.contractnli-experiment/v1","dataset":prov,"rows":{k:len(v) for k,v in rows.items()},"license":"CC BY 4.0; upstream TERMS","source":"https://stanfordnlp.github.io/contract-nli/","citation":"Koreeda & Manning (2021), https://aclanthology.org/2021.findings-emnlp.164/","protocol":"official doc splits minus cross-split .90 cosine near-duplicates; dev cluster split into dev/cal; train retriever out-of-fold; no gold spans selected at inference; fixed known hypotheses; no external inference","arms":{},"testEvidenceRetrieval":{"n":sum(r["spanRecall"] is not None for r in rows["test"]),"meanSpanRecall":float(np.mean([r["spanRecall"] for r in rows["test"] if r["spanRecall"] is not None])),"anyGoldSpan":float(np.mean([r["spanAny"] for r in rows["test"] if r["spanAny"] is not None]))}}
    data={k:pack(v) for k,v in rows.items()}
    prior=priors(rows["train"]);preds={}
    preds["hypothesisPrior"]={k:np.log(np.asarray([prior[r["hypothesis"]] for r in v])) for k,v in rows.items() if k!="train"}
    # Strong conventional sparse text baseline on exactly the retrieved evidence + hypothesis.
    texts=lambda rs:[r["question"]+"\n"+r["source"] for r in rs]
    tv=TfidfVectorizer(analyzer="char",ngram_range=(3,5),min_df=3,max_features=50000,dtype=np.float32,sublinear_tf=True)
    X=tv.fit_transform(texts(rows["train"]));clf=LogisticRegression(C=4,max_iter=150,solver="lbfgs",random_state=SEED).fit(X,labels_of(rows["train"]));assert list(clf.classes_)==[0,1,2]
    preds["sparseChar"]={k:clf.decision_function(tv.transform(texts(v))) for k,v in rows.items() if k!="train"}
    initial,meta=load_model(args.initial);report["initialSha256"]=sha(Path(args.initial).read_bytes())
    for arm,init in [("scratch",None),("transfer",initial)]:
        p,h=fit(data["train"],data["dev"],epochs=args.epochs,seed=SEED,initial=init)
        preds[arm]={k:score_all(p,data[k]).reshape(-1,3) for k in ("dev","cal","test")}
        report["arms"][arm]={"history":h}
        # Export both arms, even negative results; no promotion.
        T,th=calfit(preds[arm]["cal"],rows["cal"])
        save_model(out/("contractnli-"+arm+".json"),p,{"datasetSha256":ARCHIVE,"calibration":{"yesno":{"temperature":T,"threshold":th}},"trainedKinds":["yesno"],"scope":"ContractNLI fixed-hypothesis evidence-retrieval experiment","seed":SEED})
    probabilities={}
    for arm,z in preds.items():
        T,t=calfit(z["cal"],rows["cal"]);ps=softmax(z["test"]/T,axis=1);probabilities[arm]=ps
        report["arms"].setdefault(arm,{}).update({"temperature":T,"threshold":t,"dev":metric(softmax(z["dev"]/T,axis=1),rows["dev"],t),"test":metric(ps,rows["test"],t)})
    for arm in ("scratch","transfer"):
        report["arms"][arm]["vsPrior"]=cluster_ci(probabilities[arm],probabilities["hypothesisPrior"],rows["test"])
        report["arms"][arm]["vsSparse"]=cluster_ci(probabilities[arm],probabilities["sparseChar"],rows["test"])
    report["elapsedSec"]=time.monotonic()-start;report["productionEligible"]=False
    (out/"contractnli-receipt.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="arms"}),flush=True)
    print(json.dumps({k:{"test":v["test"],"vsPrior":v.get("vsPrior"),"vsSparse":v.get("vsSparse")} for k,v in report["arms"].items()}),flush=True)
if __name__=="__main__":main()
