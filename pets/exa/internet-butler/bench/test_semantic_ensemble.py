import unittest
import numpy as np
from train_semantic_ensemble import *
class SemanticTest(unittest.TestCase):
    def test_group_leak(self):
        with self.assertRaises(ValueError):group_check({"train":[{"cluster":"x"}],"dev":[{"cluster":"x"}]})
    def test_dev_choice(self):
        y=np.array([0,1]);a=np.array([[.9,.05,.05],[.05,.9,.05]]);b=np.array([[.05,.9,.05],[.9,.05,.05]])
        c=select_blend({"a":a,"b":b},y);self.assertEqual(apply_blend({"a":a,"b":b},c).argmax(1).tolist(),[0,1])
    def test_cluster_risk_counts_once(self):
        p=np.array([[.9,.05,.05],[.9,.05,.05],[.9,.05,.05]])
        rows=[{"cluster":"a","gold":[0]},{"cluster":"a","gold":[1]},{"cluster":"b","gold":[0]}]
        r=cluster_risk(p,rows,.5);self.assertEqual((r["acceptedClusters"],r["wrongClusters"],r["wrongAnswers"]),(2,1,1))
    def test_small_perfect_calibration_refuses(self):
        p=np.tile([.99,.005,.005],(23,1));rows=[{"cluster":str(i),"gold":[0]} for i in range(23)]
        t,_=qualify(p,rows);self.assertEqual(t,1.01)
    def test_tie_refuses(self):
        r=cluster_risk(np.array([[.5,.5,0.]]),[{"cluster":"a","gold":[0]}],.5)
        self.assertEqual(r["accepted"],0)
if __name__=="__main__":unittest.main()
