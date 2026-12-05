#!/usr/bin/env python3
"""Train test-aware shadow encoder on actual measured synthetic mutation/test pairs."""
import os
for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"):os.environ[k]="1"
import argparse,contextlib,hashlib,json,multiprocessing as mp,random,re,sys
from pathlib import Path
import numpy as np
from scipy.special import softmax
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score, confusion_matrix, average_precision_score
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
import typed_encoder as enc
from test_matrix_diagnostic import sha,blob,write
STATES=("killed","survived","error")
OPTIONS=("assertion failure detected","test passed without detecting the mutation","execution error; unresolved")
QUESTION="Which outcome does the original selected test report when this deliberate code mutation is applied?"
def load(root,repo,plan):
 raw=(root/f"{repo}.json").read_bytes()
 obj=json.loads(raw);p=plan["sources"][repo]
 assert obj["repo"]==repo and obj["plan_sha256"]==sha((root/"plan.json").read_bytes())
 assert [[r["id"],r["sha256"],r["line"]] for r in obj["rows"]]==p["selected_variants"]
 base={x["name"]:set(x["lines"]) for x in obj["baseline"]["tests"]}
 assert all(x["status"]=="survived" for x in obj["baseline"]["tests"])
 assert set(base)==set(obj["test_context"])
 rows=[]
 for r in obj["rows"]:
  if r["runner"]!="ok" or set(base)!={x["name"] for x in r["tests"]}:raise ValueError("unresolved or incomplete matrix")
  for t in r["tests"]:
   label=STATES.index(t["status"]);name=t["name"];reached=t["baseline_reached"]
   assert reached==(r["line"] in base[name])
   order=list(range(3));random.Random(int(sha((repo+r["id"]+name).encode())[:16],16)).shuffle(order)
   rows.append({"repo":repo,"case":r["id"],"test":name,"delta":r["delta"],"context":obj["test_context"][name],"reached":reached,"covered_lines":len(base[name]),"class":label,"options":[OPTIONS[i] for i in order],"gold":[order.index(label)]})
 return rows,sha(raw)
def enc_rows(rows,mode):
 return [{"source":r["delta"] if mode=="diff" else "Code change:\n"+r["delta"]+"\nOriginal test:\n"+r["context"]+"\nBaseline reached changed source line: "+str(r["reached"])+"\nBaseline source lines executed: "+str(r["covered_lines"]),
          "question":QUESTION,"options":r["options"],"gold":r["gold"],"cluster":r["case"]} for r in rows]
def fit_one(job):
 mode,kind,seed,tr,dev,initial=job
 with open(os.devnull,"w") as f,contextlib.redirect_stdout(f):
  w,h=enc.fit(tr,dev,epochs=6,seed=seed,batch=64,initial=initial if kind=="warm" else None)
 return {"mode":mode,"kind":kind,"seed":seed,"updates":h[-1]["steps"],"dev":enc.metrics(enc.score_all(w,dev),dev)},w
def features(rows):
 def tok(s):return set(re.findall(r"[A-Za-z_][A-Za-z0-9_]*",s.lower()))
 out=[]
 for r in rows:
  a,b=tok(r["delta"]),tok(r["context"])
  out.append([int(r["reached"]),np.log1p(r["covered_lines"]),np.log1p(len(r["delta"])),np.log1p(len(r["context"])),len(a&b)/max(1,len(a)),len(a&b)/max(1,len(a|b)),r["context"].count("assert"),r["context"].count("assertRaises"),r["context"].count("subTest"),int("bool-omit" in r["case"]),int("compare-" in r["case"]),int("remove-not" in r["case"]),int("flip-bool" in r["case"]),int("bool-connective" in r["case"])])
 return np.asarray(out,dtype=float)
def probs_encoder(w,d,rows):
 z=enc.score_all(w,d).reshape(-1,3)
 p=softmax(z,axis=1);out=np.empty_like(p)
 for i,r in enumerate(rows):
  for j,o in enumerate(r["options"]):out[i,OPTIONS.index(o)]=p[i,j]
 return out
