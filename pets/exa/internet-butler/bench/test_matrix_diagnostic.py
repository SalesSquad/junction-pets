#!/usr/bin/env python3
"""Offline per-test mutation matrix on exact original source; no provider calls."""
import argparse, ast, concurrent.futures, difflib, hashlib, json, os, re, subprocess, sys, tempfile
from pathlib import Path
from mutation_generation import candidates
ROOT=Path(__file__).resolve().parents[1]
def sha(b):return hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(f"blob {len(b)}\0".encode()+b).hexdigest()
def write(path,value):
 with path.open("x",encoding="utf-8") as f:json.dump(value,f,indent=2,allow_nan=False);f.write("\n")
# Explicitly select offline original test methods only. Conductor's provider adapters
# in these selected tests are mocked; no live provider call or checkout is needed.
CONFIG={
 "butler":("gpu/decision_qualification.py",("gpu/test_decision_qualification.py","gpu/test_qualification_boundary.py","gpu/test_qualification_requirements.py","gpu/test_qualification_generated_boundaries.py"),None,None),
 "agents":("projects/agents/pr_chaos_review.py",("projects/agents/tests/test_pr_mutation_review.py",),("test_exact_head_and_no_authority","test_forged_receipt_and_missing_results","test_unresolved_and_baseline_fail_are_not_green"),"def mutation_followup("),
 "conductor":("projects/conductor/conductor_runtime/cloud_first.py",("projects/conductor/tests/test_cloud_first.py",),("test_baseline_is_bound_to_exact_work_and_old_task_is_unchanged","test_native_capability_is_not_silently_routed","test_unverified_portable_capability_is_refused","test_portable_route_is_source_bound_and_mac_independent","test_selector_is_repo_local_and_deterministic","test_unknown_original_operation_is_preserved","test_validation_rejects_duplicate_paths_and_unbounded_limits"),"def execute_portable(")
}
PINS={"butler":"6cf8680ffee1ea2c43bfcf021685323e5975f3ce","agents":"ec4eb244382708f62a4d015843a55bd569125d9c","conductor":"87660058f68a13c5137849999171a3f3a286177c"}
CHILD=r'''
import contextlib, importlib, io, json, os, sys, unittest
from pathlib import Path
root=Path.cwd()
cfg=json.loads((root/"config.json").read_text())
sys.path.insert(0,str(root))
target=(root/cfg["module"]).resolve()
for f in cfg["tests"]:sys.path.insert(0,str((root/f).parent))
tests=[]
for f in cfg["tests"]:
 mod=importlib.import_module(Path(f).stem)
 for cls in vars(mod).values():
  if isinstance(cls,type) and issubclass(cls,unittest.TestCase) and cls.__module__==mod.__name__:
   for method in unittest.defaultTestLoader.getTestCaseNames(cls):
    if cfg["selected"] is None or method in cfg["selected"]:
     tests.append((f"{Path(f).stem}.{cls.__name__}.{method}",cls,method))
out=[]
for name,cls,method in sorted(tests,key=lambda x:x[0]):
 covered=set()
 def trace(frame,event,arg):
  if event=="line" and frame.f_code.co_filename==str(target):covered.add(frame.f_lineno)
  return trace
 r=unittest.TestResult()
 with contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
  if cfg["trace"]:sys.settrace(trace)
  try: cls(method).run(r)
  finally:sys.settrace(None)
 status="error" if r.errors or r.skipped or r.testsRun!=1 else "killed" if r.failures else "survived"
 out.append({"name":name,"status":status,"lines":sorted(covered)})
print(json.dumps(out,separators=(",",":")))
'''
def project(repo):
 path,tests,selected,stop=CONFIG[repo]
 raw=(ROOT/path).read_bytes()
 if blob(raw)!=PINS[repo]:raise ValueError("source pin mismatch")
 source=raw.decode()
 # Retain exact source layout inside scratch. Never execute arbitrary commands
 # from a mutation or a test document.
 module="conductor_runtime/cloud_first.py" if repo=="conductor" else Path(path).name
 test_files={str(Path(t).name):(ROOT/t).read_bytes() for t in tests}
 ctx={}
 for name,b in test_files.items():
  s=b.decode()
  for c in ast.parse(s).body:
   if isinstance(c,ast.ClassDef):
    for f in c.body:
     if isinstance(f,ast.FunctionDef) and f.name.startswith("test_") and (selected is None or f.name in selected):
      ctx[f"{Path(name).stem}.{c.name}.{f.name}"]=ast.get_source_segment(s,f)
 # Retain only mutations in function bodies; no import/global initialization
 # changes, no arbitrary execution of untrusted source. Earlier known
 # mutants may appear in Butler train; new repo test is kept separate.
 head,sep,tail=source.partition(stop) if stop else (source,"","")
 if stop and not sep:raise ValueError("prefix anchor missing")
 generated,total=candidates(head,limit=256)
 spans=[(n.body[0].lineno,n.end_lineno) for n in ast.walk(ast.parse(head)) if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef))]
 variants=[]
 for name,s in generated:
  line=int(name.split("-")[1])
  if not any(a<=line<=b for a,b in spans):continue
  changed=s+sep+tail
  delta="\n".join(x for x in difflib.ndiff(source.splitlines(),changed.splitlines()) if x.startswith(("- ","+ ")))
  if len(delta)>4000:continue
  variants.append({"id":name,"line":line,"source":changed,"sha256":sha(changed.encode()),"delta":delta})
 return module,test_files,selected,ctx,source,variants,total

