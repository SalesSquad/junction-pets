"""Synthetic engineering evidence classification using the existing Butler encoder.
No external calls, real repo contents, or production decision authority.
"""
import argparse
import hashlib
import json
from pathlib import Path
import random
import re
import sys
import time
import numpy as np
from scipy.optimize import minimize
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
import typed_encoder as enc

# Frozen before training: disjoint fictional families and wording by split.
FAMILIES={
    'train': ('cedar','orchid','pine','maple','birch','willow'),
    'dev': ('elm','beech'),
    'test': ('larch','aspen','alder'),
}
TEMPLATES={
    'train': ('Repository {repo}. Target revision {rev}. Check revision {checked}. Test result: {result}.',
              'For {repo}, expected head {rev}; observed test head {checked}; execution {result}.'),
    'dev': ('Evidence for {repo}: desired SHA {rev}, tested SHA {checked}, outcome {result}.',),
    'test': ('Work item {repo} is pinned to {rev}. The verifier reports {result} against {checked}.',),
}
OUTCOMES=('passed','failed','not run')
LABELS=('matching revision passed','matching revision failed','execution not observed','different revision')

def cases(split,n,seed):
    rng=random.Random(seed); out=[]
    for i in range(n):
        repo=f'{split}-{rng.choice(FAMILIES[split])}-{i:05d}'
        revision=f'{rng.randrange(16**8):08x}'
        other=revision
        while other==revision: other=f'{rng.randrange(16**8):08x}'
        # Equal fixed label counts (not derived from option text or placement).
        target=i%4
        checked=other if target==3 else revision
        result=OUTCOMES[target] if target<3 else rng.choice(OUTCOMES[:2])
        source=rng.choice(TEMPLATES[split]).format(repo=repo,rev=revision,checked=checked,result=result)
        opts=list(LABELS);rng.shuffle(opts)
        out.append({'source':source,'question':'Which evidence status is supported?',
                    'options':opts,'gold':[opts.index(LABELS[target])],
                    'kind':'quality','cluster':repo,'unknown':opts.index(LABELS[2])})
    rng.shuffle(out);return out

def grammar_oracle(row):
    # Independent parse of the held-out fictional template, not the generator's
    # target variable. Only this fixed fixture grammar is claimed.
    m=re.fullmatch(r"Work item [a-z0-9-]+ is pinned to ([a-f0-9]{8})\. The verifier reports (passed|failed|not run) against ([a-f0-9]{8})\.",row["source"])
    if m is None: raise ValueError("unsupported fixture")
    rev,result,checked=m.groups()
    label="different revision" if rev!=checked else {"passed":"matching revision passed","failed":"matching revision failed","not run":"execution not observed"}[result]
    return row["options"].index(label)

def lexical_fit(b):
    def loss(w):
        value,g=enc.loss_gradient(b['lex']@w,b)
        return value+.001*np.dot(w,w),b['lex'].T@g+.002*w
    return minimize(loss,np.zeros(12),jac=True,method='L-BFGS-B',options={'maxiter':100}).x

def run(seed,out):
    start=time.monotonic()
    tr=enc.pack(cases('train',1200,101));dev=enc.pack(cases('dev',240,102));test=enc.pack(cases('test',400,103))
    initial=enc.init(seed);w=lexical_fit(tr)
    p,h=enc.fit(tr,dev,epochs=3,seed=seed,initial=initial)
    scores={'untrained':enc.score_all(initial,test),'lexical':test['lex']@w,'neural':enc.score_all(p,test)}
    result={'seed':seed,'train':1200,'dev':240,'test':400,'epochs':3,
            'dataset_sha256':{k:hashlib.sha256(json.dumps(b['rows'],sort_keys=True).encode()).hexdigest() for k,b in [('train',tr),('dev',dev),('test',test)]},
            'metrics':{k:enc.metrics(v,test) for k,v in scores.items()},
            'strong_grammar_oracle_accuracy':sum(grammar_oracle(r) in r['gold'] for r in test['rows'])/len(test['rows']),'oracle_note':'The construction labels are exactly determined by the synthetic revision/outcome fields; not a natural-language parser benchmark.',
            'history':h,'productionEligible':False,'elapsedSec':time.monotonic()-start}
    out.mkdir(parents=True,exist_ok=True)
    model=out/f'model-{seed}.json'; enc.save_model(model,p,{'syntheticEngineeringOnly':True,'seed':seed,'trainedKinds':['quality']})
    result['modelSha256']=hashlib.sha256(model.read_bytes()).hexdigest()
    (out/f'receipt-{seed}.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'pid':__import__('os').getpid(),'seed':seed,'metrics':result['metrics'],'elapsedSec':result['elapsedSec']}),flush=True)

if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--seed',type=int,required=True);a.add_argument('--out',type=Path,required=True);v=a.parse_args();run(v.seed,v.out)
