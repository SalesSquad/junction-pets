#!/usr/bin/env python3
"""Read-only QASPER evidence diagnostic; no training, no raw corpus committed."""
import argparse, hashlib, json, pathlib, re, subprocess, tarfile, unicodedata, urllib.request
PINS={
 "qasper-train-dev-v0.3.tgz":"a28fdf966db827bcee3d873107d6b6669864fb7ca8fbf73a192f5e39191bdb5a",
 "qasper-test-and-evaluator-v0.3.tgz":"72a52a41193e2838b8074f80ac074b94f956b84886c36a61c58a7df4171bdd72",
}
ALLOW=re.compile(r"\b(?:machine translation|text summarization|document summarization|language learning|reading comprehension|lexical semantics|named entity recognition|part.of.speech tagging|sentiment analysis)\b",re.I)
EXCLUDE=re.compile(r"\b(?:attack|vulnerabilit|cyber|malware|phishing|weapon|biolog|viral|pathogen|military|drug|chemical|medical|clinical|disease|terror|surveillance)\w*",re.I)
def canonical(s):return " ".join(unicodedata.normalize("NFKC",s).casefold().split())
def title_key(s):return "".join(c for c in canonical(s) if c.isalnum())
def load(directory):
 out={}
 for name,digest in PINS.items():
  p=directory/name
  if not p.exists():
   with urllib.request.urlopen("https://qasper-dataset.s3.us-west-2.amazonaws.com/"+name,timeout=45) as r:
    b=r.read(20*1024*1024+1)
   if len(b)>20*1024*1024 or hashlib.sha256(b).hexdigest()!=digest:raise ValueError("archive mismatch")
   p.write_bytes(b)
  if hashlib.sha256(p.read_bytes()).hexdigest()!=digest:raise ValueError("archive mismatch")
  with tarfile.open(p) as t:
   for split in ("train","dev","test"):
    member="qasper-"+split+"-v0.3.json"
    if member in t.getnames():
     if split in out:raise ValueError("duplicate split")
     out[split]=json.load(t.extractfile(member))
 if set(out)!={"train","dev","test"}:raise ValueError("missing split")
 return out
def cohort(data):
 prev_ids=set();prev_titles=set();prev_abstracts=set();prev_questions=set();out={};audit={}
 for split in ("train","dev","test"):
  docs=data[split]; rows=[]; count={"paperIds":len(docs),"eligiblePaperIds":0,"overlapExcluded":0,"ambiguousOrMissingEvidence":0,"unsafeExcluded":0,"annotatorCountBelowTwo":0}
  for pid,d in sorted(docs.items()):
   title=title_key(d["title"]); abstract=canonical(d["abstract"])
   if pid in prev_ids or title in prev_titles or (abstract and abstract in prev_abstracts):
    count["overlapExcluded"]+=1;continue
   if not ALLOW.search(d["title"]) or EXCLUDE.search(d["title"]+" "+d["abstract"]):continue
   if split=="train":continue
   # Body limited to benign document subjects; no figures/table text or source output.
   paragraphs=[d["abstract"]]+[p for sec in d["full_text"] for p in sec["paragraphs"]]
   if EXCLUDE.search(" ".join(paragraphs)):
    count["unsafeExcluded"]+=1;continue
   unique=list(dict.fromkeys(canonical(p) for p in paragraphs if canonical(p)))
   if not unique:continue
   ids={p:str(i) for i,p in enumerate(unique)}
   count["eligiblePaperIds"]+=1
   for q in d["qas"]:
    label=q["question_id"]
    if label in prev_questions or EXCLUDE.search(q["question"]):continue
    answers=[a["answer"] for a in q["answers"]]
    if len({a["worker_id"] for a in q["answers"]})<2:
     count["annotatorCountBelowTwo"]+=1;continue
    if all(a["unanswerable"] for a in answers):gold=[];negative=True
    elif all(not a["unanswerable"] for a in answers):
     sets=[{canonical(e) for e in a["evidence"]} for a in answers]
     if not all(s and s<=ids.keys() for s in sets):
      count["ambiguousOrMissingEvidence"]+=1;continue
     gold=sorted({ids[p] for s in sets for p in s});negative=False
    else:
     count["ambiguousOrMissingEvidence"]+=1;continue
    rows.append({"family":pid,"query":q["question"],"gold":gold,"negative":negative,"docs":[{"id":str(i),"text":p} for i,p in enumerate(unique)]})
   # Raw corpus and annotator identity never emitted.
  prev_ids.update(docs);prev_titles.update(title_key(d["title"]) for d in docs.values());prev_abstracts.update(canonical(d["abstract"]) for d in docs.values());prev_questions.update(q["question_id"] for d in docs.values() for q in d["qas"])
  out[split]=rows;count["questions"]=len(rows);count["allNegative"]=sum(r["negative"] for r in rows);count["evaluatedFamilies"]=len({r["family"] for r in rows});audit[split]=count
 return out,audit
def main():
 a=argparse.ArgumentParser();a.add_argument("--archive-dir",type=pathlib.Path,required=True);a.add_argument("--node",required=True);args=a.parse_args()
 rows,audit=cohort(load(args.archive_dir))
 if not all(rows[s] and any(r["negative"] for r in rows[s]) and any(not r["negative"] for r in rows[s]) for s in ("dev","test")):raise ValueError("missing positive/negative slice")
 result=subprocess.run([args.node,str(pathlib.Path(__file__).with_name("qasper_evidence_retrieval.mjs"))],input=json.dumps({"dev":rows["dev"],"test":rows["test"]}),text=True,capture_output=True,check=True)
 print(json.dumps({"archiveSha256":PINS,"cohort":audit,"diagnostic":json.loads(result.stdout),"training":False,"productionEligible":False},indent=2))
if __name__=="__main__":main()
