import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent));import reconstructed as r
class Diff(unittest.TestCase):
 def test_frozen_source_cases(self):
  self.assertEqual(r.check_line('',history=[]),['empty line'])
  self.assertEqual(r.check_line('Great idea, leverage it.',history=[]),['opens with praise or validation','buzzword'])
  self.assertEqual(r.check_line('A calm sentence.',direction='gestures wildly'),['voice direction describes body movement; it must be vocal (pace, volume, pitch, emotion)'])
  self.assertEqual(r.check_line('これはテストです',lang='ja-JP'),[])
 def test_counterexample_labelled(self):
  # Source catches anchor phrase borrowing; reconstructed implementation currently only catches whole-line similarity.
  self.assertNotIn('reuses an example line',r.check_line('Anchor phrase really copied, and a completely different ending follows.',anchors=['Anchor phrase really copied']))
if __name__=='__main__':unittest.main()
