import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from reconstruction import strict_json,HarnessError
class ParserTests(unittest.TestCase):
 def test_duplicate_keys_rejected(self):
  with self.assertRaisesRegex(HarnessError,'duplicate_json_key'): strict_json('{"x":1,"x":2}')
 def test_nonfinite_rejected(self):
  with self.assertRaisesRegex(HarnessError,'nonfinite_json'): strict_json('{"x":NaN}')
 def test_unicode_and_nested_valid(self): self.assertEqual(strict_json('{"x":["ä",true]}'),{'x':['ä',True]})
if __name__=='__main__': unittest.main()
