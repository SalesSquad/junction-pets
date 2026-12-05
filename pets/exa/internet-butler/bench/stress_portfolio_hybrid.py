#!/usr/bin/env python3
"""Constructed scope and tie stress; actual local encoder, not model accuracy."""
import argparse
import json
import multiprocessing as mp
import os
import sys
from pathlib import Path
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):
    os.environ[key]='1'
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'gpu'))
import random
from dataclasses import replace
from portfolio_grounding import EvidenceIndex, Observation, Scope, sha
from portfolio_hybrid_ranker import HybridRanker, fusion
import numpy as np


def run(args):
    seed,path,pin=args
    rng=random.Random(seed)
    rank=HybridRanker(['test passed', 'test failed', 'testit läpäisty', 'build outcome'],path,pin)
    counts={}
    for i in range(500):
        s=Scope('t','repo','a'*40,'test','outcome','status')
        docs={}; rows=[]; mode=rng.randrange(5); claimed=rng.choice(('pass','fail'))
        def add(scope,value,text):
            raw=text.encode(); h=sha(raw); docs[(scope.tenant,h)]=raw
            rows.append(Observation(scope,value,h,0,len(raw),h))
        for j in range(rng.randint(1,6)):
            add(s,'pass',f'test passed {seed} {i} {j}')
        if mode==1: add(s,'fail','test failed conflicting value')
        if mode==2:s=replace(s,entity='missing')
        if mode==3:rows += [rows[0]]*257
        add(replace(s,tenant='outside'),'fail','private unrelated source')
        add(replace(s,revision='b'*40),'fail','different revision')
        rng.shuffle(rows); idx=EvidenceIndex(docs,rows)
        observed=[]
        def check(value,spans):
            assert all(t.startswith('test passed') for t in spans)
            observed.append(len(spans));return rank.for_question('Läpäisivätkö testit?')(value,spans)
        result=idx.evaluate(s,claimed,check)
        direct=[o for o in rows if o.scope==s]
        if not direct: expected='unknown'
        elif len(direct)>256:expected='abstain'
        elif len({o.value for o in direct})!=1:expected='unknown'
        else:expected='supported' if direct[0].value==claimed else 'contradicted'
        assert result['verdict']==expected and not result['productionEligible']
        if expected in ('supported','contradicted'):
            assert len(observed)==1
            assert set(result['citations'])=={(o.source_sha256,o.start,o.end,o.span_sha256) for o in direct}
        else:assert not observed and not result['citations']
        # Independent tie oracle and permutation check, including zero scores.
        channels=[np.array([rng.randrange(4) for _ in range(9)],dtype=float) for _ in range(3)]
        w=(.5,.25,.25); got=fusion(channels,w)
        want=[sum(weight/(61+sum(x>ch[j] for x in ch)) for weight,ch in zip(w,channels)) for j in range(9)]
        np.testing.assert_array_equal(got,want)
        perm=rng.sample(range(9),9)
        np.testing.assert_array_equal(fusion([ch[perm] for ch in channels],w),got[perm])
        counts[expected]=counts.get(expected,0)+1
    return {'seed':seed,'pid':os.getpid(),'cases':500,'counts':counts}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--model',type=Path,required=True);p.add_argument('--sha256',required=True);a=p.parse_args()
    with mp.Pool(12) as pool:out=pool.map(run,[(i,a.model,a.sha256) for i in range(101,113)],chunksize=1)
    print(json.dumps(out,indent=2))
