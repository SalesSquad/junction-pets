#!/usr/bin/env python3
"""Offline fixed intfloat E5 ONNX INT8 retrieval, no training/tuning/providers."""
import os,json,hashlib,time,math,platform
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TOKENIZERS_PARALLELISM='false',OPENBLAS_NUM_THREADS='1')
import numpy as np, onnxruntime as ort, tokenizers
from tokenizers import Tokenizer
PINS={'model/model.onnx':'dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88','model/tokenizer.json':'0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'}
INPUTS={'notes-input.json':'2b8fdc62b6c5196ffe2c3657d0dc7802c639409b38ce7a76fba1abb594268734','fresh-input.json':'8f783faa576acbce84e6ca4888e0a0fccc5a7cf487f1bf352914ccd1591f17e8'}
def sha(b):return hashlib.sha256(b).hexdigest()
def verify():
 for path,pin in PINS.items():
  if sha(Path(path).read_bytes())!=pin:raise ValueError('model pin '+path)
verify()
def read(path):
 b=Path(path).read_bytes().rstrip(b'\n')
 if sha(b)!=INPUTS[path]:raise ValueError('input pin '+path)
 return json.loads(b)
notes=read('notes-input.json');fresh=read('fresh-input.json')
if sum(len(p['queries']) for p in notes)!=56 or len(fresh['queries'])!=20:raise ValueError('input counts')
tok=Tokenizer.from_file('model/tokenizer.json')
pad=tok.token_to_id('<pad>')
if pad!=1:raise ValueError('unexpected token pad')
opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
start=time.monotonic();sess=ort.InferenceSession('model/model.onnx',sess_options=opts,providers=['CPUExecutionProvider'])
loaded=(time.monotonic()-start)*1000
names=[x.name for x in sess.get_inputs()]
if set(names)-{'input_ids','attention_mask','token_type_ids'}:raise ValueError('model inputs')
batches=[]
def embed(rows,prefix,key,group):
 texts=[prefix+x[key] for x in rows]
 tok.no_padding();tok.no_truncation()
 lengths=[len(x.ids) for x in tok.encode_batch(texts)]
 trunc=sum(x>512 for x in lengths)
 tok.enable_truncation(max_length=512);tok.enable_padding(pad_id=pad,pad_token='<pad>')
 vectors={}; invalid=[]; t=time.monotonic()
 for i in range(0,len(rows),8):
  aa=tok.encode_batch(texts[i:i+8]);ids=np.array([x.ids for x in aa],np.int64)
  mask=np.array([x.attention_mask for x in aa],np.int64);typ=np.array([x.type_ids for x in aa],np.int64)
  feed={'input_ids':ids,'attention_mask':mask,'token_type_ids':typ}
  out=sess.run(None,{n:feed[n] for n in names})[0]
  if out.ndim!=3 or out.shape[:2]!=mask.shape or out.shape[2]!=384:raise ValueError('shape')
  vv=(out*mask[:,:,None]).sum(1)/np.maximum(mask.sum(1)[:,None],1)
  norm=np.linalg.norm(vv,axis=1)
  for j,row in enumerate(rows[i:i+8]):
   if not np.isfinite(vv[j]).all() or norm[j]<=1e-12:
    vectors[row['id']]=None;invalid.append(row['id'])
   else:vectors[row['id']]=vv[j]/norm[j]
 h=hashlib.sha256()
 for k,v in vectors.items():
  h.update(k.encode()+b'\0'+(b'INVALID' if v is None else np.asarray(v,dtype='<f8').tobytes()))
 batches.append({'group':group,'prefix':prefix,'rows':len(rows),'invalid':invalid,'truncated':trunc,'maxTokens':max(lengths),'wallMs':(time.monotonic()-t)*1000,'vectorsSha256':h.hexdigest()})
 return vectors
def rank(q,pool,dv,qv):
 v=qv[q['id']]
 scores=[] if v is None else [(float(v@dv[d['id']]),d['id']) for d in pool if dv[d['id']] is not None]
 scores.sort(key=lambda a:(-a[0],a[1]))
 unique=bool(scores and (len(scores)==1 or scores[0][0]-scores[1][0]>1e-12))
 return {'rankIds':[r[1] for r in scores] if unique else [],'queryInvalid':v is None,'unscoredDocs':sum(dv[d['id']] is None for d in pool),'poolCount':len(pool),'topCosine':scores[0][0] if scores else None,'margin':scores[0][0]-scores[1][0] if len(scores)>1 else None}
out=[]
for p in notes:
 dv=embed(p['documents'],'passage: ','text',p['panel']);qv=embed(p['queries'],'query: ','question',p['panel'])
 out.append({'panel':p['panel'],'rows':[{'id':q['id'],'locale':q['locale'],'partition':q['partition'],**rank(q,[d for d in p['documents'] if d['partition']==q['partition']],dv,qv)} for q in p['queries']]})
dv=embed(fresh['documents'],'passage: ','text','fresh');qv=embed(fresh['queries'],'query: ','question','fresh')
# Ranking only is label-free: both language pools and every predefined family
# withdrawal are scored for every query before joining evaluation labels.
families=sorted({d['family'] for d in fresh['documents']})
raw=[]
for q in fresh['queries']:
 for lang in ('en','fi'):
  for family in [None,*families]:
   pool=[d for d in fresh['documents'] if d['locale']==lang and (family is None or d['family']!=family)]
   if pool:raw.append({'queryId':q['id'],'queryLocale':q['locale'],'documentLocale':lang,'withdrawFamily':family,**rank(q,pool,dv,qv)})
verify()
result={'schema':'butler.e5-onnx-fixed-transfer/v1','modelRevision':'614241f622f53c4eeff9890bdc4f31cfecc418b3','variant':'onnx/model_qint8_avx512_vnni.onnx','modelPins':PINS,'inputPins':INPUTS,'runtime':{'onnxruntime':ort.__version__,'tokenizers':tokenizers.__version__,'numpy':np.__version__,'platform':platform.machine(),'providers':sess.get_providers(),'threads':4},'loadMs':loaded,'batches':batches,'notes':out,'freshAllPools':raw,'fit':False,'productionEligible':False}
Path(__import__('sys').argv[1]).write_text(json.dumps(result,sort_keys=True,allow_nan=False,separators=(',',':'))+'\n')
print('encoded',sum(x['rows'] for x in batches),'vectors; invalid',sum(len(x['invalid']) for x in batches),'truncated',sum(x['truncated'] for x in batches),'loadMs',round(loaded,2),'batchMs',round(sum(x['wallMs'] for x in batches),2))
