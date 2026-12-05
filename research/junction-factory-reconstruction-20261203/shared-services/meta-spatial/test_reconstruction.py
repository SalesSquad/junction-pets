import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from reconstruction import validate_request
class ContractTests(unittest.TestCase):
 def test_find_and_inspect(self):
  self.assertEqual(validate_request({'schemaVersion':1,'requestId':'r','sessionId':'s','mode':'find','query':'lamp'})['mode'],'find')
  self.assertEqual(validate_request({'schemaVersion':1,'requestId':'r','sessionId':'s','mode':'inspect','query':'lamp','observationRef':'o','observationSha256':'a'*64})['mode'],'inspect')
 def test_reject_invalid_and_extra_authority_fields(self):
  base={'schemaVersion':1,'requestId':'r','sessionId':'s','mode':'find','query':'lamp'}
  for x in ({**base,'targetId':'x'},{**base,'observationRef':'o'},{**base,'query':' x'}, {**base,'schemaVersion':2}):
   with self.assertRaisesRegex(ValueError,'INVALID_INPUT'): validate_request(x)
if __name__=='__main__': unittest.main()
