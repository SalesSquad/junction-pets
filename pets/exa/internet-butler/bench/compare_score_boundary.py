"""Differential comparison of pinned old and new encoder in isolated scratch.
Place the old source at gpu/baseline.py only in the scratch directory.
"""
import os
for k in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'): os.environ[k]='1'
import contextlib, hashlib, json, multiprocessing as mp, sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'gpu'))
import baseline as old
import typed_encoder as new

def compare(seed):
    rng=np.random.default_rng(seed); comparisons=0
    for _ in range(100):
        ns=rng.integers(2,12,size=rng.integers(1,7)); offsets=np.r_[0,np.cumsum(ns)]
        rows=[{'gold':rng.choice(int(n),int(rng.integers(1,n+1)),replace=False).tolist()} for n in ns]
        scores=rng.normal(size=int(offsets[-1])).astype(np.float32 if seed%2 else np.float64)
        b={'rows':rows,'offsets':offsets}; t=float(rng.choice([.2,.5,1.,2.,5.])); th=float(rng.choice([0,.4,.7,1.01]))
        a,g=old.loss_gradient(scores,b); c,h=new.loss_gradient(scores,b)
        assert a==c; np.testing.assert_array_equal(g,h)
        assert old.metrics(scores,b,T=t,threshold=th)==new.metrics(scores,b,T=t,threshold=th)
        comparisons+=1
    return {'pid':os.getpid(),'seed':seed,'comparisons':comparisons}

def rows(split,n):
    fields={'train':('lamp','chair','desk'),'dev':('shelf','table'),'test':('stool','cabinet')}
    colors=('red','blue','green'); rng=np.random.default_rng(42+len(split))
    out=[]
    for i in range(n):
        item=fields[split][i%len(fields[split])]; first=colors[i%3]; second=colors[(i+1)%3]
        name=f'{split}-{i:04d}'; other=f'{split}-{i:04d}-other'
        s={'train':f'{name} has a {first} {item}. {other} has a {second} {item}.',
           'dev':f'{first} is the color of {name}’s {item}; {other} owns a {second} one.',
           'test':f'For the {item}, {other} chose {second}, whereas {name} selected {first}.'}[split]
        opts=list(colors);rng.shuffle(opts)
        out.append({'source':s,'question':f'What color is the {item} belonging to {name}?','options':opts,'gold':[opts.index(first)],'cluster':name})
    return out

def training(seed):
    tr=new.pack(rows('train',240)); dev=new.pack(rows('dev',60)); test=new.pack(rows('test',120))
    with open(os.devnull,'w') as sink, contextlib.redirect_stdout(sink):
        p,h=old.fit(tr,dev,epochs=2,seed=seed); q,j=new.fit(tr,dev,epochs=2,seed=seed)
    assert h==j
    for k in p: np.testing.assert_array_equal(p[k],q[k])
    score=new.score_all(q,test); np.testing.assert_array_equal(old.score_all(p,test),score)
    m=new.metrics(score,test); assert m==old.metrics(score,test)
    return {'pid':os.getpid(),'seed':seed,'steps':j[-1]['steps'],'initial':new.metrics(new.score_all(new.init(seed),test),test),'trained':m,'exact_weights':True,'weights_sha256':hashlib.sha256(b''.join(q[k].tobytes() for k in sorted(q))).hexdigest()}

if __name__=='__main__':
    start=time.monotonic()
    with mp.Pool(12) as p: cases=p.map(compare,range(1,13),chunksize=1)
    with mp.Pool(4) as p: trials=p.map(training,range(401,405),chunksize=1)
    result={'scope':'synthetic differential and paired training regression; fresh initializations; not production model or relevance qualification','comparison_workers':cases,'comparisons':sum(x['comparisons'] for x in cases),'paired_training':trials,'data':{'train':240,'dev':60,'test':120},'elapsed_seconds':time.monotonic()-start}
    print(json.dumps(result,indent=2))