def metrics(rows,p):
 y=np.array([r["class"] for r in rows]);pred=p.argmax(axis=1)
 groups={}
 for i,r in enumerate(rows):groups.setdefault(r["case"],[]).append(i)
 cases=[]
 for k,ids in groups.items():
  g=y[ids]
  # Test errors remain unknown, not assertion detections or clean survivors.
  state=2 if (g==2).any() else 0 if (g==0).any() else 1
  priority=float(np.mean(p[ids,1])) # fixed ranking heuristic, not calibrated product probability
  cases.append((k,state,priority))
 known=[x for x in cases if x[1]!=2];surv=[x[1]==1 for x in known]
 ranked=sorted(cases,key=lambda x:(-x[2],x[0]));k=max(1,len(ranked)//4)
 return {"pairs":len(y),"accuracy":float(np.mean(pred==y)),"macro_f1":float(f1_score(y,pred,labels=[0,1,2],average="macro",zero_division=0)),"nll":float(-np.log(np.clip(p[np.arange(len(y)),y],1e-12,1)).mean()),"confusion":confusion_matrix(y,pred,labels=[0,1,2]).tolist(),"mutants":len(cases),"mutant_class_counts":np.bincount([x[1] for x in cases],minlength=3).tolist(),"survivor_ap_known":float(average_precision_score(surv,[x[2] for x in known])) if any(surv) else None,"top_quarter_budget":k,"top_quarter_survivors":sum(x[1]==1 for x in ranked[:k]),"top_quarter_unresolved":sum(x[1]==2 for x in ranked[:k]),"survivor_recall_at_quarter":sum(x[1]==1 for x in ranked[:k])/max(1,sum(surv))}
def main():
 a=argparse.ArgumentParser(description=__doc__);a.add_argument("--matrix",type=Path,required=True);a.add_argument("--incumbent",type=Path,required=True);a.add_argument("--out",type=Path,required=True);a=a.parse_args()
 plan=json.loads((a.matrix/"plan.json").read_bytes())
 assert plan["split"]=={"train":"butler","dev":"agents","test":"conductor"}
 train,tp=load(a.matrix,"butler",plan);dev,dp=load(a.matrix,"agents",plan)
 initial,_=enc.load_model(a.incumbent,expected_sha256="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f")
 a.out.mkdir(mode=0o700,parents=False,exist_ok=False)
 protocol={"schema":"butler.test-aware-triage-protocol/v1","matrix_plan_sha256":sha((a.matrix/"plan.json").read_bytes()),"train_sha256":tp,"dev_sha256":dp,"split":plan["split"],"seeds":[6500,6501],"epochs":6,"batch":64,"selection":"minimum dev NLL per architecture and initialization; no test selection","classes":STATES}
 write(a.out/"protocol.json",protocol)
 d={mode:(enc.pack(enc_rows(train,mode)),enc.pack(enc_rows(dev,mode))) for mode in ("diff","aware")}
 jobs=[(mode,kind,seed,*d[mode],initial) for mode in d for kind in ("scratch","warm") for seed in protocol["seeds"]]
 with mp.Pool(4) as pool:runs=pool.map(fit_one,jobs)
 winners={(mode,kind):min((r for r in runs if (r[0]["mode"],r[0]["kind"])==(mode,kind)),key=lambda x:(x[0]["dev"]["nll"],x[0]["seed"])) for mode in d for kind in ("scratch","warm")}
 y=np.array([r["class"] for r in train])
 prior=(np.bincount(y,minlength=3)+1)/(len(y)+3)
 reach=[]
 for b in (False,True):
  c=np.bincount([r["class"] for r in train if r["reached"]==b],minlength=3)+1;reach.append(c/c.sum())
 vec=TfidfVectorizer(analyzer="char",ngram_range=(2,5),sublinear_tf=True);X=vec.fit_transform([r["delta"] for r in train]);lex=LogisticRegression(max_iter=1000,random_state=0).fit(X,y)
 struct=LogisticRegression(max_iter=1000,random_state=0).fit(features(train),y)
 # Evaluate only after fit and dev selection. Existing matrix labels are exposed
 # research data, not a blinded external benchmark.
 test,ep=load(a.matrix,"conductor",plan)
 te={mode:enc.pack(enc_rows(test,mode)) for mode in d}
 p={"uniform":np.full((len(test),3),1/3),"prior":np.tile(prior,(len(test),1)),"baseline_reach":np.array([reach[int(r["reached"])] for r in test]),"diff_tfidf":lex.predict_proba(vec.transform([r["delta"] for r in test])),"structured":struct.predict_proba(features(test)),"incumbent_diff":probs_encoder(initial,te["diff"],test),"incumbent_aware":probs_encoder(initial,te["aware"],test)}
 pins={}
 for (mode,kind),(meta,w) in winners.items():
  name=mode+"_"+kind;p[name]=probs_encoder(w,te[mode],test);target=a.out/(name+".json")
  enc.save_model(target,w,{"experiment":"synthetic-test-aware-mutation-triage","protocolSha256":sha((a.out/"protocol.json").read_bytes()),"calibration":{"threshold":1.01}})
  pin=sha(target.read_bytes());restored,_=enc.load_model(target,expected_sha256=pin);np.testing.assert_array_equal(p[name],probs_encoder(restored,te[mode],test));pins[name]=pin
 receipt={"schema":"butler.test-aware-triage-receipt/v1","protocol_sha256":sha((a.out/"protocol.json").read_bytes()),"matrix_sha256":{"train":tp,"dev":dp,"test":ep},"encoder_sha256":sha(Path(enc.__file__).read_bytes()),"rows":{"train":len(train),"dev":len(dev),"test":len(test)},"runs":[r for r,_ in runs],"selected":{m+"_"+k:v[0] for (m,k),v in winners.items()},"scores":{k:metrics(test,v) for k,v in p.items()},"model_sha256":pins,"trainingAdmitted":False,"productionEligible":False,"limitations":["Three source modules, known historical source and synthetic test outcomes. One held-out repository; per-pair rows are dependent, not independent samples.","Baseline coverage is observed on the unmodified source; not proof of mutant reach, no automatic skip or authority.","Model ranking is advisory; no calibration or production promotion."]}
 write(a.out/"receipt.json",receipt)
 print("SCORES",json.dumps(receipt["scores"],separators=(",",":")))
 print("UPDATES",sum(r["updates"] for r,_ in runs),"RECEIPT_SHA256",sha((a.out/"receipt.json").read_bytes()))
if __name__=="__main__":main()
