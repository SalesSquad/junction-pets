"""Synthetic, independent readback controls. Not a model accuracy benchmark."""
import copy
from dataclasses import replace
import json
from pathlib import Path
import unittest

from portfolio_grounding import Scope, sha as byte_sha
from portfolio_json_evidence import FieldBinding, StructuredEvidence
from portfolio_decision_verifier import verify_work, claim_digest, reviewed_threshold
from portfolio_qualification import sha
from test_portfolio_v4 import fixture, record

MODEL = "a"*64
REV = "b"*40


class VerifierTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Existing V4 hypothetical fixture: test wiring, not genuinely independent labels.
        m, p = fixture()
        r = {**record(m, p), "calibrationThreshold": .90}
        cls.policy = {"record":r, "recordSha256":sha(r), "manifest":m, "predictions":p}

    def setUp(self):
        self.context = {"workId":"synthetic", "phase":"before", "tenant":"tenant-A",
                        "entity":"doc", "revision":REV}
        self.scope = Scope("tenant-A", "doc", REV, "count", "receipt", "count")
        self.raw = '{"📘":"passed", "decoy":7, "count":2, "flag":true}'.encode()
        self.pin = byte_sha(self.raw)
        self.docs = {("tenant-A",self.pin):self.raw}
        self.bindings = [FieldBinding(self.scope,self.pin,("count",))]
        self.claim = {"id":"one", "scope":self.scope, "value":2}
        self.proposal = self.propose(self.claim)

    def propose(self, claim, verdict="supported", *, citations=None):
        if citations is None:
            citations = StructuredEvidence(self.docs,self.bindings).evaluate(claim["scope"],claim["value"])["citations"]
        return {"id":claim["id"], "claimSha256":claim_digest(self.context,claim),
                "modelSha256":MODEL, "verdict":verdict,
                "probabilities":{k:.96 if k==verdict else .02 for k in ("supported","contradicted","unknown")},
                "citations":citations}

    def run_work(self, proposal=None, *, policy=True, claims=None, context=None, bindings=None, docs=None):
        result = verify_work(context or self.context, self.docs if docs is None else docs,
                             self.bindings if bindings is None else bindings, claims or [self.claim],
                             [self.proposal if proposal is None else proposal],
                             model_sha=MODEL, reviewed_calibration=self.policy if policy else None)
        self.assertEqual((result["advisoryOnly"],result["productionEligible"],result["activation"],result["authorization"]),
                         (True,False,False,"none"))
        return result

    def test_default_abstains_even_perfect_confidence(self):
        p={**self.proposal,"probabilities":{"supported":1,"contradicted":0,"unknown":0}}
        r=self.run_work(p,policy=False)
        self.assertEqual(r["threshold"],1.01)
        self.assertEqual(r["claims"][0]["reason"],"calibration_threshold")
        self.assertEqual(r["claims"][0]["citations"],[])

    def test_exact_citation_and_contradiction(self):
        r=self.run_work()
        self.assertEqual(r["claims"][0]["verdict"],"supported")
        self.assertEqual(r["reviewRequired"],[])
        pin,start,end,span=r["claims"][0]["citations"][0]
        self.assertEqual((pin,span),(byte_sha(self.raw),byte_sha(self.raw[start:end])))
        self.assertEqual(json.loads(self.raw[start:end]),2)
        wrong={**self.claim,"value":7}
        r=self.run_work(self.propose(wrong,"contradicted"),claims=[wrong])
        self.assertEqual(r["claims"][0]["verdict"],"contradicted")
        self.assertEqual(r["reviewRequired"],["one"])

    def test_true_substring_wrong_field_not_evidence(self):
        wrong={**self.claim,"value":7}
        start=self.raw.index(b"7")
        decoy=(self.pin,start,start+1,byte_sha(b"7"))
        # Even actual and exact same-document substring is not reviewed claim scope.
        r=self.run_work(self.propose(wrong,citations=[decoy]),claims=[wrong])
        self.assertEqual(r["claims"][0]["reason"],"prediction_evidence_disagreement")
        r=self.run_work({**self.proposal,"citations":[decoy]})
        self.assertEqual(r["claims"][0]["reason"],"citation_mismatch")

    def test_missing_conflicting_and_wrong_kind_unit_are_held(self):
        stale=replace(self.scope,kind="other")
        unit=replace(self.scope,unit="other")
        for scope in (stale,unit):
            c={**self.claim,"scope":scope}
            r=self.run_work(self.propose(c),claims=[c])
            self.assertEqual(r["claims"][0]["reason"],"no_exact_scope")
        r=self.run_work(bindings=self.bindings+[FieldBinding(self.scope,self.pin,("decoy",))])
        self.assertEqual(r["claims"][0]["reason"],"conflicting_observations")
        r=self.run_work(bindings=self.bindings+[FieldBinding(self.scope,self.pin,("absent",))])
        self.assertEqual(r["claims"][0]["reason"],"incomplete_bound_scope")
        for c in ({**self.claim,"scope":replace(self.scope,tenant="alien")},
                  {**self.claim,"scope":replace(self.scope,revision="c"*40)}):
            with self.assertRaises(ValueError):self.run_work(claims=[c])

    def test_each_pin_and_citation_mutation_refused(self):
        cite=self.proposal["citations"][0]
        variants=[{"modelSha256":"b"*64},{"claimSha256":"d"*64},
                  {"citations":[]},{"citations":[cite,cite]},{"citations":[(*cite[:3],"f"*64)]},
                  {"citations":[(cite[0],True,cite[2],cite[3])]},
                  {"citations":[("f"*64,*cite[1:])]},
                  {"citations":[(cite[0],cite[1]-1,cite[2],cite[3])]},
                  {"probabilities":{"supported":.5,"contradicted":.5,"unknown":0}},
                  {"probabilities":{"supported":.89,"contradicted":.01,"unknown":.1}},
                  {"probabilities":{"supported":.96,"contradicted":.02,"unknown":True}},
                  {"probabilities":{"supported":float("nan"),"contradicted":.02,"unknown":.02}},
                  {"authorization":"execute"}]
        for mutation in variants:
            with self.subTest(mutation=mutation):
                r=self.run_work({**self.proposal,**mutation})
                self.assertEqual(r["claims"][0]["verdict"],"abstain")
                self.assertEqual(r["claims"][0]["citations"],[])
        for phase in ("during","after"):
            self.assertEqual(self.run_work(context={**self.context,"phase":phase})["claims"][0]["reason"],"proposal_pin_mismatch")
        with self.assertRaises(ValueError):self.run_work(docs={("tenant-A",self.pin):self.raw+b" "})

    def test_type_scope_and_full_citation_set(self):
        binding=FieldBinding(self.scope,self.pin,("flag",))
        r=self.run_work(self.propose({**self.claim,"value":True}),claims=[{**self.claim,"value":True}],bindings=[binding])
        self.assertEqual(r["claims"][0]["verdict"],"abstain")
        raw2=b'{"count":2}'
        pin2=byte_sha(raw2)
        self.docs[("tenant-A",pin2)]=raw2
        self.bindings.append(FieldBinding(self.scope,pin2,("count",)))
        self.assertEqual(self.run_work()["claims"][0]["reason"],"citation_mismatch")
        p=self.propose(self.claim)
        self.assertEqual(self.run_work(p)["claims"][0]["verdict"],"supported")
        self.assertEqual(self.run_work({**p,"citations":list(reversed(p["citations"]))})["claims"][0]["verdict"],"supported")

    def test_missing_and_duplicate_proposal(self):
        r=verify_work(self.context,self.docs,self.bindings,[self.claim],[],model_sha=MODEL)
        self.assertEqual(r["claims"][0]["reason"],"missing_proposal")
        for claims,proposals in (([self.claim],[{**self.proposal,"id":"unknown"}]),
             ([self.claim,{**self.claim,"id":"two"}],[self.proposal,self.proposal])):
            with self.assertRaises(ValueError):
                verify_work(self.context,self.docs,self.bindings,claims,proposals,model_sha=MODEL)

    def test_real_checked_in_source_readback(self):
        raw=(Path(__file__).resolve().parent.parent/"package.json").read_bytes()
        pin=byte_sha(raw)
        # The repository package owner defines the version path; no prose inference.
        self.docs={("tenant-A",pin):raw}
        self.bindings=[FieldBinding(self.scope,pin,("version",))]
        claim={**self.claim,"value":json.loads(raw)["version"]}
        p=self.propose(claim)
        verified=self.run_work(p,claims=[claim])
        source,start,end,span=verified["claims"][0]["citations"][0]
        self.assertEqual(source,pin)
        self.assertEqual(byte_sha(raw[start:end]),span)
        self.assertEqual(json.loads(raw[start:end]),claim["value"])
        self.assertEqual(self.run_work(p,claims=[claim],policy=False)["claims"][0]["verdict"],"abstain")

    def test_calibration_policy_pins_and_existing_gate(self):
        self.assertEqual(reviewed_threshold(MODEL,self.policy),.9)
        self.assertEqual(reviewed_threshold("b"*64,self.policy),1.01)
        for key, value in (("calibrationThreshold",.1),("clusterSelectiveRiskUpper95",.06),
                           ("labelProvenance","synthetic"),("noJevTraining",False)):
            bad=copy.deepcopy(self.policy)
            bad["record"][key]=value
            self.assertEqual(reviewed_threshold(MODEL,bad),1.01)
            # Even rehashing the disqualifying record cannot make it pass.
            if key!="calibrationThreshold":
                bad["recordSha256"]=sha(bad["record"])
                self.assertEqual(reviewed_threshold(MODEL,bad),1.01)
        bad=dict(self.policy,predictions=self.policy["predictions"][:-1])
        self.assertEqual(reviewed_threshold(MODEL,bad),1.01)


if __name__=="__main__":
    unittest.main()
