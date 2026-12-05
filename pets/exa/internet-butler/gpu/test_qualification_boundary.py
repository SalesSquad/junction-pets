import unittest
from decision_qualification import assess, rollback


def valid():
    return {"schema":"butler.independent-qualification/v1",**{k:"a"*64 for k in ("modelSha256","sourceManifestSha256","datasetSha256","lockedSplitSha256","protocolSha256","receiptSha256")},"labelProvenance":"independent_human_adjudicated","noJevTraining":True,"sourceFamilyDisjoint":True,"testUsedForTuning":False,"sourceVerificationUnchanged":True,"privateEgressCount":0,"citationGateFailures":0,"accepted":400,"clusters":50,"coverage":.8,"clusterSelectiveRiskUpper95":.04,"pairedVsJevLower95":-.02,"pairedVsBestBaselineLower95":.01,"classwiseECE":.03,"unknownRecall":.85,"falseUnknown":.09,"sliceRegressions":0,"batch100P95Ms":10,"batch100BudgetMs":100,"kind":"yesno"}

class QualificationBoundary(unittest.TestCase):
    def test_exact_zero_counts(self):
        for field in ('privateEgressCount','citationGateFailures','sliceRegressions'):
            for x in (False,0.,None,'0',-1):
                with self.subTest(field=field,value=x):
                    self.assertFalse(assess({**valid(),field:x})['eligible'])
    def test_bounded_numeric_inputs(self):
        for field in ('coverage','pairedVsJevLower95','pairedVsBestBaselineLower95','batch100BudgetMs'):
            with self.subTest(field=field):
                self.assertFalse(assess({**valid(),field:10**400})['eligible'])
        for field in ('pairedVsJevLower95','pairedVsBestBaselineLower95'):
            for x in (1.01,100.,-1.01):
                self.assertFalse(assess({**valid(),field:x})['eligible'])
    def test_rollback_counts_and_overflow(self):
        b={'coverage':.8,'abstentionRate':.2}
        r={'audited':200,'coverage':.8,'abstentionRate':.2,'clusterSelectiveRiskUpper95':.04,'citationGateFailures':0,'privateEgressCount':0}
        self.assertFalse(rollback(r,b))
        for field in ('citationGateFailures','privateEgressCount'):
            for x in (False,0.,None,'0',-1):
                self.assertTrue(rollback({**r,field:x},b))
        self.assertTrue(rollback({**r,'coverage':10**400},b))
    def test_valid_boundaries_still_pass(self):
        for kind in ('yesno','choice','score','injection'):
            r={**valid(),'kind':kind,'pairedVsJevLower95':-.03,'pairedVsBestBaselineLower95':1.,'fnrUpper95':.05,'fpr':.02}
            self.assertTrue(assess(r)['eligible'])
            self.assertFalse(assess(r)['activation'])

if __name__=='__main__': unittest.main()
