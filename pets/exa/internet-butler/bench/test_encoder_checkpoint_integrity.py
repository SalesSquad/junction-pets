"""Research checkpoint format/validation regressions, without training or network."""
import base64
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"gpu"))
import typed_encoder as enc

class CheckpointIntegrity(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/"checkpoint.json"
        self.p=enc.init(912)
        self.meta={"seed":912,"calibration":{"yesno":{"temperature":1,"threshold":1.01}}}
        enc.save_model(self.path,self.p,self.meta)
        self.original=self.path.read_bytes()
    def test_exact_legacy_format_and_roundtrip(self):
        arrays={k:{"shape":list(v.shape),"f32le":base64.b64encode(v.astype("<f4").tobytes()).decode()} for k,v in self.p.items()}
        expected=json.dumps({"schema":enc.SCHEMA,"productionEligible":False,"dimensions":[enc.DIM,enc.WIDTH,enc.CHUNKS,enc.HIDDEN],"arrays":arrays,**self.meta},separators=(",",":"))+"\n"
        self.assertEqual(self.original,expected.encode())
        q,j=enc.load_model(self.path)
        self.assertIs(j["productionEligible"],False)
        for k in self.p:np.testing.assert_array_equal(q[k],self.p[k])
    def test_metadata_cannot_override_contract(self):
        for k,v in [("productionEligible",True),("productionEligible",False),("schema","other"),("arrays",{}),("dimensions",[])]:
            with self.subTest(key=k),self.assertRaises(ValueError):
                enc.save_model(self.path,self.p,{k:v})
            self.assertEqual(self.path.read_bytes(),self.original)
    def test_invalid_tensors_do_not_overwrite_checkpoint(self):
        bads=[{k:v for k,v in self.p.items() if k!="E"},dict(self.p,extra=np.zeros(1)),dict(self.p,v=np.zeros(1)),dict(self.p,v=np.full(enc.HIDDEN,np.nan)),dict(self.p,v=np.full(enc.HIDDEN,1e100)),dict(self.p,v=np.zeros(enc.HIDDEN,dtype=complex))]
        for p in bads:
            with self.subTest(keys=list(p)),self.assertRaises(ValueError):enc.save_model(self.path,p,self.meta)
            self.assertEqual(self.path.read_bytes(),self.original)
    def test_invalid_metadata_does_not_overwrite_checkpoint(self):
        for meta in ({"bad":float("nan")},{"bad":float("inf")}, {"bad":{"value":float("-inf")}}):
            with self.assertRaises(ValueError):enc.save_model(self.path,self.p,meta)
            self.assertEqual(self.path.read_bytes(),self.original)
    def test_load_rejects_duplicate_fields_and_extra_tensors(self):
        j=json.loads(self.original)
        j["arrays"]["extra"]=j["arrays"]["v"]
        self.path.write_text(json.dumps(j))
        with self.assertRaises(ValueError):enc.load_model(self.path)
        j=json.loads(self.original);j["arrays"]["v"]["shape"]=[True,48]
        self.path.write_text(json.dumps(j))
        with self.assertRaises(ValueError):enc.load_model(self.path)
        self.path.write_bytes(self.original.replace(b'"productionEligible":false',b'"productionEligible":true,"productionEligible":false'))
        with self.assertRaises(ValueError):enc.load_model(self.path)
        self.path.write_bytes(self.original.replace(b'"seed":912',b'"seed":NaN'))
        with self.assertRaises(ValueError):enc.load_model(self.path)
    def test_replace_failure_preserves_previous_bytes(self):
        with patch("os.replace",side_effect=OSError("injected replace failure")):
            with self.assertRaises(OSError):enc.save_model(self.path,self.p,{"seed":2})
        self.assertEqual(self.path.read_bytes(),self.original)
        self.assertEqual(list(self.path.parent.iterdir()),[self.path])

if __name__=="__main__":unittest.main()
