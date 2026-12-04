"""Local full-document research route for the 17 fixed ContractNLI hypotheses.
No arbitrary-hypothesis generality, no source admission, no legal advice or authorization.
"""
import hashlib,json,time
from pathlib import Path
from typed_shadow import digest,compile_question,decode,exact_text,SCHEMA
from typed_encoder import load_model,prepare_source,score_prepared
from contractnli_retriever import load_chunks
DOCUMENT_SCHEMA="butler.contract-shadow/v1"
class ContractShadow:
    def __init__(self,retriever_dir,retriever_sha,model_path,model_sha):
        if hashlib.sha256(Path(model_path).read_bytes()).hexdigest()!=model_sha:raise ValueError("model digest mismatch")
        self.r=load_chunks(retriever_dir,retriever_sha)
        self.p,self.meta=load_model(model_path)
        self.retriever_sha=retriever_sha;self.model_sha=model_sha
        if self.meta.get("trainedKinds")!=["yesno"]:raise ValueError("wrong contract model")
    def analyze(self,req):
        if not isinstance(req,dict) or set(req)!={"schema","mode","source","spans","hypotheses"} or req["schema"]!=DOCUMENT_SCHEMA or req["mode"]!="shadow":raise ValueError("explicit document shadow request required")
        source=exact_text(req["source"],150000);spans=req["spans"];ids=req["hypotheses"]
        if not isinstance(ids,list) or not 1<=len(ids)<=17 or any(not isinstance(k,str) or k not in self.r.labels for k in ids) or len(set(ids))!=len(ids):raise ValueError("invalid hypothesis ids")
        t=time.perf_counter();prepared=self.r.prepare(source,spans);answers=[];ds=[]
        for k in ids:
            selected=self.r.select(prepared,k);text="\n".join(prepared[0][i] for i in selected).strip()
            q=compile_question({"name":k,"kind":"yesno","instructions":"Does the evidence support the following statement: "+self.r.labels[k]+"?"})
            raw=score_prepared(self.p,prepare_source(self.p,text),text,q["question"],q["options"])
            d=decode(q,list(raw),self.meta["calibration"]["yesno"])
            d["candidateSpans"]=[{"index":i,"start":spans[i][0],"end":spans[i][1],"sha256":hashlib.sha256(source[spans[i][0]:spans[i][1]].encode()).hexdigest()} for i in selected]
            ds.append(d);answers.append({"name":k,"kind":"yesno","refused":True})
        return {"schema":DOCUMENT_SCHEMA,"provider":"own-contract-shadow","modelSha256":self.model_sha,"retrieverSha256":self.retriever_sha,"requestDigest":digest(req),"productionEligible":False,"advisoryOnly":True,"answers":answers,"diagnostics":ds,"sourceDocumentsEncoded":1,"ms":(time.perf_counter()-t)*1000}
