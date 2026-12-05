import sys
import unittest
from pathlib import Path
import numpy as np
from scipy.special import logsumexp
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'gpu'))
import typed_encoder as enc

class Stability(unittest.TestCase):
    def test_extreme_multigold_gradient_and_metric(self):
        z=np.array([1000., -1000., -1001., 999.])
        b={'rows':[{'gold':[1,2]}], 'offsets':[0,4]}
        loss, grad=enc.loss_gradient(z,b)
        self.assertAlmostEqual(loss,logsumexp(z)-logsumexp(z[[1,2]]),places=10)
        self.assertAlmostEqual(float(grad.sum()),0.,places=12)
        self.assertLess(grad[1],-.7)
        self.assertAlmostEqual(enc.metrics(z,b)['nll'],loss,places=10)
        for i in range(len(z)):
            dz=np.zeros_like(z);dz[i]=1e-4
            fd=(enc.loss_gradient(z+dz,b)[0]-enc.loss_gradient(z-dz,b)[0])/2e-4
            self.assertAlmostEqual(fd,grad[i],places=6)

    def test_normal_and_all_gold(self):
        z=np.array([.5,-.4,.1])
        for gold in [[0],[1,2],[0,1,2]]:
            b={'rows':[{'gold':gold}], 'offsets':[0,3]}
            loss,grad=enc.loss_gradient(z,b)
            self.assertAlmostEqual(loss,logsumexp(z)-logsumexp(z[gold]),places=12)
            self.assertAlmostEqual(grad.sum(),0.,places=12)
            if len(gold)==3:self.assertAlmostEqual(float(np.linalg.norm(grad)),0.,places=12)

    def test_invalid_gold_rejected(self):
        for gold in [[0,0],[-1],[2],[True],[0.5]]:
            with self.subTest(gold=gold),self.assertRaises(ValueError):
                enc.pack([{'source':'example evidence','question':'which?','options':['A','B'],'gold':gold}])

if __name__=='__main__':unittest.main()
