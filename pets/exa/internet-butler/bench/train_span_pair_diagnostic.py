"""Diagnostic pairwise ContractNLI span relevance using the existing Butler encoder.
Train/dev only from the pinned public archive; no original test data loaded.
The annotations identify marked spans, not exhaustively irrelevant negatives.
"""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS','VECLIB_MAXIMUM_THREADS'):
    os.environ[key]='1'
import argparse, contextlib, hashlib, json, multiprocessing as mp, random, sys, time, zipfile
from pathlib import Path
from collections import defaultdict
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from scipy.special import softmax
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'gpu'))
import typed_encoder as enc
from train_contractnli import ARCHIVE, retrieve_data, train_retrievers, annotations
INITIAL='a34f1fd47b0032af3e09902e7a2cf7d91f3dcc26ee2074bd59aad7a5b2285dba'
REV='6568c7e6c8db837d94becc6e72f028c68719453a'
ENCODER='79881214fb1c24b8fbad44df1aedb9c228e42c68'
SEED=20261205

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def load_train_dev(path):
    if sha(path)!=ARCHIVE: raise ValueError('archive digest mismatch')
    with zipfile.ZipFile(path) as z:
        docs={k:json.loads(z.read('contract-nli/'+k+'.json')) for k in ('train','dev')}
        license_hashes={k:hashlib.sha256(z.read('contract-nli/'+k)).hexdigest() for k in ('LICENSE','TERMS')}
    labels=docs['train']['labels']
    if docs['dev']['labels']!=labels: raise ValueError('label mismatch')
    all_docs=[(k,d) for k,x in docs.items() for d in x['documents']]
    vec=TfidfVectorizer(analyzer='char',ngram_range=(4,4),min_df=2,max_features=40000,dtype=np.float32)
    X=vec.fit_transform([d['text'] for _,d in all_docs]); sim=(X@X.T).toarray()
    parents=list(range(len(all_docs)))
    def find(i):
        while parents[i]!=i:
            parents[i]=parents[parents[i]];i=parents[i]
        return i
    for i,j in zip(*np.where(np.triu(sim>=.90,1))):
        parents[find(int(i))]=find(int(j))
    out={'train':[],'dev':[]}; used={}; excluded=0
    for i,(k,d) in enumerate(all_docs):
        cluster=find(i)
        if cluster in used and used[cluster]!=k: excluded+=1;continue
        used[cluster]=k
        d=dict(d); d['_cluster']=str(cluster);d['_spans']=[d['text'][a:b] for a,b in d['spans']]
        if d['_spans']:out[k].append(d)
    groups=sorted({d['_cluster'] for d in out['dev']});random.Random(SEED).shuffle(groups)
    cal=set(groups[::2]);out['cal']=[d for d in out['dev'] if d['_cluster'] in cal];out['dev']=[d for d in out['dev'] if d['_cluster'] not in cal]
    assert len({d['_cluster'] for d in out['train']}&{d['_cluster'] for d in out['dev']+out['cal']})==0
    assert len({d['_cluster'] for d in out['dev']}&{d['_cluster'] for d in out['cal']})==0
    return out,labels,{'archiveSha256':ARCHIVE,'licenseFilesSha256':license_hashes,'excludedCrossSplitDocuments':excluded,'documents':{k:len(v) for k,v in out.items()},'clusters':{k:len({d['_cluster'] for d in v}) for k,v in out.items()}}

def pair_rows(docs,labels,mode,seed,cap,rankers):
    rng=np.random.default_rng(seed); rows=[]; baselines=[]
    for d in docs:
        for k,ann in annotations(d).items():
            if k not in labels or k not in d['_bm']:continue
            spans=d['_spans']; pos=sorted(set(ann['spans']))
            valid={i for i,s in enumerate(spans) if isinstance(s,str) and 1<=len(s.strip())<=6000}
            pos=[i for i in pos if i in valid]
            # Exclude exact duplicate positive text from negatives.
            positive_text={spans[i].strip() for i in pos}
            neg=[int(i) for i in np.argsort(-d['_bm'][k],kind='stable') if i in valid and i not in pos and spans[i].strip() not in positive_text]
            if not pos or not neg:continue
            # One randomly selected annotated span per hypothesis per document.
            p=int(rng.choice(pos)); n=neg[0] if mode=='hard' else int(rng.choice(neg))
            ids=[p,n];rng.shuffle(ids)
            q='Which passage is annotated evidence for this statement?'
            row={'source':labels[k]['hypothesis'],'question':q,'options':[spans[i].strip() for i in ids],'gold':[ids.index(p)],'cluster':d['_cluster'],'hypothesis':k}
            lex=[float(d['_bm'][k][i]) for i in ids]
            learned=rankers[k].decision_function(d['_X'][ids]).tolist() if k in rankers else lex
            rows.append(row);baselines.append((lex,learned))
    order=rng.permutation(len(rows))[:cap]
    return [rows[i] for i in order], [baselines[i] for i in order]

