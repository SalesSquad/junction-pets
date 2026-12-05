import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from reconstruction import execute
class Store:
 def __init__(self): self.r={'created':True};self.ok=True
 def reserve(self,*_): return self.r
 def current(self,_): return self.ok
class Results:
 def __init__(self): self.value=None
 def read(self,_): return self.value
 def save(self,_,value): self.value=value
class Tests(unittest.TestCase):
 def setUp(self): self.item={'sourceCommit':'a'*40,'requestId':'x','envelopeDigest':'b'*64,'handoffsDigest':'c'*64};self.store=Store();self.results=Results()
 def test_complete_then_replay(self):
  calls=[]
  def stage(*args): calls.append(args[0]); return {} if args[0]=='evidence' else {'kind':'public-synthetic-developer-demo'}
  first=execute(self.item,self.store,self.results,stage); self.assertEqual(first['result']['status'],'completed');self.assertFalse(first['result']['chibiHostVerified'])
  self.store.r={'created':False}; replay=execute(self.item,self.store,self.results,stage);self.assertTrue(replay['replayed']);self.assertEqual(calls,['evidence','model'])
 def test_unknown_outcome_refuses_retry(self):
  self.store.r={'created':False}
  with self.assertRaisesRegex(RuntimeError,'NO_AUTOMATIC_RETRY'): execute(self.item,self.store,self.results,lambda *_: {})
 def test_failure_is_scrubbed_and_nonretryable(self):
  result=execute(self.item,self.store,self.results,lambda *_: (_ for _ in ()).throw(RuntimeError('secret')))
  self.assertEqual(result['result']['error'],'STAGE_FAILED_OR_OUTCOME_UNKNOWN');self.assertNotIn('secret',str(result));self.assertFalse(result['result']['automaticRetryAllowed'])
if __name__=='__main__': unittest.main()
