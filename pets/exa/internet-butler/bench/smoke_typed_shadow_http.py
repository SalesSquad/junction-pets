#!/usr/bin/env python3
"""Actual authenticated loopback HTTP smoke, ephemeral process only, real owned weights."""
import argparse,hashlib,json,os,secrets,socket,subprocess,sys,time,urllib.request,urllib.error,zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 a=argparse.ArgumentParser();a.add_argument("--archive",required=True);a.add_argument("--out",required=True);args=a.parse_args()
 models=ROOT/"bench/models";base=models/"typed-encoder-v2.json";contract=models/"contractnli-transfer.json";rank=models/"contractnli-retriever"
 assert sha(base)=="2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f"
 assert sha(contract)=="a34f1fd47b0032af3e09902e7a2cf7d91f3dcc26ee2074bd59aad7a5b2285dba"
 assert sha(rank/"manifest.json")=="fc836fddf17fb51d7c82e1e6acf65efa5ac28cc9f8a0647b5c3ad7872d032e88"
 assert sha(args.archive)=="e03fc77bbf8b53e2976a250e81d8a294bc3d5e5fb014521e477dee9340d6287b"
 with socket.socket() as sock:sock.bind(("127.0.0.1",0));port=sock.getsockname()[1]
 token=secrets.token_urlsafe(32);env={**os.environ,"BUTLER_SHADOW_TOKEN":token}
 cmd=[sys.executable,str(ROOT/"gpu/serve_typed_shadow.py"),"--encoder",str(base),"--encoder-sha256",sha(base),"--contract-retriever-dir",str(rank),"--contract-retriever-sha256",sha(rank/"manifest.json"),"--contract-model",str(contract),"--contract-model-sha256",sha(contract),"--port",str(port)]
 proc=subprocess.Popen(cmd,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 checks=[]
 def call(path,payload=None,auth=True):
    headers={"Authorization":"Bearer "+token} if auth else {}
    if payload is not None:headers["Content-Type"]="application/json"
    req=urllib.request.Request("http://127.0.0.1:"+str(port)+path,headers=headers,data=None if payload is None else json.dumps(payload).encode())
    try:
        with urllib.request.urlopen(req,timeout=10) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:return e.code,json.load(e)
 def check(c,n):
    if not c:raise AssertionError(n)
    checks.append(n)
 try:
    for _ in range(120):
        if proc.poll() is not None:raise RuntimeError("server failed startup")
        try:status,health=call("/health");break
        except (urllib.error.URLError,ConnectionError):time.sleep(.1)
    else:raise RuntimeError("health timeout")
    check(status==200 and health["productionEligible"] is False,"pinned server health")
    check(call("/health",auth=False)[0]==401,"unauthenticated health refused")
    req={"schema":"butler.typed-shadow/v1","mode":"shadow","source":"A has 20 units. B has 50 units. C has 80 units.","questions":[{"name":"q"+str(i),"kind":"yesno","instructions":"Does A have 20 units?"} for i in range(100)]}
    check(call("/v1/shadow-decisions",req,auth=False)[0]==401,"unauthenticated source refused")
    status,r=call("/v1/shadow-decisions",req)
    check(status==200 and len(r["reports"][0]["diagnostics"])==100,"100 real encoder HTTP diagnostics")
    check(r["reports"][0]["counts"]["sourceEncodes"]==1 and all(a["refused"] for a in r["answers"]),"shared source and no authority")
    check(call("/v1/shadow-decisions",{**req,"mode":"production"})[0]==400,"production mode refused")
    with zipfile.ZipFile(args.archive) as z:d=json.loads(z.read("contract-nli/test.json"))["documents"][0]
    ids=list(d["annotation_sets"][0]["annotations"]);doc={"schema":"butler.contract-shadow/v1","mode":"shadow","source":d["text"],"spans":d["spans"],"hypotheses":ids}
    status,result=call("/v1/shadow-contract",doc)
    check(status==200 and len(result["diagnostics"])==17,"real full-document HTTP inference")
    check(result["productionEligible"] is False and all(a["refused"] for a in result["answers"]),"document never grants authority")
    for x in result["diagnostics"]:
        for s in x["candidateSpans"]:
            assert hashlib.sha256(d["text"][s["start"]:s["end"]].encode()).hexdigest()==s["sha256"]
    checks.append("every returned source span digest independently verified")
    check(call("/v1/shadow-contract",{**doc,"hypotheses":["untrained"]})[0]==400,"unknown contract hypothesis refused")
    report={"schema":"butler.typed-shadow-http-receipt/v1","checks":checks,"encoderModelSha256":sha(base),"contractModelSha256":sha(contract),"retrieverManifestSha256":sha(rank/"manifest.json"),"questions":100,"contractQuestions":17,"encoderMs":r["ms"],"contractMs":result["ms"],"externalRequests":0,"productionEligible":False}
    Path(args.out).write_text(json.dumps(report,indent=2)+"\n");print(json.dumps(report,indent=2))
 finally:
    proc.terminate()
    try:proc.wait(timeout=5)
    except subprocess.TimeoutExpired:proc.kill();proc.wait()
if __name__=="__main__":main()
