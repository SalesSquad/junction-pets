"""Focused regressions for research-only label and checkpoint admission."""
import hashlib
import json
from pathlib import Path
import tempfile
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import numpy as np
import typed_encoder as enc
from typed_shadow import EncoderBackend, analyze, SCHEMA

class AdmissionTests(unittest.TestCase):
    def test_gold_and_unknown_are_exact_in_range_indices(self):
        row = dict(source="Record A has 8 units.", question="Which value?", options=["8", "7", enc.UNKNOWN], gold=[0], unknown=2)
        self.assertEqual(len(enc.pack([row])["g"]), 3)
        for gold in ([-1], [3], [True], [0.0], [0, 0], [], "0"):
            with self.subTest(gold=gold), self.assertRaises(ValueError):
                enc.pack([dict(row, gold=gold)])
        for unknown in (-1, 3, True, 1.0, None):
            with self.subTest(unknown=unknown):
                with self.assertRaises(ValueError):enc.pack([dict(row, unknown=unknown)])
                with self.assertRaises(ValueError):enc.metrics(np.zeros(3),{"rows":[dict(row,unknown=unknown)],"offsets":[0,3]})
        self.assertEqual(len(enc.pack([dict(row,gold=[0,1])])["g"]),3)

    def test_pinned_read_is_single_snapshot_and_exact(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"model.json"; weights=enc.init(91)
            enc.save_model(p,weights,{"calibration":{},"trainedKinds":["yesno"]})
            raw=p.read_bytes(); pin=hashlib.sha256(raw).hexdigest()
            original=Path.open; opens=[]
            def once(path,*args,**kwargs):
                opens.append(path)
                if len(opens)>1:raise AssertionError("second read")
                return original(path,*args,**kwargs)
            with patch.object(Path,"open",once):
                loaded,meta=enc.load_model(p,expected_sha256=pin)
            self.assertEqual(len(opens),1)
            for k in weights:np.testing.assert_array_equal(weights[k],loaded[k])
            self.assertIs(meta["productionEligible"],False)
            for invalid_pin in ("0"*64,None,True):
                with self.assertRaises(ValueError):enc.load_model(p,expected_sha256=invalid_pin)
            p.write_bytes(raw+b" ")
            with self.assertRaises(ValueError):enc.load_model(p,expected_sha256=pin)

    def test_shadow_consumers_bind_the_same_model_bytes(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"model.json"; weights=enc.init(91)
            enc.save_model(p,weights,{"calibration":{"yesno":{"temperature":1,"threshold":1.01}},"trainedKinds":["yesno"]})
            pin=hashlib.sha256(p.read_bytes()).hexdigest()
            original=Path.open; opens=[]
            def once(path,*args,**kwargs):
                opens.append(path)
                if len(opens)>1:raise AssertionError("second read")
                return original(path,*args,**kwargs)
            with patch.object(Path,"open",once):
                backend=EncoderBackend(p,pin)
            self.assertEqual(len(opens),1)
            req=dict(schema=SCHEMA,mode="shadow",source="A has 8 units.",questions=[dict(name="q",kind="yesno",instructions="Does A have 8 units?")])
            response=analyze(req,[backend])
            self.assertFalse(response["productionEligible"])
            self.assertTrue(response["answers"][0]["refused"])
            self.assertEqual(response["reports"][0]["modelSha256"],pin)
            with self.assertRaises(ValueError):EncoderBackend(p,None)
            # Constructor wiring only: the owning retriever is substituted, not qualified here.
            with patch.dict(sys.modules,{"contractnli_retriever":SimpleNamespace(load_chunks=lambda *_: object())}):
                import contract_shadow
                opens.clear()
                with patch.object(contract_shadow,"load_chunks",return_value=object()), patch.object(Path,"open",once):
                    contract=contract_shadow.ContractShadow("fixture","pin",p,pin)
                self.assertEqual(len(opens),1)
                self.assertEqual(contract.model_sha,pin)
                with patch.object(contract_shadow,"load_chunks",side_effect=AssertionError("retriever accessed before model admission")):
                    with self.assertRaises(ValueError):contract_shadow.ContractShadow("fixture","pin",p,None)

    def test_ambiguous_checkpoint_refused(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"model.json";weights=enc.init(91)
            enc.save_model(p,weights,{"calibration":{}});raw=p.read_bytes()
            for invalid in (b'{"schema":"wrong",'+raw[1:],raw[:-2]+b',"bad":NaN}\n',raw[:-2]+b',"bad":1e999}\n',b" "*(enc.MAX_MODEL_BYTES+1)):
                p.write_bytes(invalid)
                with self.assertRaises(ValueError):enc.load_model(p)
            p.write_bytes(raw);j=json.loads(raw);j["arrays"]["extra"]=j["arrays"]["b"]
            p.write_text(json.dumps(j))
            with self.assertRaises(ValueError):enc.load_model(p)

    def test_reserved_metadata_cannot_override_research_boundary(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"model.json";weights=enc.init()
            for key in enc.MODEL_FIELDS:
                with self.subTest(key=key),self.assertRaises(ValueError):enc.save_model(p,weights,{key:True})
            self.assertFalse(p.exists())
            with self.assertRaises(ValueError):enc.save_model(p,weights,{"bad":float("nan")})
            self.assertFalse(p.exists())

if __name__ == "__main__":unittest.main()
