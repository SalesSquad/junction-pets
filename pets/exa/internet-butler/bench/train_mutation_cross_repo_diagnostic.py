#!/usr/bin/env python3
"""Repo-disjoint mutation triage diagnostic over archived measured synthetic cases."""
from train_mutation_triage_diagnostic import *
import argparse

def literal_list(path,name):
 tree=ast.parse(path.read_text())
 for n in tree.body:
  if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id==name for t in n.targets):
   return ast.literal_eval(n.value)
 raise ValueError("missing mutation list")

def build_row(repo,name,base,variant,status):
 r=row(repo+":"+name,repo,variant,base,status)
 r["question"]="Will the original frozen test suite detect this deliberate single source change as an assertion failure, survive, or report an unresolved execution error?"
 return r

def bundle_rows(root,name,source_pin,source_commit,mutant_variable,bundle_sha):
 raw=(root/f"{name}.rs").read_bytes()
 if blob(raw)!=source_pin:raise ValueError("source mismatch")
 base=raw.decode()
 if name=="taimi":base=base.partition("#[cfg(test)]")[0]
 braw=(root/f"{name}-bundle.json").read_bytes()
 if sha(braw)!=bundle_sha:raise ValueError("bundle pin mismatch")
 b=json.loads(braw);fs=b["files"];plan=json.loads(fs["plan.json"]);obs=json.loads(fs["observations.json"]);receipt=json.loads(fs["comparison.json"])
 if plan[2]!=source_commit or sha(compact(plan))!=obs[1] or receipt["observations_sha256"]!=sha(compact(obs)):raise ValueError("envelope mismatch")
 if not receipt["baseline_green"] or not receipt["complete"]:raise ValueError("campaign incomplete")
 for i,v in enumerate(obs[3:5]):
  if sha(fs[f"original/baseline-{i}.json"].encode())!=v[3]:raise ValueError("baseline bytes mismatch")
 mutants=literal_list(root/f"{name}-pilot.py",mutant_variable)
 rows=[]
 for (n,old,new),frozen,o in zip(mutants,plan[7],obs[5],strict=True):
  if base.count(old)!=1:raise ValueError("mutation anchor drift")
  variant=base.replace(old,new,1)
  if [n,sha(variant.encode())]!=frozen[:2] or o[:2]!=frozen[:2]:raise ValueError("mutant identity mismatch")
  for i in range(2):
   if sha(fs[f"original/{n}-{i}.json"].encode())!=o[4+i]:raise ValueError("observation mismatch")
  rows.append(build_row(name,n,base,variant,o[2]))
 return rows

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument("--prior-dir",type=Path,required=True);p.add_argument("--incumbent",type=Path,required=True);p.add_argument("--inputs",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
 base=(ROOT/"gpu/decision_qualification.py").read_text()
 if blob(base.encode())!="6cf8680ffee1ea2c43bfcf021685323e5975f3ce":raise ValueError("gate changed")
 manual=(a.prior_dir/"manual.json").read_bytes();generated=(a.prior_dir/"combined.json").read_bytes()
 if sha(manual)!="67b7021c3afce1f67ed2614a97363612e2c532b5f2b27c0c60336f4e622bf267" or sha(generated)!="e0710d34d0f98cf1e5b2ad1a5a05d661885911ed3852f79c5d8b1f39932ccc64":raise ValueError("prior changed")
 authored=[(n,m.mutate(base,o,v)) for n,o,v in m.MUTANTS]
 extra=candidates(base,exclude=[v for _,v in authored])[0]
 training=[]
 for records,variants in ((json.loads(manual)["results"],authored),(json.loads(generated)["results"],extra)):
  for r,(n,v) in zip(records,variants,strict=True):
   if r["id"]!=n or r["sha256"]!=sha(v.encode()):raise ValueError("prior variant mismatch")
   training.append(build_row("butler",n,base,v,r["legacy"]["status"]))
 # Fix entire-repository partition before selecting the model or scoring heldout data.
 a.out.mkdir(mode=0o700,parents=False,exist_ok=False)
 plan={"schema":"butler.cross-repo-mutation-triage/v1","train":"butler","dev":"juuri","test":"taimi","seeds":list(range(6300,6304)),"epochs":12,"batch":16,"provenance":"archived measured synthetic outcomes; exposed historical campaigns, not blind independent qualification","trainIds":[x["case"] for x in training],"sourceCommits":{"butler":"b1b4c21d02febb0c9976321f112c7c03871f8d23","juuri":"dfc51e249fe2d4df3e47cfe2d396b609ae906ab9","taimi":"ee5231fe0ad98927ba3b987407089985ce754487"}}
 write(a.out/"plan.json",plan)
 devrows=bundle_rows(a.inputs,"juuri","2a1501c7bff10092f9be6cffab1facecaa6ef2fb","dfc51e249fe2d4df3e47cfe2d396b609ae906ab9","MUTANTS","45cd840d7297c221e28942c2407464bd6bf24ddab7f2335ed73a62a1ae7637cd")
 tr,dev=enc.pack(training),enc.pack(devrows)
 initial,_=enc.load_model(a.incumbent,expected_sha256="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f")
 with mp.Pool(4) as pool:runs=pool.map(fit_one,[(mode,seed,tr,dev,initial) for mode in ("scratch","warm") for seed in range(6300,6304)])
 winners={mode:min((x for x in runs if x[0]["mode"]==mode),key=lambda x:(x[0]["dev"]["nll"],x[0]["seed"])) for mode in ("scratch","warm")}
 vec=TfidfVectorizer(analyzer="char",ngram_range=(2,5),sublinear_tf=True);xx=vec.fit_transform([x["source"] for x in training]);yy=np.array([x["class"] for x in training])
 clf=LogisticRegression(max_iter=1000,random_state=0).fit(xx,yy);counts=np.bincount(yy,minlength=3)+1
 test=bundle_rows(a.inputs,"taimi","480c67d4f37cb2fabdd27f2339b4bba2ef0f6194","9ab3ee7ea70a583f3b87edc23210ea351326d90a","M","c6a46d322db898145511954932e6632a6c4fd2c50372aff5eb598af32aeef315")
 data=enc.pack(test)
 def aligned(matrix):return np.array([matrix[i,OPTIONS.index(o)] for i,r in enumerate(test) for o in r["options"]])
 z=np.zeros((len(test),3));z[:,clf.classes_]=clf.predict_log_proba(vec.transform([x["source"] for x in test]))
 sc={"uniform":np.zeros(len(data["g"])),"prior_frequency":aligned(np.tile(np.log(counts/counts.sum()),(len(test),1))),"char_tfidf_logistic":aligned(z),"incumbent":enc.score_all(initial,data)}
 for mode,(meta,w) in winners.items():
  sc[mode]=enc.score_all(w,data);path=a.out/f"{mode}.json";enc.save_model(path,w,{"experiment":"synthetic-cross-repo-mutation-triage","planSha256":sha((a.out/"plan.json").read_bytes()),"calibration":{"threshold":1.01}})
  loaded,_=enc.load_model(path,expected_sha256=sha(path.read_bytes()));np.testing.assert_array_equal(sc[mode],enc.score_all(loaded,data))
 def measures(scores):
  r=enc.metrics(scores,data);per_class={}
  for k in range(3):
   indexes=[i for i,x in enumerate(test) if x["class"]==k]
   hits=[int(np.argmax(scores[data["offsets"][i]:data["offsets"][i+1]])==test[i]["gold"][0]) for i in indexes]
   per_class[STATES[k]]={"n":len(indexes),"correct":sum(hits)} if indexes else None
  return {**r,"perClass":per_class}
 rows={"train":training,"dev":devrows,"test":test};write(a.out/"dataset.json",rows)
 report={"schema":"butler.cross-repo-mutation-triage-receipt/v1","planSha256":sha((a.out/"plan.json").read_bytes()),"datasetSha256":sha((a.out/"dataset.json").read_bytes()),"rows":{k:len(v) for k,v in rows.items()},"classCounts":{k:np.bincount([x["class"] for x in v],minlength=3).tolist() for k,v in rows.items()},"runs":[x[0] for x in runs],"selected":{k:v[0] for k,v in winners.items()},"scores":{k:measures(v) for k,v in sc.items()},"modelSha256":{k:sha((a.out/f"{k}.json").read_bytes()) for k in winners},"trainingAdmitted":False,"productionEligible":False,"limitations":["Three archived source modules and known historical synthetic outcomes; not blinded; one heldout repository with 24 cases and no error class.","Deterministic runner remains authoritative; no real defect or independent semantic labels."]}
 write(a.out/"receipt.json",report);print(json.dumps(report,separators=(",",":")));print("RECEIPT_SHA256",sha((a.out/"receipt.json").read_bytes()))
if __name__=="__main__":main()
