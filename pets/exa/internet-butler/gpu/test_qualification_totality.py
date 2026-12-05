"""Explicit totality contracts for malformed research evidence.

Only exceptions from the individual contract call become a test assertion.
Infrastructure errors and other test failures remain distinct in the runner.
"""
import unittest
from decision_qualification import assess, rollback, rate, digest, finite

def valid():
    return {"schema":"butler.independent-qualification/v1",
            **{k:"a"*64 for k in ("modelSha256","sourceManifestSha256","datasetSha256",
                 "lockedSplitSha256","protocolSha256","receiptSha256")},
            "labelProvenance":"independent_human_adjudicated","noJevTraining":True,
            "sourceFamilyDisjoint":True,"testUsedForTuning":False,
            "sourceVerificationUnchanged":True,"privateEgressCount":0,"citationGateFailures":0,
            "accepted":400,"clusters":50,"coverage":.8,"clusterSelectiveRiskUpper95":.04,
            "pairedVsJevLower95":-.02,"pairedVsBestBaselineLower95":.01,
            "classwiseECE":.03,"unknownRecall":.85,"falseUnknown":.09,"sliceRegressions":0,
            "batch100P95Ms":10,"batch100BudgetMs":100,"kind":"injection",
            "fnrUpper95":.05,"fpr":.02}

class TotalityContracts(unittest.TestCase):
    def contract(self, fn, *args):
        try:
            return fn(*args)
        except (TypeError, AttributeError, KeyError, ValueError, OverflowError) as exc:
            self.fail(f"{fn.__name__} violated malformed-input totality: {type(exc).__name__}")

    def test_numeric_and_digest_reject_invalid_types(self):
        for x in (None, [], {}, "0", False, float("nan"), float("inf"), 10**400):
            with self.subTest(value=repr(x)[:60]):
                self.assertFalse(self.contract(finite,x))
                self.assertFalse(self.contract(rate,x))
                self.assertFalse(self.contract(digest,x))

    def test_assess_rejects_malformed_numeric_fields_without_exception(self):
        fields=("coverage","clusterSelectiveRiskUpper95","pairedVsJevLower95",
                "pairedVsBestBaselineLower95","classwiseECE","unknownRecall","falseUnknown",
                "fnrUpper95","fpr","batch100P95Ms","batch100BudgetMs")
        self.assertTrue(self.contract(assess,valid())["eligible"])
        for field in fields:
            for x in (None,False,True,"0",[],{},float("nan"),float("inf"),-1,10**400):
                with self.subTest(field=field,value=repr(x)[:60]):
                    r=self.contract(assess,{**valid(),field:x})
                    self.assertFalse(r["eligible"])
                    self.assertIs(r["activation"],False)
        for x in (None,[],False,"",0):
            self.assertFalse(self.contract(assess,x)["eligible"])

    def test_rollback_rejects_invalid_record_or_baseline_without_exception(self):
        b={"coverage":.8,"abstentionRate":.2}
        r={"audited":200,"coverage":.8,"abstentionRate":.2,
           "clusterSelectiveRiskUpper95":.04,"citationGateFailures":0,"privateEgressCount":0}
        self.assertFalse(self.contract(rollback,r,b))
        for x in (None,[],False,"",0):
            self.assertTrue(self.contract(rollback,x,b))
            self.assertTrue(self.contract(rollback,r,x))
        for x in (None,False,"200",[],{},200.0):
            self.assertTrue(self.contract(rollback,{**r,"audited":x},b))
        missing=dict(r); del missing["audited"]
        self.assertTrue(self.contract(rollback,missing,b))

if __name__=="__main__":
    unittest.main()
