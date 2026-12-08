import copy
import unittest
from source_binding_cohort import make_rows


def fixture():
    return [dict(repo=f'owner/repo{i}',commit=f'{i+1:040x}',tree=f'{i+100:040x}',family=f'family{i}',split=s,entries=[dict(path=f'file{j}',blob=f'{i*10+j+1000:040x}',mode=33188) for j in range(4)]) for i,s in enumerate(['train','train','dev','dev','test','test'])]

class CohortTests(unittest.TestCase):
    def test_exact_and_unknown(self):
        rows,n=make_rows(fixture());self.assertEqual(n,0)
        for part in rows.values():
            for r in part:
                self.assertEqual(r['gold']==[r['unknown']],r['kind']=='unknown')
    def test_shared_blob_excluded(self):
        data=fixture();shared=data[0]['entries'][0]['blob'];data[-1]['entries'][0]['blob']=shared
        rows,n=make_rows(data);self.assertEqual(n,1)
        self.assertFalse(any(shared in r['anchor_blobs'] for p in rows.values() for r in p))
    def test_family_and_repo_overlap(self):
        for field in ['family','repo']:
            data=fixture();data[-1][field]=data[0][field]
            with self.assertRaises(ValueError): make_rows(data)
    def test_deterministic_record_order(self):
        data=fixture();self.assertEqual(make_rows(data),make_rows(list(reversed(data))))
    def test_bad_revision_and_mode(self):
        for field,value in [('commit','bad'),('tree','f'*39)]:
            data=fixture();data[0][field]=value
            with self.assertRaises(ValueError):make_rows(data)
        data=fixture();data[0]['entries'][0]['mode']=40960
        with self.assertRaises(ValueError):make_rows(data)
