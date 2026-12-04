#!/usr/bin/env python3
"""Actual own-weight shared-source batch qualification; mock Gemma contract only."""
import argparse, hashlib, json, statistics, sys, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
from typed_shadow import EncoderBackend,analyze,validate_request,compile_question,decode,SCHEMA
from gemma_verbalizer import common_prefix_length
def main():
 a=argparse.ArgumentParser();a.add_argument("--model",required=True);a.add_argument("--sha256",required=True);a.add_argument("--out",required=True);args=a.parse_args()
 b=EncoderBackend(args.model,args.sha256)
 source="Register: Aster quota 21 units. Birch quota 55 units. Cedar quota 83 units. Aster reserve 55 units. Birch reserve 83 units. Cedar reserve 21 units."
 qs=[]
 for i in range(100):
  q={"name":"q"+str(i),"instructions":"Does Aster have a quota of 21 units?","kind":"yesno"}
  if i%3==1:q.update(kind="choice",instructions="What is the quota for Birch?",options={"low":"21 units","medium":"55 units","high":"83 units"})
  if i%3==2:q.update(kind="score",instructions="Which range contains the quota for Cedar?",levels=["Low: 0 to 39 units","Medium: 40 to 69 units","High: 70 to 100 units"])
  qs.append(q)
 def request(qs):return {"schema":SCHEMA,"mode":"shadow","source":source,"questions":qs}
 results=[];checks=[]
 def check(c,n):
  if not c:raise AssertionError(n)
  checks.append(n)
 analyze(request(qs[:1]),[b])
 for n in (1,10,64,100):
  times=[];result=None
  for _ in range(20):
   t=time.perf_counter();result=analyze(request(qs[:n]),[b]);times.append((time.perf_counter()-t)*1000)
  report=result["reports"][0];check(len(report["diagnostics"])==n and len(result["answers"])==n,"complete batch "+str(n))
  check(all(x["refused"] for x in result["answers"]) and not result["productionEligible"],"no authority "+str(n))
  check(report["counts"]["sourceEncodes"]==1,"one source encode "+str(n))
  seq=[analyze(request([q]),[b])["reports"][0]["diagnostics"][0] for q in qs[:n]]
  err=max(abs(p-v["probabilities"][k]) for d,v in zip(report["diagnostics"],seq) for k,p in d["probabilities"].items())
  check(err<1e-5,"batch parity "+str(n))
  seqtimes=[]
  for _ in range(3):
   t=time.perf_counter()
   for q in qs[:n]:analyze(request([q]),[b])
   seqtimes.append((time.perf_counter()-t)*1000)
  results.append({"questions":n,"options":report["counts"]["optionScores"],"repeats":20,"sourceEncodes":1,"p50Ms":statistics.median(times),"p95Ms":sorted(times)[18],"sequentialP50Ms":statistics.median(seqtimes),"speedup":statistics.median(seqtimes)/statistics.median(times),"batchParityMaxAbs":err})
 for req in [request(qs+[qs[0]]),request([qs[0],qs[0]]),{**request(qs[:1]),"mode":"production"},request([{"name":"q","kind":"box","instructions":"box"}])]:
  try:analyze(req,[b])
  except ValueError:checks.append("invalid request refused")
  else:raise AssertionError("invalid request accepted")
 check(common_prefix_length([[1,2,3],[1,2,4]])==2,"prefix exact")
 check(common_prefix_length([[1,2],[1,2]])==1,"answer position retained")
 check(common_prefix_length([[1],[2]])==0,"no common prefix")
 q=compile_question(qs[0]);d=decode(q,[0.,0.,3.],{"temperature":1,"threshold":.7})
 check(d["wouldAbstain"] and d["abstentionReason"]=="unknown","unknown probability not discarded")
 check(abs(sum(d["probabilities"].values())+d["unknownProbability"]-1)<1e-12,"probability mass conserved")
 output={"schema":"butler.typed-shadow-batch-receipt/v1","modelSha256":args.sha256,"results":results,"checks":checks,"gemma":"prefix planner tested; real model not loaded","externalRequests":0,"productionEligible":False}
 Path(args.out).write_text(json.dumps(output,indent=2)+"\n");print(json.dumps(output,indent=2))
if __name__=="__main__":main()
