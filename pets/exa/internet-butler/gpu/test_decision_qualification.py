import unittest
from decision_qualification import assess,rollback
class Gate(unittest.TestCase):
 def record(self):
  return {"schema":"butler.independent-qualification/v1",**{k:"a"*64 for k in ("modelSha256","sourceManifestSha256","datasetSha256","lockedSplitSha256","protocolSha256","receiptSha256")},"labelProvenance":"independent_human_adjudicated","noJevTraining":True,"sourceFamilyDisjoint":True,"testUsedForTuning":False,"sourceVerificationUnchanged":True,"privateEgressCount":0,"citationGateFailures":0,"accepted":400,"clusters":50,"coverage":.8,"clusterSelectiveRiskUpper95":.04,"pairedVsJevLower95":-.02,"pairedVsBestBaselineLower95":.01,"classwiseECE":.03,"unknownRecall":.85,"falseUnknown":.09,"sliceRegressions":0,"batch100P95Ms":10,"batch100BudgetMs":100,"kind":"yesno"}
 def test_hypothetical_pass_never_activates(self):
  r=assess(self.record());self.assertTrue(r["eligible"]);self.assertFalse(r["activation"])
 def test_actual_synthetic_record_never_qualifies(self):
  self.assertFalse(assess({"schema":"butler.typed-encoder-experiment/v2","coverage":1})["eligible"])
 def test_failures_individually(self):
  for key,val in [("accepted",0),("coverage",0),("clusterSelectiveRiskUpper95",.06),("pairedVsJevLower95",-.04),("noJevTraining",False),("privateEgressCount",1),("citationGateFailures",1),("unknownRecall",.5),("testUsedForTuning",True)]:
   r=self.record();r[key]=val;self.assertFalse(assess(r)["eligible"],key)
 def test_rollback(self):
  b={"coverage":.8,"abstentionRate":.2}
  r={"audited":200,"coverage":.8,"abstentionRate":.2,"clusterSelectiveRiskUpper95":.04,"citationGateFailures":0,"privateEgressCount":0}
  self.assertFalse(rollback(r,b));self.assertTrue(rollback({**r,"coverage":.6},b));self.assertTrue(rollback({},b))
if __name__=="__main__":unittest.main()
