"""Boundary tests for the existing research-only grouped calibration path."""
import unittest
import numpy as np
import contractnli_selective as c


def cases(n=72):
    rows={}; scores={}
    for k in ('dev','cal','test'):
        rows[k]=[{'gold':[i%2], 'cluster':f'{k}-{i//2}', 'key':(k,i)} for i in range(2*n)]
        scores[k]=np.asarray([[10.,0.,0.] if i%2==0 else [0.,10.,0.] for i in range(2*n)])
    return scores, rows


class SelectiveTests(unittest.TestCase):
    def test_exact_cluster_floor_and_no_activation(self):
        for n in (71,72):
            x,r=cases(n)
            out=c.assess_decisive_cutoffs(x,r)
            self.assertEqual(out['minimumZeroErrorClustersPerClass'],72)
            self.assertEqual(out['calibrationCertifiedTest']['accepted'],2*n if n==72 else 0)
            self.assertIs(out['activation'],False)
    def test_finite_extreme_logits(self):
        x,r=cases(); top=np.finfo(np.float64).max
        for k in x:
            x[k]=np.where(x[k]>0,top,-top)
        out=c.assess_decisive_cutoffs(x,r)
        self.assertEqual(out['candidate']['test']['correct'],144)
        self.assertEqual(out['calibrationCertifiedTest']['accepted'],144)
        self.assertIs(out['activation'],False)
    def test_no_test_label_or_score_influence_on_frozen_threshold(self):
        x,r=cases(); before=c.assess_decisive_cutoffs(x,r)
        x['test']=x['test'][:,::-1]; r['test']=[dict(row,gold=[2]) for row in r['test']]
        after=c.assess_decisive_cutoffs(x,r)
        self.assertEqual(before['temperatureFromDevelopment'],after['temperatureFromDevelopment'])
        for part in ('dev','cal'):
            self.assertEqual(before['candidate'][part],after['candidate'][part])
        for key in c.CLASSES:
            self.assertEqual(before['calibrationCertifiedTest']['classes'][key]['threshold'],after['calibrationCertifiedTest']['classes'][key]['threshold'])
    def test_ties_and_false_unknown(self):
        x,r=cases(); x['test'][:]=[1.,1.,0.]
        self.assertEqual(c.assess_decisive_cutoffs(x,r)['calibrationCertifiedTest']['accepted'],0)
        x,r=cases(); r['cal'][0]['gold']=[2]
        out=c.assess_decisive_cutoffs(x,r)
        self.assertEqual(out['candidate']['cal']['falseDecisiveOnUnknown'],1)
        self.assertEqual(out['calibrationCertifiedTest']['classes']['support']['accepted'],0)
        self.assertEqual(out['calibrationCertifiedTest']['classes']['contradiction']['accepted'],72)
    def test_numeric_type_and_list_contract(self):
        x,r=cases(); expected=c.assess_decisive_cutoffs(x,r)
        self.assertEqual(expected,c.assess_decisive_cutoffs({k:v.tolist() for k,v in x.items()},r))
        for bad in (x['test'].astype(complex), x['test'].astype(bool), x['test'].astype(str), np.full_like(x['test'],np.nan), np.full_like(x['test'],np.inf)):
            with self.subTest(dtype=bad.dtype),self.assertRaises(ValueError):
                c.assess_decisive_cutoffs(dict(x,test=bad),r)
    def test_invalid_gold_key_and_split(self):
        for change in ({'gold':None},{'gold':[True]},{'cluster':[]},{'key':[]},{'key':None}):
            x,r=cases(); r['test'][0].update(change)
            with self.subTest(change=change),self.assertRaises(ValueError):c.assess_decisive_cutoffs(x,r)
        x,r=cases(); del r['test'][0]['key']
        with self.assertRaises(ValueError):c.assess_decisive_cutoffs(x,r)
        x,r=cases(); r['test'][0]['cluster']=r['cal'][0]['cluster']
        with self.assertRaises(ValueError):c.assess_decisive_cutoffs(x,r)
        x,r=cases(); del x['cal']
        with self.assertRaises(ValueError):c.assess_decisive_cutoffs(x,r)

if __name__=='__main__':unittest.main()
