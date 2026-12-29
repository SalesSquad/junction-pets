import json, hashlib, subprocess, sys, tempfile, copy, os
from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
ORACLE=Path(os.environ.get("BUTLER_ORACLE_BIN", ROOT/"qualification_oracle")).resolve()
sys.path.insert(0,str(ROOT/'bench'))
from run_qualification_oracle import prepare, unique, reject_constant
from portfolio_qualification import evaluate
H=lambda x: hashlib.sha256(str(x).encode()).hexdigest()
MODEL=H('fixture model'); PROTOCOL=H('fixture protocol')

def fixture(n=299):
    splits={s:[{'family':f'{s}-{i}','sourceSha256':H((s,i))} for i in range(n if s in ('cal','test') else 1)] for s in ('train','dev','cal','test')}
    packet={'schema':'butler.qualification-oracle-input/v1','record':{'modelSha256':MODEL,'protocolSha256':PROTOCOL}}
    for split in ('cal','test'):
        cases=[]; preds=[]
        for entry in splits[split]:
            for k,g in enumerate(('supported','contradicted','unknown')):
                case={'id':f'{entry["family"]}-{k}',**entry,'questionSha256':H(k),'gold':g,'allowedCitations':[] if g=='unknown' else [H(('citation',entry['family'],k))]}
                cases.append(case); preds.append({'id':case['id'],'verdict':g,'citations':case['allowedCitations']})
        packet[split+'Manifest']={'schema':'butler.portfolio-v4-eval/v1','splits':copy.deepcopy(splits),'cases':cases}
        packet[split+'Predictions']=preds
    return packet

class Adapter(unittest.TestCase):
    def test_exact_v4_and_rust(self):
        p=fixture(); payload,v4=prepare(p,MODEL,PROTOCOL)
        self.assertEqual(v4['metrics'],evaluate(p['testManifest'],p['testPredictions']))
        self.assertFalse(v4['eligible']) # synthetic packet lacks V4 independent evidence and scale
        run=subprocess.run([ORACLE],input=payload,capture_output=True)
        self.assertEqual(run.returncode,0); self.assertIn(b'activation=false',run.stdout)
    def test_tamper(self):
        for change in (lambda p:p['calManifest']['splits']['cal'].clear(),lambda p:p['testPredictions'].pop(),lambda p:p['calPredictions'][0].update(citations=[]),lambda p:p['testPredictions'][0].update(citations=[H('bad')]),lambda p:p['record'].update(modelSha256=H('bad')),lambda p:p['calManifest']['cases'][0].update(family='test-0')):
            p=fixture(2); change(p)
            with self.assertRaises((ValueError,TypeError,KeyError)):prepare(p,MODEL,PROTOCOL)
    def test_json_duplicate_nonfinite(self):
        with self.assertRaises(ValueError):unique([('x',1),('x',2)])
        with self.assertRaises(ValueError):reject_constant('NaN')
    def test_cli_joint_and_pin(self):
        with tempfile.TemporaryDirectory() as d:
            path=Path(d)/'packet.json'; path.write_text(json.dumps(fixture()))
            oracle=ORACLE
            args=[sys.executable,str(ROOT/'bench/run_qualification_oracle.py'),'--packet',str(path),'--oracle',str(oracle),'--packet-sha256',hashlib.sha256(path.read_bytes()).hexdigest(),'--oracle-sha256',hashlib.sha256(oracle.read_bytes()).hexdigest(),'--model-sha256',MODEL,'--protocol-sha256',PROTOCOL]
            r=subprocess.run(args,capture_output=True,text=True); self.assertEqual(r.returncode,1,r.stderr)
            result=json.loads(r.stdout); self.assertTrue(result['statisticalScreen']); self.assertFalse(result['jointResearchScreen']); self.assertFalse(result['activation'])
            path.write_text('{}'); r=subprocess.run(args,capture_output=True,text=True); self.assertEqual(r.returncode,2); self.assertFalse(json.loads(r.stderr)['activation'])
if __name__=='__main__':unittest.main()
