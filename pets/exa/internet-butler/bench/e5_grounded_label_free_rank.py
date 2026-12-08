#!/usr/bin/env python3
"""Label-free fixed E5 INT8 scoring for source-grounded shortlist research."""
import argparse, hashlib,json,os,time
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TOKENIZERS_PARALLELISM='false',OPENBLAS_NUM_THREADS='1')
import numpy as np,onnxruntime as ort,tokenizers
from tokenizers import Tokenizer
PINS={'model.onnx':'dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88','tokenizer.json':'0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'}
def sha(b):return hashlib.sha256(b).hexdigest()
def need(v,m):
 if not v:raise ValueError(m)
p=argparse.ArgumentParser();p.add_argument('--input',type=Path,required=True);p.add_argument('--input-sha256',required=True);p.add_argument('--model-dir',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
raw=a.input.read_bytes();need(sha(raw)==a.input_sha256,'label-free input digest')
data=json.loads(raw)
need(set(data)=={'documents','rows'},'input contract')
docs=data['documents'];rows=data['rows']
need(1<=len(docs)<=128 and 1<=len(rows)<=256,'input limit')
need(len({x['id'] for x in docs})==len(docs) and len({x['id'] for x in rows})==len(rows),'duplicate IDs')
need(all(set(x)=={'id','query','locale','candidateIds','selector'} for x in rows),'row label-free fields')
def verify():
 for k,v in PINS.items():need(sha((a.model_dir/k).read_bytes())==v,'model pin '+k)
verify()
tok=Tokenizer.from_file(str(a.model_dir/'tokenizer.json'));need(tok.token_to_id('<pad>')==1,'pad identity')
opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
t=time.monotonic();sess=ort.InferenceSession(str(a.model_dir/'model.onnx'),sess_options=opts,providers=['CPUExecutionProvider']);load=(time.monotonic()-t)*1000
names=[x.name for x in sess.get_inputs()]
need(set(names)<={'input_ids','attention_mask','token_type_ids'},'model input contract')
batches=[]
def embed(rs,key,role):
 texts=[role+x[key] for x in rs];tok.no_padding();tok.no_truncation()
 lens=[len(x.ids) for x in tok.encode_batch(texts)]
 # No truncated source used as positive shortlist qualification.
 tok.enable_truncation(max_length=512);tok.enable_padding(pad_id=1,pad_token='<pad>')
 out={};invalid=[];h=hashlib.sha256();t=time.monotonic()
 for i in range(0,len(rs),8):
  enc=tok.encode_batch(texts[i:i+8]);ids=np.array([x.ids for x in enc],np.int64)
  mask=np.array([x.attention_mask for x in enc],np.int64);typ=np.array([x.type_ids for x in enc],np.int64)
  inp={'input_ids':ids,'attention_mask':mask,'token_type_ids':typ}
  x=sess.run(None,{n:inp[n] for n in names})[0]
  need(x.ndim==3 and x.shape[:2]==mask.shape and x.shape[2]==384,'embedding shape')
  v=(x*mask[:,:,None]).sum(1)/np.maximum(mask.sum(1)[:,None],1)
  for j,r in enumerate(rs[i:i+8]):
   norm=np.linalg.norm(v[j])
   vv=None if lens[i+j]>512 or not np.isfinite(v[j]).all() or norm<=1e-12 else v[j]/norm
   out[r['id']]=vv
   if vv is None:invalid.append(r['id'])
   h.update(r['id'].encode()+b'\0'+(b'INVALID' if vv is None else np.asarray(vv,dtype='<f8').tobytes()))
 batches.append({'role':role,'n':len(rs),'invalidIds':invalid,'truncated':sum(x>512 for x in lens),'vectorsSha256':h.hexdigest(),'wallMs':(time.monotonic()-t)*1000})
 return out
dv=embed(docs,'text','passage: ');qv=embed(rows,'query','query: ')
out=[]
for r in rows:
 q=qv[r['id']]
 need(1<=len(r['candidateIds'])<=8 and len(set(r['candidateIds']))==len(r['candidateIds']) and set(r['candidateIds'])<=dv.keys(),'candidate pool')
 invalid=q is None or any(dv[d] is None for d in r['candidateIds'])
 scores=[] if invalid else sorted(((float(q@dv[d]),d) for d in r['candidateIds']),key=lambda x:(-x[0],x[1]))
 unique=bool(scores and (len(scores)==1 or scores[0][0]-scores[1][0]>1e-12))
 out.append({'id':r['id'],'rankedIds':[d for _,d in scores] if unique else [],'rankingInvalid':invalid,'scores':[[d,v] for v,d in scores]})
verify()
body={'schema':'butler.e5-grounded-label-free-rank/v1','inputSha256':a.input_sha256,'modelRevision':'614241f622f53c4eeff9890bdc4f31cfecc418b3','modelPins':PINS,'runtime':{'onnxruntime':ort.__version__,'tokenizers':tokenizers.__version__,'numpy':np.__version__,'providers':sess.get_providers()},'loadMs':load,'batches':batches,'rows':out}
a.out.write_text(json.dumps(body,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n')
