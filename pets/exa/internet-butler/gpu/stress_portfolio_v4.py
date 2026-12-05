"""Synthetic exact typed binding differential; not a semantic/production benchmark."""
import argparse
import json
import multiprocessing as mp
import os
import random
from dataclasses import replace
from portfolio_grounding import Scope, Observation, EvidenceIndex, sha


def run(seed):
    rng = random.Random(seed)
    results = {k: 0 for k in ('supported', 'contradicted', 'unknown', 'abstain')}
    for i in range(1000):
        scope = Scope('t'+str(rng.randrange(4)), 'repo'+str(i), f'{rng.getrandbits(160):040x}', 'field', 'outcome', 'status')
        value = rng.choice(('passed', 'failed'))
        claim = rng.choice(('passed', 'failed'))
        rows = [(scope, value)]
        for k, v in [('tenant','other'),('entity','other'),('revision','b'*40),('field','other'),('kind','marker'),('unit','count')]:
            rows.append((replace(scope,**{k:v}), claim))
        mode = rng.randrange(5)
        if mode == 1: rows.append((scope, 'failed' if value=='passed' else 'passed'))
        elif mode == 2: rows = [r for r in rows if r[0] != scope]
        elif mode == 3: rows.extend([(scope,value)]*256)
        elif mode == 4: rows.append((scope,value))
        rng.shuffle(rows)
        docs, observations = {}, []
        for j,(key,val) in enumerate(rows):
            raw=f'fictional evidence {seed}:{i}:{j}, value {val}'.encode(); h=sha(raw)
            docs[(key.tenant,h)]=raw
            observations.append(Observation(key,val,h,0,len(raw),h))
        selected = [(r,v) for r,v in rows if r==scope]
        unique = {v for _,v in selected}
        want = 'abstain' if len(selected)>256 else 'unknown' if len(unique)!=1 else 'supported' if claim in unique else 'contradicted'
        out = EvidenceIndex(docs,observations).evaluate(scope,claim,lambda _,spans: range(len(spans)))
        assert out['verdict']==want and out['productionEligible'] is False
        if want in ('supported','contradicted'):
            permitted={(o.source_sha256,o.start,o.end,o.span_sha256) for o in observations if o.scope==scope}
            assert set(out['citations'])==permitted
        else: assert out['citations']==[]
        results[want]+=1
    return {'seed':seed,'pid':os.getpid(),'cases':sum(results.values()),'verdicts':results}


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--workers',type=int,default=12);args=parser.parse_args()
    if not 1<=args.workers<=12:parser.error('workers must be between 1 and 12')
    with mp.Pool(args.workers) as pool: rows=pool.map(run,range(1,13))
    print(json.dumps({'syntheticOnly':True,'workers':len({r['pid'] for r in rows}),'cases':sum(r['cases'] for r in rows),'mismatches':0,'rows':rows},sort_keys=True))
