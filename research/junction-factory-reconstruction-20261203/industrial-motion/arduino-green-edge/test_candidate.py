import importlib.util,json,subprocess,unittest
from pathlib import Path
import candidate as c
ROOT=Path(__file__).parents[4]; ORIGINAL=ROOT/'solutions/arduino-green-edge/core.mjs'
def original(case):
    script="import {evaluate,initialState} from '"+str(ORIGINAL)+"';const x="+json.dumps(case)+";console.log(JSON.stringify(evaluate(x.sample,x.state??initialState(),x.options)))"
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',script],text=True))
def sample(at=1000,**kw):return {'at':at,'temperature':28,'humidity':48,'occupancy':4,'lux':180,'connected':True,**kw}
class Frozen(unittest.TestCase):
 def test_decisions_differential(self):
  cases=[(sample(),None,{'now':1000,'optIn':True}), (sample(1001,connected=False),None,{'now':1001,'optIn':True}), (sample(1001),{'fan':False,'light':False,'pending':'true:true','count':1,'lastAt':1000,'lastDigest':None},{'now':1001,'optIn':True}), (sample(),None,{'now':1000,'optIn':False,'override':'off'})]
  for s,st,o in cases:
   got=c.evaluate(s,st,now=o['now'],opt_in=o['optIn'],override=o.get('override','auto')); ref=original({'sample':s,'state':st,'options':o})
   self.assertEqual((got['decision'],got.get('action')),(ref['decision'],ref.get('action')))
 def test_negative_and_accounting(self):
  self.assertEqual(c.evaluate(sample(1000,occupancy=.5),now=1000,opt_in=True)['decision'],'HOLD')
  l={'intervals':[],'estimatedBaselineKWh':0,'estimatedScenarioKWh':0}; a=c.account(l,0,10000,60,20)
  self.assertAlmostEqual(a['estimatedAvoidedKWh'],40/360000)
  with self.assertRaises(ValueError):c.account(a,1,9000,1,1)
if __name__=='__main__':unittest.main()
