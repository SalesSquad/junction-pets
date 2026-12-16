import os
from pathlib import Path
import unittest
import numpy as np
import core_e5_experiment as e
from core_native_replay import native_replay

BIN=Path(os.environ['BUTLER_NATIVE_BIN'])
PIN=e.sha(BIN.read_bytes())

def make(seed,n):
    rng=np.random.default_rng(seed); basis=np.eye(e.DIM); rows=[]; xs=[]
    for i in range(n):
        gold=e.GOLD[i%4]; tags=['supported','refuted'] if gold=='conflict' else [gold]
        q=basis[0]+rng.normal(0,.002,e.DIM);q/=np.linalg.norm(q);group=[]
        for tag in tags:
            p=basis[1+e.SPAN.index(tag)]+rng.normal(0,.002,e.DIM);p/=np.linalg.norm(p);group.append(e.features(q,p))
        rows.append({'gold':gold,'family':f'{seed}-{i//4}','passages':[{'gold':tag} for tag in tags]});xs.append(group)
    return rows,xs

class Native(unittest.TestCase):
    def test_locked_fit_and_parity(self):
        train,tx=make(16,48);dev,dx=make(17,24);test,xs=make(18,32)
        h,t,_,_=e.select(dev,dx,train,tx)
        r=native_replay(BIN,PIN,h,t,xs+list(e.GOLD)+['abstain'])
        self.assertEqual(r['labels'][:32],[row['gold'] for row in test]); self.assertEqual(r['labels'][32:],list(e.GOLD)+['abstain']);self.assertEqual(r['withheld'],37);self.assertEqual(r['spanScores'],40)
    def test_randomized_parity(self):
        rng=np.random.default_rng(42); h={'coef':rng.normal(0,.3,(3,1537)).tolist(),'bias':[.1,-.2,.3]}
        cases=[[rng.normal(0,.3,1537) for _ in range(i%9)] for i in range(512)]
        for t in (.5,.7):
            r=native_replay(BIN,PIN,h,t,cases);self.assertEqual(r['spanScores'],sum(map(len,cases)));self.assertLessEqual(r['maxProbabilityDelta'],1e-10)
            print('PARITY',t,r['cases'],r['spanScores'],r['probabilityComparisons'],r['maxProbabilityDelta'])
    def test_refusals(self):
        h={'coef':np.zeros((3,1537)).tolist(),'bias':[0,0,0]}
        for cases,t,pin in [([[]],.6,PIN),([[]],.5,'0'*64),([[np.zeros(12)]],.5,PIN),(['approve'],.5,PIN),([[np.full(1537,np.nan)]],.5,PIN)]:
            with self.assertRaises(ValueError):native_replay(BIN,pin,h,t,cases)

if __name__=='__main__':unittest.main()