def execute(module,tests,selected,source,trace=False):
 with tempfile.TemporaryDirectory(prefix="butler-test-matrix-") as name:
  d=Path(name);p=d/module;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(source)
  for n,b in tests.items():(d/n).write_bytes(b)
  (d/"config.json").write_text(json.dumps({"module":module,"tests":list(tests),"selected":selected,"trace":trace}))
  try:
   r=subprocess.run([sys.executable,"-I","-c",CHILD],cwd=d,capture_output=True,text=True,timeout=25)
   if r.returncode:return {"runner":"error","tests":[],"exit":r.returncode}
   return {"runner":"ok","tests":json.loads(r.stdout)}
  except subprocess.TimeoutExpired:return {"runner":"timeout","tests":[]}
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("--out",type=Path,required=True);a=ap.parse_args()
 a.out.mkdir(mode=0o700,parents=False,exist_ok=False)
 data={k:project(k) for k in CONFIG}
 plan={"schema":"butler.test-matrix-plan/v1","split":{"train":"butler","dev":"agents","test":"conductor"},"sources":{},"worker_slots":4,"python":sys.version}
 for repo,(module,tests,selected,ctx,source,variants,total) in data.items():
  plan["sources"][repo]={"source_blob":blob(source.encode()),"test_blobs":{k:blob(v) for k,v in tests.items()},"selected":selected,"generated_before_filter":total,"selected_variants":[[v["id"],v["sha256"],v["line"]] for v in variants]}
 write(a.out/"plan.json",plan)
 for repo,(module,tests,selected,ctx,source,variants,total) in data.items():
  b=execute(module,tests,selected,source,True)
  if b["runner"]!="ok" or set(ctx)!={x["name"] for x in b["tests"]} or not b["tests"] or any(x["status"]!="survived" for x in b["tests"]):raise ValueError(f"{repo} clean baseline not green: {b}")
  base={x["name"]:x["lines"] for x in b["tests"]}
  def run(v):
   obs=execute(module,tests,selected,v["source"])
   if obs["runner"]!="ok" or [x["name"] for x in obs["tests"]]!=sorted(base):
    return {k:x for k,x in v.items() if k!="source"}|{"runner":obs["runner"],"tests":[]}
   return {k:x for k,x in v.items() if k!="source"}|{"runner":"ok","tests":[{"name":x["name"],"status":x["status"],"baseline_reached":v["line"] in base[x["name"]]} for x in obs["tests"]]}
  with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:rows=list(pool.map(run,variants))
  result={"schema":"butler.test-matrix-observations/v1","repo":repo,"plan_sha256":sha((a.out/"plan.json").read_bytes()),"baseline":b,"test_context":ctx,"rows":rows}
  write(a.out/f"{repo}.json",result)
  counts={s:sum(t["status"]==s for r in rows for t in r["tests"]) for s in ("killed","survived","error")}
  print("MATRIX",repo,len(b["tests"]),len(rows),counts,"unresolved_runs",sum(r["runner"]!="ok" or not r["tests"] for r in rows),flush=True)
if __name__=="__main__":main()
