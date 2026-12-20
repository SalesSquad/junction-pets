"""Offline exact-source section-candidate benchmark; not the serving index.

Arguments: scratch root containing model/, questions, and the three pinned Git
fetches; path of the original local-e5-discovery.py; shard number (0..3).
Input questions are independent of labels. Output contains advisory candidate
keys, cosine scores, and decoded character ranges; never answer assertions.
"""
import sys,json,time,subprocess,re,hashlib
from types import SimpleNamespace
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[2]).parent))
import importlib.util
spec=importlib.util.spec_from_file_location('owner_e5',sys.argv[2]);e=importlib.util.module_from_spec(spec);spec.loader.exec_module(e)
np,ort,Tokenizer,need=e.np,e.ort,e.Tokenizer,e.need
root=Path(sys.argv[1]);shard=int(sys.argv[3]);a=SimpleNamespace(model_dir=root/'model')
e.verify(a.model_dir)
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
def shortid(row): return hashlib.sha256(json.dumps(row,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()[:16]
exts=set('.md .py .rs .mjs .json .jsonl .js .tsx .ts .sh .yaml .yml .toml .txt'.split())
queries=[{'id':i,'text':q} for i,q in enumerate(json.loads((root/'questions').read_text()))]
q=embed(queries,'text','query: ')
assert all(q[i] is not None for i in range(len(queries)))
Q=np.stack([q[i] for i in range(len(queries))])
docs=[];seen=set();count=0;bad=0;elapsed=time.monotonic()
def windows(raw):
 text=raw.decode('utf-8','replace')
 if not text.strip():return []
 heads=[m.start() for m in re.finditer(r'(?m)^(?:#{1,6}\s+|(?:pub\s+)?(?:async\s+)?(?:fn|def|function|class|struct|interface|enum)\s+)',text)]
 starts=sorted({0,*heads,*range(0,len(text),800)})
 # A deterministic bounded sample across the file, with offsets in decoded Unicode characters.
 # Prefer headings near evenly spaced anchors without jumping over a full window.
 if len(starts)>4:
  anchors=[round(i*(len(text)-1)/4) for i in range(4)]
  starts=sorted({min(starts,key=lambda x:(abs(x-a),x not in heads,x)) for a in anchors})
 return [(s,min(s+960,len(text)),text[s:s+960]) for s in starts if text[s:s+960].strip()]
for repo in ('agents','marketing-os','Taskupankki-Notes'):
 path=root/repo
 tree=subprocess.check_output(['git','-C',str(path),'ls-tree','-r','-l','-z','FETCH_HEAD']).split(b'\0')
 with subprocess.Popen(['git','-C',str(path),'cat-file','--batch'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as p:
  for entry in tree:
   if not entry: continue
   meta,name=entry.split(b'\t',1);mode,kind,blob,size=meta.split()
   filename=name.decode('utf-8','replace')
   if mode not in (b'100644',b'100755') or kind!=b'blob' or int(size)>262144 or Path(filename).suffix.lower() not in exts: continue
   if int(hashlib.sha256((repo+'\0'+filename).encode()).hexdigest()[:8],16)%4!=shard: continue
   p.stdin.write(blob+b'\n');p.stdin.flush()
   h=p.stdout.readline().split();raw=p.stdout.read(int(h[2]));p.stdout.read(1)
   title=' '.join(re.split(r'[/_.-]+',re.sub(r'([a-z])([A-Z])',r'\1 \2', filename))[-8:])
   source=shortid([repo,filename,blob.decode()]);assert source not in seen;seen.add(source)
   for lo,hi,txt in windows(raw):
    docs.append({'id':source+':'+str(lo)+':'+str(hi),'text':title+'\n'+txt})
  p.stdin.close()
print('sources_read='+str(len(seen))+' windows='+str(len(docs)),flush=True);assert len(seen)>0
ranked=[[] for _ in queries]
for offset in range(0,len(docs),256):
 batch=docs[offset:offset+256]
 v=embed(batch,'text','passage: ')
 usable=[d['id'] for d in batch if v[d['id']] is not None]
 bad+=len(batch)-len(usable)
 if usable:
  S=Q@np.stack([v[k] for k in usable]).T
  for i,scores in enumerate(S):
   merged=sorted(ranked[i]+[(-float(s),key) for s,key in zip(scores,usable)],key=lambda t:(t[0],t[1]))
   keys=dict()
   for pair in merged:
    keys.setdefault(pair[1].split(':')[0],pair)
   ranked[i]=list(keys.values())[:20]
 if (offset//256)%8==0:print(f'embedded={offset+len(batch)} elapsed={time.monotonic()-elapsed:.1f}',flush=True)
e.verify(a.model_dir)
print(json.dumps({'shard':shard,'documents':len(seen),'windows':len(docs),'unavailable':bad,'trials':ranked,'modelRevision':e.REV,'projection':'up to four heading/line-window starts sampled across whole decoded source; 960 characters; one max cosine per file'},separators=(',',':')),flush=True)
