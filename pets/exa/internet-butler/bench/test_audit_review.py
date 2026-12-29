"""Contract regressions for Butler audit training and Foundry comparison."""
import argparse
import json
import os
from pathlib import Path
import tempfile
import unittest

import qualify_audit_review as q
import train_audit_review as t

class AuditContract(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        artifact = os.environ.get("FOUNDRY_BENCHMARK")
        if not artifact:
            raise RuntimeError("FOUNDRY_BENCHMARK must name the exact owner comparator")
        self.f=q.load_foundry(Path(artifact))
        self.blind=self.put("blind.json",[["A","a","A review"],["B","b","B review"],["C","c","C review"]])
        self.ora=self.put("oracle.json",{"A":"finding","B":"clear","C":"gap"})
        self.put("train.json",[["T","t","T review","finding"]])
        self.put("dev.json",[["D","d","D review","clear"]])
        self.encoder=Path(t.enc.__file__)
        self.suite=self.root/"suite.json"
        q.freeze(self.f,argparse.Namespace(blind=self.blind,oracle=self.ora,out=self.suite,
                 encoder=self.encoder,trainer=Path(t.__file__),training_data=self.root,
                 frozen_at="2026-12-07T04:30:00Z"))
        suite=self.f.read_json(self.suite)
        self.model=self.put("model.json",{"synthetic_fixture_not_weights":True})
        guesses={"A":{"confidence":.4,"disposition":"finding"},
                 "B":{"confidence":.4,"disposition":"clear"},
                 "C":{"confidence":.4,"disposition":"gap"}}
        self.p=self.put("pred.json",{"schema":"butler.audit-predictions/v1","productionEligible":False,
                     "encoderSha256":q.byte_digest(self.encoder),"suiteSha256":suite["suite_sha256"],
                     "weightsSha256":q.byte_digest(self.model),
                     "prediction":{arm:guesses for arm in ("baseline","candidate","lexical")}})
        self.params=argparse.Namespace(suite=self.suite,oracle=self.ora,predictions=self.p,
                     model=self.model,expected_predictions_sha256=q.byte_digest(self.p),
                     out=self.root/"report.json")

    def put(self,name,value):
        path=self.root/name
        path.write_text(json.dumps(value),encoding="utf-8")
        return path

    def test_matched_comparison_has_no_authority(self):
        q.grade(self.f,self.params)
        result=self.f.read_json(self.params.out)
        self.assertEqual((result["assessment"],result["candidate_pass"]),("fixture_only",3))
        self.assertIs(result["qualified"],False)
        self.assertIs(result["promotion_authorized"],False)

    def test_prediction_replaced(self):
        self.p.write_bytes(self.p.read_bytes()+b" ")
        with self.assertRaisesRegex(ValueError,"receipt changed"):
            q.grade(self.f,self.params)

    def test_oracle_changed_after_freeze(self):
        self.ora.write_bytes(self.ora.read_bytes()+b" ")
        with self.assertRaisesRegex(ValueError,"oracle changed"):
            q.grade(self.f,self.params)

    def test_checkpoint_swapped(self):
        self.model.write_bytes(self.model.read_bytes()+b" ")
        with self.assertRaisesRegex(ValueError,"artifact does not match"):
            q.grade(self.f,self.params)

    def test_fresh_envelope_cannot_add_case(self):
        packet=self.f.read_json(self.p)
        packet["prediction"]["candidate"]["Z"]=packet["prediction"]["candidate"]["A"]
        self.put("pred.json",packet)
        self.params.expected_predictions_sha256=q.byte_digest(self.p)
        with self.assertRaisesRegex(ValueError,"exact cases required"):
            q.grade(self.f,self.params)

    def test_labels_and_split_leaks_rejected(self):
        self.blind.write_text('[["A","a","A review","finding"]]',encoding="utf-8")
        with self.assertRaisesRegex(ValueError,"unexpected payload"):
            t.inputs(self.blind,False)
        with self.assertRaisesRegex(ValueError,"crosses split"):
            t.verify_split(([["A","same","one"]],[["B","same","two"]],[["C","other","three"]]))

if __name__=="__main__":
    unittest.main()
