#!/usr/bin/env python3
"""Experimental mutation triage transfer; observed synthetic outcomes, no release authority."""
import os
for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"):os.environ[k]="1"
import ast, concurrent.futures, contextlib, difflib, hashlib, json, multiprocessing as mp, random, sys
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
import typed_encoder as enc
import mutation_qualification as m
from mutation_generation import candidates
ROOT=Path(__file__).resolve().parents[1]
def sha(b):return hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(f"blob {len(b)}\0".encode()+b).hexdigest()
def compact(v):return json.dumps(v,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode()
def write(path,v):
 with path.open("x",encoding="utf-8") as f:json.dump(v,f,indent=2,allow_nan=False);f.write("\n")
FIELDS=set(("schema","labelProvenance","noJevTraining","sourceFamilyDisjoint","testUsedForTuning","sourceVerificationUnchanged","modelSha256","sourceManifestSha256","datasetSha256","lockedSplitSha256","protocolSha256","receiptSha256","privateEgressCount","citationGateFailures","sliceRegressions","coverage","clusterSelectiveRiskUpper95","pairedVsJevLower95","pairedVsBestBaselineLower95","classwiseECE","unknownRecall","falseUnknown","fnrUpper95","fpr","accepted","clusters","kind","batch100P95Ms","batch100BudgetMs","audited","abstentionRate"))
OPTIONS=["assertion failure detected","survived without assertion failure","execution error; unresolved"]
STATES=["killed","survived","error"]
QUESTION="What outcome will the frozen 18-test qualification suite report for this single deliberate code mutation?"
def fresh(raw):
 lines=raw.splitlines(keepends=True);offset=[0]
 for line in lines:offset.append(offset[-1]+len(line))
 out=[];seen=set()
 for n in ast.walk(ast.parse(raw)):
  if not isinstance(n,ast.Constant) or n.lineno<5:continue
  v=n.value
  if type(v) in (int,float) and v not in (0,1,2,64):
   replacements=[repr(v/2),repr(v*2)] if isinstance(v,float) else [repr(v//2),repr(v*2)]
   family="numeric-scale"
  elif type(v) is str and v in FIELDS:
   replacements=[repr(v+"__missing")];family="field-substitution"
  else:continue
  for replacement in replacements:
   a=offset[n.lineno-1]+n.col_offset;b=offset[n.end_lineno-1]+n.end_col_offset
   changed=raw[:a]+replacement.encode()+raw[b:]
   key=ast.dump(ast.parse(changed),include_attributes=False)
   if key in seen:continue
   seen.add(key);compile(changed,"<mutant>","exec")
   out.append((f"{family}-{n.lineno}-{n.col_offset}-{sha(changed)[:12]}",changed.decode(),n.lineno))
 return sorted(out)
def location(name):return int(name.split("-")[1])
def description(base,variant):
 return "\n".join(x for x in difflib.ndiff(base.splitlines(),variant.splitlines()) if x.startswith(("- ","+ ")))
def row(name,line,variant,base,status):
 label=STATES.index(status)
 source=description(base,variant)
 order=list(range(3));random.Random(int(sha(name.encode())[:16],16)).shuffle(order)
 return {"source":source,"question":QUESTION,"options":[OPTIONS[i] for i in order],"gold":[order.index(label)],"cluster":str(line),"case":name,"class":label}
def fit_one(job):
 mode,seed,train,dev,initial=job
 with open(os.devnull,"w") as sink, contextlib.redirect_stdout(sink):
  weights,hist=enc.fit(train,dev,epochs=12,seed=seed,batch=16,initial=initial if mode=="warm" else None)
 return {"mode":mode,"seed":seed,"updates":hist[-1]["steps"],"dev":enc.metrics(enc.score_all(weights,dev),dev)},weights
def score_metrics(scores,d):
 return enc.metrics(scores,d)
def main():
 import argparse
 p=argparse.ArgumentParser(description=__doc__);p.add_argument("--prior",type=Path,required=True);p.add_argument("--incumbent",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
 raw=(ROOT/"gpu/decision_qualification.py").read_bytes()
 if blob(raw)!="6cf8680ffee1ea2c43bfcf021685323e5975f3ce":raise ValueError("gate changed")
 base=raw.decode()
 prior=a.prior.read_bytes()
 if sha(prior)!="e0710d34d0f98cf1e5b2ad1a5a05d661885911ed3852f79c5d8b1f39932ccc64":raise ValueError("prior receipt changed")
 prior=json.loads(prior)
 old=candidates(base,exclude=[m.mutate(base,o,n) for _,o,n in m.MUTANTS])[0]
 if prior["generation"]["variants"]!=[[n,sha(v.encode())] for n,v in old]:raise ValueError("prior variant mismatch")
 new=fresh(raw)
 if sha(compact([[n,sha(v.encode())] for n,v,_ in new]))!="9fec43df698d52dd16e2965d78b827316dcc6d44976646dba11e0cba35c9e2de":raise ValueError("fresh plan mismatch")
 # Hold out disjoint original source lines AND disjoint operator families.
 # Use only identity, not outcomes, for selection. One source module overall.
 overlap=sorted({location(n) for n,_ in old}&{line for _,_,line in new})
 random.Random(2026120502).shuffle(overlap)
 test_lines=set(overlap[:max(1,len(overlap)//3)])
 remaining=sorted({location(n) for n,_ in old}-test_lines)
 random.Random(2026120503).shuffle(remaining)
 dev_lines=set(remaining[:max(1,len(remaining)//4)])
 train_lines=set(remaining)-dev_lines
 byid={r["id"]:r["augmented"]["status"] for r in prior["results"]}
 rows={"train":[row(n,location(n),v,base,byid[n]) for n,v in old if location(n) in train_lines],
       "dev":[row(n,location(n),v,base,byid[n]) for n,v in old if location(n) in dev_lines]}
 selected=[x for x in new if x[2] in test_lines]
 suite={n:(ROOT/"gpu"/n).read_bytes() for n in m.EXTENDED+("test_qualification_generated_boundaries.py",)}
 if m.execute(base,suite)!={"tests":18,"failures":0,"errors":0,"skipped":0,"status":"survived"}:raise ValueError("baseline changed")
 a.out.mkdir(mode=0o700,parents=False,exist_ok=False)
 plan={"schema":"butler.mutation-triage-diagnostic/v1","sourceBlob":blob(raw),"priorSha256":"e0710d34d0f98cf1e5b2ad1a5a05d661885911ed3852f79c5d8b1f39932ccc64","freshIdentitySha256":"9fec43df698d52dd16e2965d78b827316dcc6d44976646dba11e0cba35c9e2de","suiteSha256":{n:sha(b) for n,b in suite.items()},"groups":{"train":sorted(train_lines),"dev":sorted(dev_lines),"test":sorted(test_lines)},"trainIds":[x["case"] for x in rows["train"]],"devIds":[x["case"] for x in rows["dev"]],"testIds":[x[0] for x in selected],"seeds":list(range(6300,6304)),"epochs":12,"batch":16}
 write(a.out/"plan.json",plan)
 initial,_=enc.load_model(a.incumbent,expected_sha256="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f")
 tr,dev=enc.pack(rows["train"]),enc.pack(rows["dev"])
 jobs=[(mode,seed,tr,dev,initial) for mode in ("scratch","warm") for seed in range(6300,6304)]
 with mp.Pool(4) as pool:runs=pool.map(fit_one,jobs)
 winners={mode:min((x for x in runs if x[0]["mode"]==mode),key=lambda x:(x[0]["dev"]["nll"],x[0]["seed"])) for mode in ("scratch","warm")}
 # Train baselines before test suite execution, never select using test outcomes.
 vec=TfidfVectorizer(analyzer="char",ngram_range=(2,5),sublinear_tf=True)
 xx=vec.fit_transform([x["source"] for x in rows["train"]])
 yy=np.array([x["class"] for x in rows["train"]])
 clf=LogisticRegression(max_iter=1000,random_state=0).fit(xx,yy)
 counts=np.bincount(yy,minlength=3)+1
 def observe(x):
  n,v,line=x;result=m.execute(v,suite)
  if result["status"] not in STATES:raise ValueError("unresolved runner state")
  if result.get("tests")!=18:raise ValueError("test count changed")
  return {"id":n,"line":line,"sha256":sha(v.encode()),"result":result}
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:obs=list(pool.map(observe,selected))
 rows["test"]=[row(n,line,v,base,o["result"]["status"]) for (n,v,line),o in zip(selected,obs)]
 write(a.out/"observations.json",obs)
 write(a.out/"dataset.json",rows)
 data=enc.pack(rows["test"])
 def aligned(matrix):
  return np.array([matrix[i,OPTIONS.index(o)] for i,r in enumerate(rows["test"]) for o in r["options"]])
 z=np.zeros((len(rows["test"]),3));z[:,clf.classes_]=clf.predict_log_proba(vec.transform([x["source"] for x in rows["test"]]))
 metrics={"uniform":score_metrics(np.zeros(len(data["g"])),data),"prior_frequency":score_metrics(aligned(np.tile(np.log(counts/counts.sum()),(len(rows["test"]),1))),data),"char_tfidf_logistic":score_metrics(aligned(z),data),"incumbent":score_metrics(enc.score_all(initial,data),data)}
 for mode,(meta,w) in winners.items():
  metrics[mode]=score_metrics(enc.score_all(w,data),data)
  out=a.out/f"{mode}.json";enc.save_model(out,w,{"experiment":"synthetic-mutation-triage","planSha256":sha((a.out/"plan.json").read_bytes()),"calibration":{"threshold":1.01}})
  loaded,_=enc.load_model(out,expected_sha256=sha(out.read_bytes()));np.testing.assert_array_equal(enc.score_all(w,data),enc.score_all(loaded,data))
 receipt={"schema":"butler.mutation-triage-diagnostic-receipt/v1","planSha256":sha((a.out/"plan.json").read_bytes()),"datasetSha256":sha((a.out/"dataset.json").read_bytes()),"encoderSha256":sha(Path(enc.__file__).read_bytes()),"observationsSha256":sha((a.out/"observations.json").read_bytes()),"rows":{k:len(v) for k,v in rows.items()},"families":{k:len({x["cluster"] for x in v}) for k,v in rows.items()},"classCounts":{k:np.bincount([x["class"] for x in v],minlength=3).tolist() for k,v in rows.items()},"runs":[x[0] for x in runs],"selected":{k:v[0] for k,v in winners.items()},"scores":metrics,"modelSha256":{k:sha((a.out/f"{k}.json").read_bytes()) for k in winners},"trainingAdmitted":False,"productionEligible":False,"limitations":["One source module; synthetic mutations, observed test outcomes; test operator family and original line disjoint, not independent source-family qualification.","The deterministic test runner is authoritative; model is triage only. No human adjudicated semantic gold. Small sample and potential class imbalance."]}
 write(a.out/"receipt.json",receipt)
 print(json.dumps(receipt,separators=(",",":")))
 print("RECEIPT_SHA256",sha((a.out/"receipt.json").read_bytes()))
if __name__=="__main__":main()
