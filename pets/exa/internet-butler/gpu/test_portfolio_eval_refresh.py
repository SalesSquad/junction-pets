import json,hashlib,tempfile
from pathlib import Path
from portfolio_qualification import sha
from portfolio_eval_refresh import refresh
def h(v): return hashlib.sha256(v.encode()).hexdigest()
splits={n:[{"family":n,"sourceSha256":h(n)}] for n in ("train","dev","cal","test")}
cases=[{"id":"known","family":"test","sourceSha256":h("test"),"questionSha256":h("q1"),"gold":"supported","allowedCitations":[h("cite")]},{"id":"unknown","family":"test","sourceSha256":h("test"),"questionSha256":h("q2"),"gold":"unknown","allowedCitations":[]}]
m={"schema":"butler.portfolio-v4-eval/v1","splits":splits,"cases":cases}
c={"schema":"butler.portfolio-cohorts/v1","datasetSha256":sha(m),"requiredCohorts":[{"domain":"quality","language":"en"}],"cohorts":[{"id":x["id"],"domain":"quality","language":"en"} for x in cases]}
def pred(model, bad=False):
 return {"schema":"butler.portfolio-predictions/v1","modelSha256":h(model),"datasetSha256":sha(m),"predictions":[{"id":"known","verdict":"supported","citations":[h("cite")]},{"id":"unknown","verdict":"supported" if bad else "unknown","citations":[]}]}
with tempfile.TemporaryDirectory() as td:
 root=Path(td); out=root/"receipts";out.mkdir()
 paths={};pins={}
 def put(k,x):
  p=root/(k+".json");p.write_text(json.dumps(x));paths[k]=p;pins[k]=hashlib.sha256(p.read_bytes()).hexdigest()
 for k,v in (("manifest",m),("cohorts",c),("incumbent",pred("old")),("candidate",pred("new",True))): put(k,v)
 a=refresh(paths,pins,out); b=refresh(paths,pins,out)
 assert a["state"]=="created" and b["state"]=="unchanged" and a["sha256"]==b["sha256"]
 report=json.loads((out/a["receipt"]).read_text())
 assert report["diagnostics"]["flaggedCohorts"]==1 and report["activation"] is False
 put("candidate",pred("new2")); z=refresh(paths,pins,out);assert z["state"]=="created" and z["fingerprint"]!=a["fingerprint"]
 old=dict(pins);pins["candidate"]="0"*64
 try:refresh(paths,pins,out);raise AssertionError("wrong pin admitted")
 except ValueError: pass
 pins=old;(out/z["receipt"]).write_text("tampered")
 try:refresh(paths,pins,out);raise AssertionError("conflicting receipt admitted")
 except ValueError:pass
 assert len(list(out.iterdir()))==2
print("PASS: paired evaluator, idempotence, new checkpoint, tamper and pin refusal")
