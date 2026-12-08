#!/usr/bin/env python3
"""Pointer-only reference to previously exposed QASPER human annotation scope.
No raw question, answer, paragraph or annotator identity is retained.
No new training admission or claim of a blind independent model holdout.
"""
import argparse, hashlib, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from qasper_evidence_retrieval import load, cohort, PINS
def sha(x):
 return hashlib.sha256(x.encode("utf-8")).hexdigest()
def canonical(x):
 return json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"))
def manifest(data):
 rows,audit=cohort(data);out=[];seen=set()
 for split in ("dev","test"):
  for r in rows[split]:
   q=sha(r["query"])
   cid=sha(canonical([split,r["family"],q]))
   if cid in seen:raise ValueError("duplicate exact question identity")
   seen.add(cid)
   by={p["id"]:sha(p["text"]) for p in r["docs"]}
   annotated=sorted({by[i] for i in r["gold"]})
   if r["negative"] and annotated or not r["negative"] and not annotated:raise ValueError("evidence label mismatch")
   out.append({"caseId":cid,"paperId":r["family"],"split":split,"questionSha256":q,
               "candidateParagraphSetSha256":sha(canonical(list(by.values()))),
               "annotatedParagraphSha256":annotated,"label":"unanswerable" if r["negative"] else "answerable",
               "labelKind":"publisher-human-annotation-agreement","trainingEligible":False})
 body={"schema":"butler.evidence-shift-qasper-reference/v1","archiveSha256":PINS,
       "scope":"previously-exposed-reference-only","sourceRights":"dataset-declared-CC-BY-4.0-underlying-paper-terms-not-cleared",
       "trainingEligible":False,"independentBlindModelHoldout":False,"rawTextRetained":False,"rows":out,
       "counts":{"rows":len(out),"dev":sum(x["split"]=="dev" for x in out),"test":sum(x["split"]=="test" for x in out),
                 "answerable":sum(x["label"]=="answerable" for x in out),"unanswerable":sum(x["label"]=="unanswerable" for x in out),
                 "paperFamilies":len({x["paperId"] for x in out})}}
 return {**body,"manifestSha256":sha(canonical(body))}
def main():
 p=argparse.ArgumentParser();p.add_argument("--archive-dir",type=pathlib.Path,required=True);p.add_argument("--output",type=pathlib.Path,required=True);a=p.parse_args()
 a.archive_dir.mkdir(exist_ok=True,parents=True)
 x=manifest(load(a.archive_dir))
 if x["counts"]!={"rows":192,"dev":76,"test":116,"answerable":182,"unanswerable":10,"paperFamilies":80}:raise ValueError("prior cohort no longer replays")
 a.output.write_text(json.dumps(x,ensure_ascii=False,sort_keys=True,indent=2)+"\n",encoding="utf-8")
 print(json.dumps(x["counts"]))
if __name__=="__main__":main()
