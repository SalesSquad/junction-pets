#!/usr/bin/env python3
"""Research-only AST and two-stage triage diagnostic over pinned historical matrix."""
import os
for k in ("OPENBLAS_NUM_THREADS","OMP_NUM_THREADS","MKL_NUM_THREADS","VECLIB_MAXIMUM_THREADS"): os.environ[k]="1"
import ast, argparse, concurrent.futures, hashlib, json, math, re, textwrap
from pathlib import Path
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import ExtraTreesClassifier
from train_test_aware_triage import load, features, metrics, sha, write
PINS={"plan":"e049a979fa6aa2135e82c6db1beff3b352ca958d84205f4f9fa2f3d71e40ce3e","butler":"9ad804cc16c4be666c0cb8021d9bfff9d5117827c92074afa038de047366c4b6","agents":"165d5da029f38db85949705e3040cea3afa079dfc4ee5e80a05b7654c89a7d1f","conductor":"c67414c2446cfc1a28f1a5ad0e0fed245b6b1540dba3f9b4198acfe8ba9b5c1e"}
NODE_TYPES=(ast.Assert,ast.Call,ast.Compare,ast.BoolOp,ast.If,ast.Try,ast.With,ast.Subscript,ast.Attribute,ast.Dict,ast.Return,ast.Raise,ast.Lambda,ast.For,ast.UnaryOp)
ASSERT_TYPES=("assertRaises","assertRaisesRegex","assertEqual","assertNotEqual","assertTrue","assertFalse","assertIn","assertNotIn","assertIsNone","assertIsNotNone","assertGreater","assertLess","assertAlmostEqual")
def ast_features(row):
    t=ast.parse(textwrap.dedent(row["context"])); nodes=list(ast.walk(t))
    attrs=[n.func.attr for n in nodes if isinstance(n,ast.Call) and isinstance(n.func,ast.Attribute)]
    delta=row["delta"]
    # Fixed structural signals, never outcomes, repo or test identities.
    return [math.log1p(sum(isinstance(n,k) for n in nodes)) for k in NODE_TYPES]+[math.log1p(attrs.count(k)) for k in ASSERT_TYPES]+[math.log1p(delta.count(k)) for k in ("raise","return","None","True","False","==","!=","<=",">="," and "," or ","not "," in ","[","(")]
def design(rows,mode):
    x=features(rows)
    if mode=="ast": x=np.column_stack([x,np.asarray([ast_features(r) for r in rows])])
    if not np.isfinite(x).all(): raise ValueError("nonfinite features")
    return x
def fit_binary(x,y,c,balanced):
    if set(y)!={0,1}: raise ValueError("missing binary class")
    return LogisticRegression(C=c,class_weight="balanced" if balanced else None,max_iter=2000,random_state=0).fit(x,y)
def fit_trial(job):
    mode,kind,c,balanced,x,y,xd,dev=job
    scale=StandardScaler().fit(x); x=scale.transform(x); xd=scale.transform(xd)
    if kind=="cascade":
        e=fit_binary(x,(y==2).astype(int),c,balanced)
        k=fit_binary(x[y!=2],(y[y!=2]==0).astype(int),c,balanced)
        model=(e,k)
    elif kind=="flat":
        model=LogisticRegression(C=c,class_weight="balanced" if balanced else None,max_iter=2000,random_state=0).fit(x,y)
    else:
        model=ExtraTreesClassifier(n_estimators=96,max_depth=int(c),min_samples_leaf=5,class_weight="balanced" if balanced else None,n_jobs=1,random_state=0).fit(x,y)
    p=predict(kind,model,xd)
    return (mode,kind,c,balanced,metrics(dev,p),scale,model)
def predict(kind,model,x):
    if kind=="cascade":
        e,k=model; pe=e.predict_proba(x)[:,1]; pk=k.predict_proba(x)[:,1]
        p=np.column_stack([(1-pe)*pk,(1-pe)*(1-pk),pe])
    else: p=model.predict_proba(x)
    if p.shape!=(len(x),3) or not np.isfinite(p).all() or not np.allclose(p.sum(1),1): raise ValueError("bad probabilities")
    return p
def meta(r):return {"features":r[0],"model":r[1],"parameter":r[2],"balanced":r[3],"dev":r[4]}
def main():
    a=argparse.ArgumentParser();a.add_argument("--matrix",type=Path,required=True);a.add_argument("--out",type=Path,required=True);args=a.parse_args()
    root=args.matrix
    if sha((root/"plan.json").read_bytes())!=PINS["plan"]:raise ValueError("plan pin mismatch")
    plan=json.loads((root/"plan.json").read_bytes())
    if plan["split"]!={"train":"butler","dev":"agents","test":"conductor"}:raise ValueError("split mismatch")
    def checked(repo):
        if sha((root/(repo+".json")).read_bytes())!=PINS[repo]:raise ValueError("matrix pin mismatch")
        return load(root,repo,plan)[0]
    tr,de=checked("butler"),checked("agents")
    args.out.mkdir(mode=0o700,exist_ok=False)
    grid=[(mode,kind,c,b) for mode in ("base","ast") for kind in ("flat","cascade","trees") for c in ((.1,1.) if kind!="trees" else (4,8)) for b in (False,True)]
    protocol={"schema":"butler.ast-cascade-diagnostic/v1","pins":PINS,"grid":grid,"selection":"dev macro F1 then NLL then fixed grid order","heldout_already_exposed":True,"productionEligible":False,"workers":4,"script_sha256":sha(Path(__file__).read_bytes())}
    write(args.out/"protocol.json",protocol)
    y=np.array([r["class"] for r in tr]); designs={m:(design(tr,m),design(de,m)) for m in ("base","ast")}
    jobs=[(m,k,c,b,designs[m][0],y,designs[m][1],de) for m,k,c,b in grid]
    with concurrent.futures.ProcessPoolExecutor(max_workers=4) as pool:runs=list(pool.map(fit_trial,jobs))
    winner=min(runs,key=lambda r:(-r[4]["macro_f1"],r[4]["nll"]))
    # Read historical test only after selection; no claim of fresh independent qualification.
    te=checked("conductor"); m,k,c,b,_,scale,model=winner
    p=predict(k,model,scale.transform(design(te,m)))
    import joblib
    joblib.dump({"kind":k,"features":m,"scale":scale,"model":model,"productionEligible":False},args.out/"research-model.joblib",compress=3)
    digest=sha((args.out/"research-model.joblib").read_bytes())
    restored=joblib.load(args.out/"research-model.joblib") # only self-created trusted bytes
    np.testing.assert_array_equal(p,predict(restored["kind"],restored["model"],restored["scale"].transform(design(te,m))))
    result={"schema":"butler.ast-cascade-receipt/v1","protocol_sha256":sha((args.out/"protocol.json").read_bytes()),"model_sha256":digest,"rows":{"train":len(tr),"dev":len(de),"test":len(te)},"trials":[meta(r) for r in runs],"selected":meta(winner),"test":metrics(te,p),"trainingAdmitted":False,"productionEligible":False,"limits":["exposed historical holdout","three source modules; dependent pairs","baseline coverage is not mutant activation","no automatic skip or authority"]}
    write(args.out/"receipt.json",result)
    print("TRIALS",len(runs),"SELECTED",json.dumps(meta(winner)),"TEST",json.dumps(result["test"]),"MODEL_SHA256",digest,"RECEIPT_SHA256",sha((args.out/"receipt.json").read_bytes()),flush=True)
if __name__=="__main__":main()
