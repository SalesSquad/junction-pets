import urllib.request,hashlib,json,gzip,collections,io
base='https://huggingface.co/datasets/miracl/nomiracl/resolve/ecd08778d0426a5ca28ac99763b0c9ddc2c78e68/data/finnish/'
files={
'qrels/dev.non_relevant.tsv':('899e2c20e88404714ee8f9f0f4a580a6a762f23c',20444),
'qrels/dev.relevant.tsv':('642313c836b4916071475444f6bb9f4dceae138e',226188),
'qrels/test.non_relevant.tsv':('213ec444f839718e25edada1c849027ddf296d02',25626),
'qrels/test.relevant.tsv':('31c4df41e53bbecbf480a83f8affc84812540e3d',164281),
'topics/dev.non_relevant.tsv':('c9a13ae5dbba8aafd41babf52d8f29745b1862d6',4552),
'topics/dev.relevant.tsv':('4803ebeccc2bcea9c65a760372e306f514a1213f',58112),
'topics/test.non_relevant.tsv':('a165fd02da84610845d8e89e11c2bee5cada12c3',5745),
'topics/test.relevant.tsv':('9fb12aa426963f8d1948f91d2f2ede4d508eaf6c',33471)}
digests={}
def get(path,size):
 with urllib.request.urlopen(base+path,timeout=30) as r:b=r.read(size+1)
 if len(b)!=size:raise ValueError('source length mismatch')
 digests[path]=hashlib.sha256(b).hexdigest()
 return b
raw=get('corpus.jsonl.gz',5575135)
if digests['corpus.jsonl.gz']!='d827b897b79a4ec9dd1a90a041d4814da1134bee6a1caf229aafa8c8cfcd2f8c':raise ValueError('corpus LFS digest')
docs=set();families=set();seen={};identical_duplicates=0; doc_text={}
with gzip.GzipFile(fileobj=io.BytesIO(raw)) as g:
 for line in g:
  d=json.loads(line)
  if not isinstance(d,dict) or not all(isinstance(d.get(k),str) and d[k] for k in ('docid','title','text')):raise ValueError('document shape')
  if d['docid'] in seen:
   if seen[d['docid']]!=hashlib.sha256(line).hexdigest():raise ValueError('conflicting duplicate')
   identical_duplicates+=1;continue
  seen[d['docid']]=hashlib.sha256(line).hexdigest()
  docs.add(d['docid']);families.add(d['docid'].split('#')[0]);doc_text[d['docid']]=d['title']+' '+d['text']
data={}
for path,(oid,size) in files.items():
 b=get(path,size)
 if hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()!=oid:raise ValueError('blob digest')
 data[path]=b.decode('utf-8').splitlines()
summ={}; qfam={}; queries={}; datasets={}
for split in ('dev','test'):
 for subset in ('non_relevant','relevant'):
  k=split+'.'+subset+'.tsv'; qr={}; topics={}
  for line in data['topics/'+k]:
   q,t=line.split('\t',1)
   if q in topics or not t.strip():raise ValueError('topic duplicate/empty')
   topics[q]=t
  for line in data['qrels/'+k]:
   q,_,d,r=line.split();r=int(r)
   if d not in docs or r not in (0,1) or d in qr.setdefault(q,{}):raise ValueError('qrel missing/invalid/duplicate')
   qr[q][d]=r
  if set(qr)!=set(topics):raise ValueError('topic/qrel coverage')
  if any(bool(sum(ds.values()))!=(subset=='relevant') for ds in qr.values()):raise ValueError('subset/label mismatch')
  datasets[k]=(topics,qr);queries[k]=set(qr);qfam[k]={q:{d.split('#')[0] for d in ds} for q,ds in qr.items()}
  summ[k]={'queries':len(qr),'judgments':sum(len(ds) for ds in qr.values()),'positive':sum(sum(ds.values()) for ds in qr.values()),'multi_positive_queries':sum(sum(ds.values())>1 for ds in qr.values()),'article_families':len(set().union(*qfam[k].values()))}
