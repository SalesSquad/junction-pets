import importlib.util, pathlib, unittest, json
ROOT=pathlib.Path(__file__).resolve().parents[4]
def load(name,path):
 s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
original=load('original',ROOT/'services/provider-pilot/pilot.py'); candidate=load('candidate',pathlib.Path(__file__).with_name('candidate.py'))
class Differential(unittest.TestCase):
 def test_option_acceptance_matrix(self):
  cases=[('openai','gpt-5-mini','a'*40,False),('anthropic','claude-haiku-4-5-20251001','b'*40,True),('bad','x','z',False)]
  for args in cases:
   def accepted(fn):
    try: fn(*args); return True
    except Exception: return False
   self.assertEqual(accepted(original.validate_options),accepted(candidate.validate_options))
 def test_request_core_parity(self):
  for p,m in [('openai','gpt-5-mini'),('anthropic','claude-haiku-4-5-20251001')]:
   endpoint, raw=original.make_request(p,m); a=json.loads(raw); b=candidate.make_request(p,m)
   self.assertTrue(endpoint.startswith('https://')); self.assertEqual(a['model'],b['model']); self.assertNotIn('tools',a); self.assertNotIn('tools',b)
if __name__=='__main__': unittest.main()
