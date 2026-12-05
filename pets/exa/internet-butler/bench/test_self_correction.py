import unittest
import numpy as np
from self_correction import route,choose,changes
class Correction(unittest.TestCase):
    def test_selective_repair_and_regression(self):
        a=np.array([[.4,.5,.1],[.9,.05,.05],[.45,.5,.05]])
        b=np.array([[.9,.05,.05],[.05,.9,.05],[.9,.05,.05]])
        p,m=route(a,b,(.6,.8,1))
        self.assertEqual(m.tolist(),[True,False,True])
        self.assertEqual(changes(a,p,m,[0,0,1]),dict(escalated=2,corrected=1,regressed=1,unchangedWrong=0,n=3))
    def test_noop_when_harm(self):
        a=np.array([[.6,.3,.1]]);b=np.array([[.1,.8,.1]])
        self.assertEqual(choose(a,b,np.array([0])),(0.,1.,0.))
    def test_invalid_and_tie(self):
        a=np.array([[.5,.5,0.]]);b=np.array([[.1,.1,.8]])
        self.assertFalse(route(a,b,(1.,0.,1.))[1][0])
        with self.assertRaises(ValueError):route(a,np.array([[1.,-1.,1.]]),(1.,0.,1.))
        with self.assertRaises(ValueError):route(a,b,(float("nan"),0.,1.))
if __name__=="__main__":unittest.main()