dev=set().union(*(set().union(*v.values()) for k,v in qfam.items() if k.startswith('dev.')))
test=set().union(*(set().union(*v.values()) for k,v in qfam.items() if k.startswith('test.')))
overlap=dev&test
test_disjoint={k:sum(not bool(f&dev) for f in v.values()) for k,v in qfam.items() if k.startswith('test.')}
print(json.dumps({'source_revision':'ecd08778d0426a5ca28ac99763b0c9ddc2c78e68','corpus_identical_duplicate_rows':identical_duplicates,'corpus_docs':len(docs),'corpus_article_families':len(families),'counts':summ,'dev_test_article_overlap':len(overlap),'test_queries_all_candidate_families_disjoint':test_disjoint,'dev_test_id_overlap':len(set().union(*(v for k,v in queries.items() if k.startswith('dev.')))&set().union(*(v for k,v in queries.items() if k.startswith('test.')))),'sha256':digests,'raw_data_persisted':False,'training_admission':False,'evaluation_role':'external reader integrity only; not source-owner portfolio labels or heldout guarantee'},sort_keys=True))
# Fixed, no-fit shortlist scoring. All labels below are used only for evaluation.
import re,math
tok=lambda s: re.findall(r'\w+',s.casefold(),flags=re.UNICODE)
def grams(s):
 return collections.Counter(g for w in tok(s) for n in (2,3,4) for j in range(len(' '+w+' ')-n+1) for g in [(' '+w+' ')[j:j+n]])
def scores(query,texts):
 # Existing V3 BM25 k1=1.2 b=.75; port to stdlib for same candidate pool.
 wc=[collections.Counter(tok(x)) for x in texts];df=collections.Counter(w for c in wc for w in c);n=len(wc);av=max(sum(sum(c.values()) for c in wc)/n,1)
 bm=[sum(math.log1p((n-df[w]+.5)/(df[w]+.5))*2.2*c[w]/(c[w]+1.2*(.25+.75*sum(c.values())/av)) for w in sorted(set(tok(query))) if df[w] and c[w]) for c in wc]
 gc=[grams(x) for x in texts];gdf=collections.Counter(g for c in gc for g in c);q=grams(query)
 def vec(c):return {g:(1+math.log(k))*(math.log((1+n)/(1+gdf[g]))+1) for g,k in c.items() if g in gdf}
 a=vec(q);an=math.sqrt(sum(x*x for x in a.values()))
 ch=[]
 for c in gc:
  b=vec(c);bn=math.sqrt(sum(x*x for x in b.values()));ch.append(sum(v*b.get(g,0) for g,v in a.items())/(an*bn) if an and bn else 0.0)
 # Worst-case rank for ties, except RRF preserves competition ranks and is evaluated conservatively.
 rank=lambda ar,i:1+sum(v>ar[i] for v in ar)
 rr=[.5/(60+rank(bm,i))+.5/(60+rank(ch,i)) for i in range(n)]
 return {'bm25':bm,'char':ch,'fixed_rrf':rr}
m={a:collections.Counter() for a in ('bm25','char','fixed_rrf')}
for subset in ('non_relevant','relevant'):
 k='test.'+subset+'.tsv'; topics,qr=datasets[k]
 for q in sorted(qr):
  if qfam[k][q]&dev:continue
  ids=sorted(qr[q]); rel=[i for i,d in enumerate(ids) if qr[q][d]]; all_scores=scores(topics[q],[doc_text[d] for d in ids])
  # Fixed diagnostic acceptance thresholds, no calibration: any BM25 token hit;
  # char >=.15; RRF accepts only if both channel thresholds passed.
  accepts={'bm25':max(all_scores['bm25'])>0,'char':max(all_scores['char'])>=.15,'fixed_rrf':max(all_scores['bm25'])>0 and max(all_scores['char'])>=.15}
  for a,ar in all_scores.items():
   c=m[a];c['query_count']+=1;c['accept_count']+=accepts[a]
   if rel:
    c['positive_sets']+=1;c['miss_or_abstain_positive_set']+=not accepts[a]
    best=min(sum(v>=ar[i] for v in ar) for i in rel);c['hit1']+=best<=1;c['hit3']+=best<=3;c['mrr_sum']+=1/best
    c['multi_positive_sets']+=len(rel)>1
   else:
    c['negative_sets']+=1;c['false_accept_negative_set']+=accepts[a]
print(json.dumps({'protocol':'NoMIRACL original source-family-disjoint test, labeled shortlist diagnostic; no fitting, no heldout tuning','methods':m,'thresholds':{'bm25':'max>0','char':'max>=0.15','fixed_rrf':'both'},'tie_rule':'conservative worst rank of best positive','graph_applicable':False,'e5_inference':False,'training':False,'scope':'external human qrel shortlist only, not private portfolio or full corpus search'},sort_keys=True))