def evaluate(scores,packed):
    s=np.asarray(scores).reshape(-1,2);g=np.array([r['gold'][0] for r in packed['rows']])
    hit=np.where(s[:,0]==s[:,1],.5,(s.argmax(1)==g).astype(float))
    return {'pairs':len(g),'accuracy':float(hit.mean()),'ties':int((s[:,0]==s[:,1]).sum())},hit

def paired(a,b,rows):
    groups=defaultdict(list)
    for i,r in enumerate(rows):groups[r['cluster']].append(float(a[i]-b[i]))
    means=np.array([np.mean(v) for v in groups.values()])
    rng=np.random.default_rng(SEED);boot=means[rng.integers(0,len(means),(2000,len(means)))].mean(1)
    return {'groups':len(means),'groupWeightedDelta':float(means.mean()),'bootstrap95':[float(np.quantile(boot,.025)),float(np.quantile(boot,.975))]}

def train(args):
    mode,seed,tr,dev,initial=args
    with open(os.devnull,'w') as f,contextlib.redirect_stdout(f):
        p,h=enc.fit(tr,dev,epochs=2,seed=seed,initial=initial if mode=='warm' else None)
    return {'mode':mode,'seed':seed,'dev':enc.metrics(enc.score_all(p,dev),dev),'updates':h[-1]['steps'],'pid':os.getpid()},p

def main():
    a=argparse.ArgumentParser();a.add_argument('--archive',type=Path,required=True);a.add_argument('--initial',type=Path,required=True);a.add_argument('--out',type=Path,required=True);v=a.parse_args()
    start=time.monotonic()
    if sha(v.initial)!=INITIAL:raise ValueError('initial digest mismatch')
    p0,_=enc.load_model(v.initial)
    docs,labels,provenance=load_train_dev(v.archive)
    retrieve_data(docs,labels)
    rankers=train_retrievers(docs['train'],labels,SEED)
    # Training labels are annotations only, not prior provider-generated labels.
    tr,_=pair_rows(docs['train'],labels,'hard',101,1600,rankers)
    dev,devbase=pair_rows(docs['dev'],labels,'hard',102,400,rankers)
    cal,calbase=pair_rows(docs['cal'],labels,'hard',103,400,rankers)
    if min(len(tr),len(dev),len(cal))<100:raise ValueError('insufficient diagnostic pairs')
    data={k:enc.pack(rows) for k,rows in [('train',tr),('dev',dev),('cal',cal)]}
    arms=[(mode,seed,data['train'],data['dev'],p0) for mode in ('scratch','warm') for seed in (SEED,SEED+1)]
    with mp.Pool(4) as pool:results=pool.map(train,arms,chunksize=1)
    selected={mode:min((x for x in results if x[0]['mode']==mode),key=lambda x:(x[0]['dev']['nll'],x[0]['seed'])) for mode in ('scratch','warm')}
    raw={'tfidf':np.array([x[0] for x in calbase]).ravel(),'learned_retriever':np.array([x[1] for x in calbase]).ravel(),'incumbent':enc.score_all(p0,data['cal'])}
    for mode,(run,p) in selected.items():raw[mode]=enc.score_all(p,data['cal'])
    metric={};hits={}
    for mode,s in raw.items():metric[mode],hits[mode]=evaluate(s,data['cal'])
    v.out.mkdir(parents=True,exist_ok=False)
    checkpoints={}
    for mode,(run,p) in selected.items():
        path=v.out/(mode+'.json');enc.save_model(path,p,{'experiment':'contractnli-span-pair-diagnostic','seed':run['seed'],'advisoryOnly':True,'calibration':{'threshold':1.01}})
        loaded,_=enc.load_model(path);np.testing.assert_array_equal(enc.score_all(loaded,data['cal']),raw[mode]);checkpoints[mode]=sha(path)
    report={'schema':'butler.contractnli-span-pair-diagnostic/v1','sourceRevision':REV,'encoderBlob':ENCODER,'initialSha256':INITIAL,'dataset':provenance,'labels':'human annotated ContractNLI evidence spans; unmarked same-document hard negatives, not exhaustive relevance labels','testLoaded':False,'productionEligible':False,'rows':{k:len(v['rows']) for k,v in data.items()},'rowDigests':{k:hashlib.sha256(json.dumps(v['rows'],sort_keys=True).encode()).hexdigest() for k,v in data.items()},'rankers':len(rankers),'runs':[r for r,p in results],'selected':{k:v[0] for k,v in selected.items()},'calDiagnostic':metric,'pairedVsLearned':{k:paired(hits[k],hits['learned_retriever'],cal) for k in ('scratch','warm')},'checkpointSha256':checkpoints,'elapsedSeconds':time.monotonic()-start,'limitations':['Official test not loaded; development/calibration documents were previously used in incumbent model development. Not an independent new test.','Known 17 hypotheses, one sampled marked span and strongest lexical unmarked negative per document/hypothesis; not full-document ranking or legal entailment.','Existing retriever trained on same original train documents; no paid or live provider inference. No promotion.']}
    (v.out/'receipt.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2),flush=True)
if __name__=='__main__':main()
