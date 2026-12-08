#!/usr/bin/env python3
"""Optional offline E5 INT8 scoped discovery: never evidence or support."""
import os
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TOKENIZERS_PARALLELISM='false',OPENBLAS_NUM_THREADS='1')
import argparse,sys,json,hashlib
from pathlib import Path
import numpy as np,onnxruntime as ort
from tokenizers import Tokenizer
REV='614241f622f53c4eeff9890bdc4f31cfecc418b3'
PINS={'model.onnx':'dd476dd0c2514e9b9be83aeb3853fac0763e0bdf4a71645407587d77c48a2d88','tokenizer.json':'0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'}
def need(x,m):
 if not x:raise ValueError(m)
def sha(b):return hashlib.sha256(b).hexdigest()
def verify(p):
 for name,pin in PINS.items():
  with (p/name).open('rb') as f:need(hashlib.file_digest(f,'sha256').hexdigest()==pin,'model pin')
def unique(items):
 d={}
 for k,v in items:
  need(k not in d,'duplicate key');d[k]=v
 return d
def main():
 p=argparse.ArgumentParser();p.add_argument('--model-dir',type=Path,required=True);p.add_argument('--input-sha256',required=True);p.add_argument('--chunked',action='store_true');a=p.parse_args()
 raw=sys.stdin.buffer.read(1024*1024+1);need(len(raw)<=1024*1024 and sha(raw)==a.input_sha256,'input digest')
 data=json.loads(raw.decode('utf-8'),object_pairs_hook=unique)
 need(set(data)=={'schema','documents','queries'} and data['schema']==('butler.scoped-discovery-input/v2' if a.chunked else 'butler.scoped-discovery-input/v1'),'input schema')
 docs=data['documents'];qs=data['queries'];need(1<=len(docs)<=8 and 1<=len(qs)<=16 and len({d['id'] for d in docs})==len(docs) and len({q['id'] for q in qs})==len(qs),'bounded document/query count')
 need(all(set(d)==({'id','text','sourceSpan'} if a.chunked else {'id','text'}) and isinstance(d['text'],str) and 0<len(d['text'].encode())<=24000 for d in docs),'document input')
 if a.chunked:
  for d in docs:
   span=d['sourceSpan'];raw=d['text'].encode()
   need(set(span)=={'start','end','sha256'} and type(span['start']) is int and type(span['end']) is int and span['start']>=0 and span['end']-span['start']==len(raw) and span['sha256']==sha(raw),'source span')
 ids={d['id'] for d in docs}
 need(all(set(q)=={'id','query','language','sourceIds'} and q['language'] in ('en','fi') and isinstance(q['query'],str) and 0<len(q['query'])<=512 and 1<=len(q['sourceIds'])<=8 and len(set(q['sourceIds']))==len(q['sourceIds']) and set(q['sourceIds'])<=ids for q in qs),'query input')
 verify(a.model_dir)
 tok=Tokenizer.from_file(str(a.model_dir/'tokenizer.json'));need(tok.token_to_id('<pad>')==1,'pad identity')
 opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
 sess=ort.InferenceSession(str(a.model_dir/'model.onnx'),sess_options=opts,providers=['CPUExecutionProvider'])
 names=[v.name for v in sess.get_inputs()];need(set(names)<={'input_ids','attention_mask','token_type_ids'},'model inputs')
 def embed(rows,key,prefix):
  texts=[prefix+r[key] for r in rows];tok.no_padding();tok.no_truncation()
  lengths=[len(r.ids) for r in tok.encode_batch(texts)];out={}
  tok.enable_truncation(max_length=512);tok.enable_padding(pad_id=1,pad_token='<pad>')
  for i in range(0,len(rows),8):
   enc=tok.encode_batch(texts[i:i+8]);ii=np.array([x.ids for x in enc],np.int64)
   am=np.array([x.attention_mask for x in enc],np.int64);tt=np.array([x.type_ids for x in enc],np.int64)
   inp={'input_ids':ii,'attention_mask':am,'token_type_ids':tt}
   hidden=sess.run(None,{n:inp[n] for n in names})[0]
   need(hidden.ndim==3 and hidden.shape[:2]==am.shape and hidden.shape[2]==384,'embedding shape')
   pooled=(hidden*am[:,:,None]).sum(1)/np.maximum(am.sum(1)[:,None],1)
   for j,row in enumerate(rows[i:i+8]):
    norm=np.linalg.norm(pooled[j]);v=None if lengths[i+j]>512 or not np.isfinite(pooled[j]).all() or norm<=1e-12 else pooled[j]/norm
    out[row['id']]=v
  return out
 if not a.chunked:
  dv=embed(docs,'text','passage: ');qv=embed(qs,'query','query: ');rows=[]
  for q in qs:
   v=qv[q['id']]
   if v is None: ranked=[];bad=list(q['sourceIds'])
   else:
    ranked=[d for d in q['sourceIds'] if dv[d] is not None]
    ranked.sort(key=lambda d:(-float(v@dv[d]),d))
    bad=[d for d in q['sourceIds'] if dv[d] is None]
   rows.append({'id':q['id'],'rankedSourceIds':ranked,'unavailableSourceIds':bad,'queryUnavailable':v is None})
  result={'schema':'butler.scoped-e5-discovery/v1','inputSha256':a.input_sha256,'modelRevision':REV,'modelPins':PINS,'rows':rows}
 else:
  # No hidden truncation. Fixed overlapping content-token windows, exact
  # source UTF8 byte provenance and complete original-token coverage.
  policy={'contentTokens':384,'overlapTokens':64,'maxWindowsPerSource':32,'maxModelTokens':512,'aggregation':'max-cosine-per-source'}
  tok.no_padding();tok.no_truncation()
  docmeta={};window_inputs=[];per_doc={}
  for d in docs:
   t=d['text'];enc=tok.encode(t,add_special_tokens=False);n=len(enc.ids);offs=enc.offsets
   meta={'id':d['id'],'sourceTokenCount':n,'windows':[],'unavailableReason':None}
   docmeta[d['id']]=meta
   if not n:meta['unavailableReason']='empty-tokenization';continue
   if len(offs)!=n or any(not (0<=x<y<=len(t)) for x,y in offs) or any(offs[i][0]<offs[i-1][0] for i in range(1,n)):
    meta['unavailableReason']='token-offset-invalid';continue
   starts=list(range(0,n,policy['contentTokens']-policy['overlapTokens']))
   # Last start already covered by previous window is unnecessary.
   starts=[i for i in starts if i==0 or i+policy['overlapTokens']<n]
   if len(starts)>policy['maxWindowsPerSource']:
    meta['unavailableReason']='window-limit';continue
   planned=[];inputs=[];prev=None;base=d['sourceSpan']['start']
   for i in starts:
    j=min(i+policy['contentTokens'],n);lo=0 if i==0 else offs[i][0]
    hi=len(t) if j==n else max(y for _,y in offs[i:j])
    if lo>=hi:
     meta['unavailableReason']='token-offset-invalid';break
    text=t[lo:hi];raw=text.encode();start=base+len(t[:lo].encode());end=start+len(raw)
    count=len(tok.encode('passage: '+text).ids)
    if count>policy['maxModelTokens'] or count<1:
     meta['unavailableReason']='window-token-limit';break
    if prev is not None and not(start<=prev['end'] and end>prev['end'] and i==prev['tokenEnd']-policy['overlapTokens']):
     meta['unavailableReason']='token-offset-invalid';break
    w={'index':len(planned),'start':start,'end':end,'sha256':sha(raw),'tokenStart':i,'tokenEnd':j,'modelTokenCount':count}
    planned.append(w);inputs.append({'id':d['id']+'#'+str(w['index']),'text':text});prev=w
   if meta['unavailableReason'] is not None:continue
   if not planned or planned[0]['start']!=base or planned[-1]['end']!=d['sourceSpan']['end'] or planned[-1]['tokenEnd']!=n:
    meta['unavailableReason']='token-offset-invalid';continue
   meta['windows']=planned;per_doc[d['id']]=[x['id'] for x in inputs];window_inputs.extend(inputs)
  wv=embed(window_inputs,'text','passage: ') if window_inputs else {};qv=embed(qs,'query','query: ')
  for d in docs:
   keys=per_doc.get(d['id'],[])
   if keys and any(wv[k] is None for k in keys):
    docmeta[d['id']]['unavailableReason']='embedding-invalid';docmeta[d['id']]['windows']=[];per_doc.pop(d['id'])
  rows=[]
  for q in qs:
   v=qv[q['id']];scores=[];bad=[]
   if v is None:bad=list(q['sourceIds'])
   else:
    for id in q['sourceIds']:
     keys=per_doc.get(id)
     if not keys:bad.append(id);continue
     scored=[(float(v@wv[key]),i) for i,key in enumerate(keys)]
     best=max(scored,key=lambda x:(x[0],-x[1]))
     scores.append((best[0],id,best[1]))
   scores.sort(key=lambda x:(-x[0],x[1]))
   rows.append({'id':q['id'],'rankedSourceIds':[x[1] for x in scores],'unavailableSourceIds':bad,'queryUnavailable':v is None,'winningWindows':[{'sourceId':x[1],'windowIndex':x[2]} for x in scores]})
  result={'schema':'butler.scoped-e5-discovery/v2','inputSha256':a.input_sha256,'modelRevision':REV,'modelPins':PINS,'windowPolicy':policy,'documents':[docmeta[d['id']] for d in docs],'rows':rows}
 verify(a.model_dir)
 print(json.dumps(result,sort_keys=True,separators=(',',':'),allow_nan=False))
if __name__=='__main__':main()
