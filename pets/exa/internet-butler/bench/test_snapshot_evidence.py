import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import train_snapshot_evidence as exp

class SnapshotTests(unittest.TestCase):
    def test_exact_revision_and_field(self):
        a=('one','a'*40,'101010'); b=('two','b'*40,'010101')
        self.assertEqual(exp.label([a,b],'one','a'*40,0,True),0)
        self.assertEqual(exp.label([a,b],'one','a'*40,1,True),1)
        self.assertEqual(exp.label([a,b],'one','b'*40,0,True),2)
        self.assertEqual(exp.label([a,a,b],'one','a'*40,0,True),2)
    def test_family_and_repo_leakage(self):
        for entry in ['dev|family|two|'+'b'*40+'|010101','dev|other|ONE|'+'b'*40+'|010101']:
            with tempfile.TemporaryDirectory() as d:
                p=Path(d)/'data';p.write_text('train|family|one|'+'a'*40+'|101010\n'+entry+'\n')
                with self.assertRaisesRegex(ValueError,'leakage'): exp.read_observations(p)
    def test_matched_curricula(self):
        records=[('one','a'*40,'101010'),('two','b'*40,'010101'),('three','c'*40,'111111')]
        a=exp.curriculum(records,'test',False,93); b=exp.curriculum(records,'test',True,93)
        self.assertEqual(len(a),54)
        self.assertEqual([(x['question'],x['gold'],x['options']) for x in a],[(x['question'],x['gold'],x['options']) for x in b])
        self.assertEqual(sum(x['gold']==[x['unknown']] for x in b),18)
        self.assertEqual(sum(x['source']=='No observation for this exact repository and revision.' for x in b),18)
if __name__=='__main__': unittest.main()
