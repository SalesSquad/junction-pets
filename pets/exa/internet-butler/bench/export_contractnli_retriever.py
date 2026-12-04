#!/usr/bin/env python3
"""Rebuild exact train-only retrieval arm, export non-pickle tensors, verify heldout replay."""
import os
os.environ.setdefault("OPENBLAS_NUM_THREADS","1")
os.environ.setdefault("VECLIB_MAXIMUM_THREADS","2")
import argparse,base64,gzip,json,sys
from pathlib import Path
import numpy as np
from scipy.special import softmax
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
from contractnli_retriever import load_chunks,sha
from typed_encoder import load_model,prepare_source,score_prepared
from train_contractnli import load,retrieve_data,train_retrievers,select_spans,examples,annotations,metric,SEED,OPTS
def b64(v,dtype):return base64.b64encode(np.asarray(v,dtype=dtype).tobytes()).decode("ascii")
def main():
 a=argparse.ArgumentParser();a.add_argument("--archive",required=True);a.add_argument("--model",required=True);a.add_argument("--out",required=True);args=a.parse_args()
 out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
 docs,labels,prov=load(args.archive);tf=retrieve_data(docs,labels);rankers=train_retrievers(docs["train"],labels,SEED)
 art={"schema":"butler.contractnli-retriever/v1","productionEligible":False,"datasetSha256":prov["archiveSha256"],"vocabulary":sorted(tf.vocabulary_,key=tf.vocabulary_.get),"idf":b64(tf.idf_,"<f4"),"hypotheses":{k:x["hypothesis"] for k,x in labels.items()},"rankers":{k:{"coef":b64(v.coef_[0],"<f8"),"intercept":float(v.intercept_[0])} for k,v in rankers.items()},"license":"CC BY 4.0; Koreeda & Manning 2021; upstream TERMS"}
 raw=json.dumps(art,separators=(",",":"),ensure_ascii=False).encode("utf-8");compressed=gzip.compress(raw,compresslevel=9,mtime=0);encoded=base64.b64encode(compressed)
 manifest={"schema":"butler.contractnli-retriever-chunks/v1","artifactSha256":sha(raw),"compressedSha256":sha(compressed),"chunks":[]}
 for i in range(0,len(encoded),500000):
    name=f"part-{i//500000:02d}.b64";data=encoded[i:i+500000]+b"\n";(out/name).write_bytes(data);manifest["chunks"].append({"path":name,"sha256":sha(data),"bytes":len(data)})
 mraw=(json.dumps(manifest,separators=(",",":"))+"\n").encode();(out/"manifest.json").write_bytes(mraw)
 candidate=load_chunks(out,sha(mraw));p,meta=load_model(args.model);T=meta["calibration"]["yesno"]["temperature"];th=meta["calibration"]["yesno"]["threshold"]
 rows=examples(docs["test"],labels,rankers);lookup={(r["cluster"],r["hypothesis"],r["source"]):r for r in rows}
 probs=[];test=[];matches=0;total=0
 for d in docs["test"]:
    prepared=candidate.prepare(d["text"],d["spans"])
    for k,ann in annotations(d).items():
        if k not in labels:continue
        ref=select_spans(d,k,rankers);got=candidate.select(prepared,k);total+=1;matches+=int(ref==got)
        if ref!=got:raise AssertionError("exported retriever changed span ordering")
        text="\n".join(prepared[0][i] for i in got).strip();r=lookup.get((d["_cluster"],k,text))
        if r is None:continue
        z=score_prepared(p,prepare_source(p,text),text,r["question"],OPTS);probs.append(softmax(z.astype("d")/T));test.append(r)
 if len(test)!=len(rows):raise AssertionError("replay row count mismatch")
 receipt={"schema":"butler.contractnli-retriever-replay/v1","manifestSha256":sha(mraw),"modelSha256":sha(Path(args.model).read_bytes()),"archiveSha256":prov["archiveSha256"],"spanRankingMatches":matches,"spanRankingTotal":total,"test":metric(np.asarray(probs),test,th),"chunks":len(manifest["chunks"]),"compressedBytes":len(compressed),"productionEligible":False,"externalRequests":0}
 (out/"receipt.json").write_text(json.dumps(receipt,indent=2)+"\n");print(json.dumps(receipt,indent=2))
if __name__=="__main__":main()
