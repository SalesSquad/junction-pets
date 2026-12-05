import copy,importlib.util,sys,unittest
from pathlib import Path
HERE=Path(__file__).parent;sys.path.insert(0,str(HERE));import candidate
ROOT=HERE.parents[3];spec=importlib.util.spec_from_file_location('original',ROOT/'solutions/bahn-freight-optimizer/optimizer.py');original=importlib.util.module_from_spec(spec);spec.loader.exec_module(original)
class Frozen(unittest.TestCase):
 def setUp(self):
  self.s=original.scenario(11,8,1);r=self.s['requests'][0];r['note']='';r['legs'][0]['roadMinutes']=60;r['legs'][0]['delivery']['window'][1]=1600;r['options']['same_day']['deadline']=1600
 def test_quote_differential(self):
  a=original.recommend(copy.deepcopy(self.s))['rows'][0];b=candidate.recommend(self.s)['rows'][0]
  for k in ('decision','recommendation','alternatives','reasons','idempotencyKey'):self.assertEqual(b[k],a[k])
 def test_abstain_negative_differential(self):
  for mutation in ('low','cancel','note'):
   s=copy.deepcopy(self.s)
   if mutation=='low':
    for d in s['drivers']:d['reliabilityBps']=8900
   elif mutation=='cancel':s['requests'][0]['status']='cancelled'
   else:s['requests'][0]['note']='payment later'
   self.assertEqual(candidate.recommend(s)['rows'][0]['decision'],original.recommend(s)['rows'][0]['decision'])
 def test_strict_top_schema(self):
  s=copy.deepcopy(self.s);s['extra']=1
  with self.assertRaises(ValueError):candidate.recommend(s)
if __name__=='__main__':unittest.main()
