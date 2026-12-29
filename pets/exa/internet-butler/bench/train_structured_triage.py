#!/usr/bin/env python3
"""Class-weighted structured shadow triage, no execution or skip authority."""
import os
for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"):os.environ[k]="1"
import argparse,json,math
from pathlib import Path
import numpy as np
from scipy.special import softmax
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from train_test_aware_triage import load,features,metrics,sha,write,STATES
def score(model,x):
 if model.get("schema")!="butler.structured-mutation-triage/v1" or model.get("productionEligible") is not False:
  raise ValueError("unqualified research model")
 mean,scale,w,b=[np.asarray(model[k],dtype=float) for k in ("mean","scale","coef","intercept")]
 if (mean.shape!=(14,) or scale.shape!=(14,) or w.shape!=(3,14) or b.shape!=(3,) or not np.isfinite(mean).all() or not np.isfinite(scale).all() or np.any(scale<=0) or not np.isfinite(w).all() or not np.isfinite(b).all()):
  raise ValueError("invalid bounded model arrays")
 x=np.asarray(x,dtype=float)
 if x.ndim!=2 or x.shape[1]!=14 or not np.isfinite(x).all():raise ValueError("invalid features")
 z=((x-mean)/scale)@w.T+b
 if not np.isfinite(z).all():raise ValueError("nonfinite scores")
 return softmax(z,axis=1)
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument("--matrix",type=Path,required=True);p.add_argument("--out",type=Path,required=True);a=p.parse_args()
 plan=json.loads((a.matrix/"plan.json").read_bytes());assert plan["split"]=={"train":"butler","dev":"agents","test":"conductor"}
 tr,tp=load(a.matrix,"butler",plan);de,dp=load(a.matrix,"agents",plan)
 x,y=features(tr),np.array([r["class"] for r in tr]);xd=features(de)
 scale=StandardScaler().fit(x)
 weights=np.bincount(y,minlength=3);assert np.all(weights>0)
 a.out.mkdir(mode=0o700,parents=False,exist_ok=False)
 protocol={"schema":"butler.structured-triage-protocol/v1","matrix_plan_sha256":sha((a.matrix/"plan.json").read_bytes()),"train_sha256":tp,"dev_sha256":dp,"grid":{"C":[.01,.1,1,10],"class_exponent":[0,.5,1]},"selection":"maximum dev macro F1, then minimum dev NLL, then deterministic grid order","heldout_already_exposed":True}
 write(a.out/"protocol.json",protocol)
 trials=[]
 for c in protocol["grid"]["C"]:
  for power in protocol["grid"]["class_exponent"]:
   cw={i:float((len(y)/(3*n))**power) for i,n in enumerate(weights)}
   clf=LogisticRegression(C=c,class_weight=cw,max_iter=2000,random_state=0).fit(scale.transform(x),y)
   assert list(clf.classes_)==[0,1,2]
   m={"schema":"butler.structured-mutation-triage/v1","productionEligible":False,"classes":list(STATES),"mean":scale.mean_.tolist(),"scale":scale.scale_.tolist(),"coef":clf.coef_.tolist(),"intercept":clf.intercept_.tolist(),"C":c,"class_exponent":power,"protocol_sha256":sha((a.out/"protocol.json").read_bytes())}
   np.testing.assert_allclose(score(m,xd),clf.predict_proba(scale.transform(xd)),rtol=1e-13,atol=1e-13)
   trials.append((m,metrics(de,score(m,xd))))
 winner,dev=min(trials,key=lambda t:(-t[1]["macro_f1"],t[1]["nll"],t[0]["C"],t[0]["class_exponent"]))
 te,ep=load(a.matrix,"conductor",plan);xt=features(te)
 write(a.out/"model.json",winner)
 restored=json.loads((a.out/"model.json").read_bytes());np.testing.assert_array_equal(score(restored,xt),score(winner,xt))
 for fault in ({**restored,"productionEligible":True},{**restored,"scale":[0]*14},{**restored,"coef":[[float("nan")]*14]*3}):
  try:score(fault,xt)
  except ValueError:pass
  else:raise AssertionError("invalid model accepted")
 receipt={"schema":"butler.structured-triage-receipt/v1","protocol_sha256":sha((a.out/"protocol.json").read_bytes()),"model_sha256":sha((a.out/"model.json").read_bytes()),"test_sha256":ep,"trials":[{"C":m["C"],"class_exponent":m["class_exponent"],"dev":v} for m,v in trials],"selected":{"C":winner["C"],"class_exponent":winner["class_exponent"],"dev":dev},"test":metrics(te,score(winner,xt)),"trainingAdmitted":False,"productionEligible":False}
 write(a.out/"receipt.json",receipt);print("SELECTED",receipt["selected"]["C"],receipt["selected"]["class_exponent"],"DEV",dev);print("TEST",receipt["test"]);print("RECEIPT_SHA256",sha((a.out/"receipt.json").read_bytes()))
if __name__=="__main__":main()
