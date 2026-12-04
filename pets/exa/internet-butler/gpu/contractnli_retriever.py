"""Portable fixed-hypothesis ContractNLI evidence ranker, no pickle, no provider calls."""
import base64,gzip,hashlib,io,json
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
def sha(b):return hashlib.sha256(b).hexdigest()
def unpack(a,dtype,n):
    x=np.frombuffer(base64.b64decode(a,validate=True),dtype=dtype)
    if x.size!=n or not np.isfinite(x).all():raise ValueError("invalid tensor")
    return x
class Retriever:
    def __init__(self,a):
        if a.get("schema")!="butler.contractnli-retriever/v1" or a.get("productionEligible") is not False:raise ValueError("unqualified artifact")
        vocab=a["vocabulary"];self.labels=a["hypotheses"];n=len(vocab)
        if not 1<=n<=30000 or len(set(vocab))!=n or len(self.labels)!=17:raise ValueError("invalid vocabulary")
        self.tf=TfidfVectorizer(ngram_range=(1,2),min_df=2,max_features=30000,sublinear_tf=True,dtype=np.float32,vocabulary={s:i for i,s in enumerate(vocab)})
        self.tf.idf_=unpack(a["idf"],"<f4",n).copy()
        self.rankers={}
        for k,r in a["rankers"].items():
            if k not in self.labels:raise ValueError("unknown hypothesis")
            self.rankers[k]=(unpack(r["coef"],"<f8",n).copy(),float(r["intercept"]))
            if not np.isfinite(self.rankers[k][1]):raise ValueError("invalid intercept")
        self.q={k:self.tf.transform([v]) for k,v in self.labels.items()}
    def prepare(self,source,spans):
        if not isinstance(source,str) or not source.strip() or len(source)>150000 or not isinstance(spans,list) or not 1<=len(spans)<=1500:raise ValueError("invalid document")
        texts=[];prev=-1
        for a,b in spans:
            if type(a) is not int or type(b) is not int or not 0<=a<b<=len(source) or a<prev:raise ValueError("invalid source span")
            texts.append(source[a:b]);prev=a
        return texts,self.tf.transform(texts)
    def select(self,prepared,hypothesis):
        if hypothesis not in self.labels:raise ValueError("unsupported fixed hypothesis")
        texts,X=prepared
        bm=(X@self.q[hypothesis].T).toarray().ravel();n=len(bm);lex=np.argsort(-bm,kind="stable")
        if hypothesis not in self.rankers:return sorted(lex[:min(8,n)].tolist())
        w,b=self.rankers[hypothesis];learned=np.argsort(-(X@w+b),kind="stable")
        score=np.zeros(n);score[lex]+=1/(12+np.arange(n));score[learned]+=2/(12+np.arange(n))
        return sorted(np.argsort(-score,kind="stable")[:min(8,n)].tolist())
def load_chunks(directory,manifest_sha):
    root=Path(directory).resolve(strict=True);raw=(root/"manifest.json").read_bytes()
    if sha(raw)!=manifest_sha:raise ValueError("manifest mismatch")
    j=json.loads(raw)
    if j.get("schema")!="butler.contractnli-retriever-chunks/v1" or not 1<=len(j.get("chunks",[]))<=20:raise ValueError("invalid manifest")
    data=[]
    for i,c in enumerate(j["chunks"]):
        expected=f"part-{i:02d}.b64"
        if c["path"]!=expected:raise ValueError("invalid part")
        b=(root/expected).read_bytes()
        if sha(b)!=c["sha256"] or len(b)!=c["bytes"] or len(b)>500001:raise ValueError("part mismatch")
        data.append(b.strip())
    compressed=base64.b64decode(b"".join(data),validate=True)
    if sha(compressed)!=j["compressedSha256"]:raise ValueError("compressed digest mismatch")
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as f:raw=f.read(12*1024*1024+1)
    if len(raw)>12*1024*1024 or sha(raw)!=j["artifactSha256"]:raise ValueError("artifact mismatch")
    return Retriever(json.loads(raw))
