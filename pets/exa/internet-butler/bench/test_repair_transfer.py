import json
import unittest
import numpy as np
from prepare_repair_transfer import combine, sha
from train_repair_transfer import language_scores, paired, strict_hits


def fixture():
    doc='a\nb';pin=sha(doc.encode());old={'schema':'butler.repair-span-diagnostic/v1','provenance':'assistant-authored weak labels; original PR-author text; not independent','splits':{k:[] for k in ('train','dev','cal','test')},'documents':{pin:doc}}
    old['splits']['test']=[{'family':'old'}]
    x,y='foo','bar';raw=x+'\n'+y
    rec={'repo':'SalesSquad/new','pr':1,'head':'a'*40,'split':'test','sha256':sha(raw.encode()),'spans':[[0,3,sha(x.encode())],[4,3,sha(y.encode())]],'claims':[['new-1-0-0','claim',0,False]]}
    return json.dumps(old).encode(),[rec],{'SalesSquad/new#1':{'head':'a'*40,'body':raw}}


class Transfer(unittest.TestCase):
    def test_prior_test_moved_new_test_retained(self):
        prior,recs,bodies=fixture();p=json.loads(combine(prior,sha(prior),recs,bodies))
        self.assertEqual(p['splits']['train'],[{'family':'old'}]);self.assertEqual(p['splits']['test'][0]['family'],'new')
        self.assertEqual(p['splits']['test'][0]['review_id'],'assistant-draft-transfer-20261205')

    def test_wrong_pin_split_and_family_rejected(self):
        prior,recs,bodies=fixture()
        with self.assertRaises(ValueError):combine(prior,'0'*64,recs,bodies)
        recs[0]['split']='train'
        with self.assertRaises(ValueError):combine(prior,sha(prior),recs,bodies)
        recs[0]['split']='test';recs[0]['repo']='SalesSquad/old';bodies['SalesSquad/old#1']=bodies['SalesSquad/new#1']
        with self.assertRaisesRegex(ValueError,'family overlap'):combine(prior,sha(prior),recs,bodies)

    def test_language_uses_separate_provenance_and_strict_ties(self):
        d={'rows':[{'gold':[0],'cluster':'x'},{'gold':[1],'cluster':'y'}]}
        p=[{'id':'x-0'},{'id':'y-1'}];scores=np.array([1.,0.,1.,1.])
        self.assertEqual(language_scores(scores,d,p),{'en':{'correct':1,'n':1},'fi':{'correct':0,'n':1}})
        self.assertEqual(strict_hits(scores,d).tolist(),[True,False]);self.assertEqual(paired(scores,scores,d)['delta'],0.)

if __name__=='__main__':unittest.main()
