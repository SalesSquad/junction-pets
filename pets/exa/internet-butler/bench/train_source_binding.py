#!/usr/bin/env python3
"""Actual warm-start versus scratch diagnostic over pinned Git metadata."""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS','VECLIB_MAXIMUM_THREADS'):
    os.environ[key]='1'
import argparse, contextlib, hashlib, json, multiprocessing as mp, sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'gpu'))
import typed_encoder as enc
from source_binding_cohort import make_rows,digest,UNKNOWN
from source_binding_index import SourceBindingIndex


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def assess(p,data):
    z=enc.score_all(p,data); m=enc.metrics(z,data)
    result={'cases':len(data['rows']),'correct':0,'known_correct':0,'known_cases':0,
            'unsupported_claims':0,'unknown_cases':0,'unknown_correct':0,'ties':0,'nll':m['nll']}
    for i,r in enumerate(data['rows']):
        a,b=data['offsets'][i:i+2];s=z[a:b];tops=np.flatnonzero(s==s.max())
        pick=int(tops[0]) if len(tops)==1 else None
        hit=pick in r['gold']
        result['correct']+=int(hit);result['ties']+=int(pick is None)
        if r['kind']=='known':
            result['known_cases']+=1;result['known_correct']+=int(hit)
        else:
            result['unknown_cases']+=1;result['unknown_correct']+=int(hit)
            result['unsupported_claims']+=int(pick is not None and pick!=r['unknown'])
    return result

def arm(args):
    mode,seed,tr,dev,initial=args
    with open(os.devnull,'w') as f,contextlib.redirect_stdout(f):
        p,h=enc.fit(tr,dev,epochs=3,batch=64,seed=seed,initial=initial)
    return dict(mode=mode,seed=seed,updates=h[-1]['steps'],dev_nll=enc.metrics(enc.score_all(p,dev),dev)['nll'],pid=os.getpid()),p

def main():
    ap=argparse.ArgumentParser()
    for k in ('source','source-sha','package','warm-sha','scratch-sha','out'): ap.add_argument('--'+k,required=True)
    a=ap.parse_args();t=time.monotonic()
    pins={'warm':a.warm_sha,'scratch':a.scratch_sha}
    if sha(a.source)!=a.source_sha: raise ValueError('snapshot pin mismatch')
    source=json.loads(Path(a.source).read_bytes())
    if source['schema']!='butler.git-root-provenance/v1':raise ValueError('source schema')
    rows,excluded=make_rows(source['records'])
    data={s:enc.pack(r) for s,r in rows.items()}
    models={}
    for mode,pin in pins.items():
        path=Path(a.package)/(mode+'.json')
        if sha(path)!=pin:raise ValueError('prior model pin mismatch')
        models[mode],_=enc.load_model(path)
    tasks=[(mode,20261205+i,data['train'],data['dev'],models[mode] if mode!='fresh' else None)
           for mode in ('warm','scratch','fresh') for i in range(4)]
    with mp.Pool(4) as pool:runs=pool.map(arm,tasks)
    result={'schema':'butler.source-binding-canary/v1','productionEligible':False,
            'source_sha256':a.source_sha,'cohort_sha256':digest(rows),'prior_model_sha256':pins,
            'excluded_cross_split_blobs':excluded,'rows':{k:len(v) for k,v in rows.items()},
            'repositories':{k:len({r['repo'] for r in v}) for k,v in rows.items()},
            'families':{k:sorted({r['group'] for r in v}) for k,v in rows.items()},
            'trials':len(runs),'updates':sum(r[0]['updates'] for r in runs),
            'worker_pids':len({r[0]['pid'] for r in runs}),'trials_dev':[r[0] for r in runs],
            'metrics':{},'scope':'Actual authenticated Git root metadata; constructed tuple questions/labels. Groups are disjoint for this fit, not lifetime model history. No source body, provider run or production claim.'}
    out=Path(a.out);out.mkdir(mode=0o700,exist_ok=False)
    for mode,p in models.items():result['metrics']['prior_'+mode]=assess(p,data['test'])
    for mode in ('warm','scratch','fresh'):
        r,p=min((r for r in runs if r[0]['mode']==mode),key=lambda r:(r[0]['dev_nll'],r[0]['seed']))
        model=out/(mode+'.json')
        enc.save_model(model,p,{'experiment':'source-binding-canary','datasetSha256':result['cohort_sha256'],'seed':r['seed']})
        q,_=enc.load_model(model)
        if not np.array_equal(enc.score_all(p,data['test']),enc.score_all(q,data['test'])):raise ValueError('checkpoint replay mismatch')
        result['metrics']['fit_'+mode]={**assess(q,data['test']),'checkpoint_sha256':sha(model),'selected_seed':r['seed']}
    # Independently check the exact tuple label against the actual source metadata;
    # the deterministic lookup is a structural reference, not a trained model.
    index=SourceBindingIndex(a.source,a.source_sha)
    correct=0
    for r in rows['test']:
        answer=index.lookup(r['repo'],r['revision'],r['path']).get('blob',UNKNOWN)
        correct+=int(r['options'][r['gold'][0]]==answer)
    result['exact_tuple_reference']={'correct':correct,'cases':len(rows['test'])}
    result['elapsed_sec']=time.monotonic()-t
    (out/'receipt.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k!='trials_dev'},sort_keys=True),flush=True)

if __name__=='__main__':main()
