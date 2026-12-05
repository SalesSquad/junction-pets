import copy
import unittest
from reviewed_repair_rows import prepare, digest, SPLITS


def fixture():
    splits, docs = {}, {}
    for i, split in enumerate(SPLITS):
        a, b = f'Family {i}: invalid input refused.', f'Family {i}: deployment not exercised.'
        raw = (a+'\n'+b).encode(); h = digest(raw); docs[h] = raw
        n = len(a.encode()); opts = [{'start':0,'end':n,'sha256':digest(raw[:n])}, {'start':n+1,'end':len(raw),'sha256':digest(raw[n+1:])}]
        splits[split] = [{'id':f'case-{i}', 'family':f'family-{i}', 'review_id':f'review-{i}', 'source_sha256':h, 'claim':'Does the repair reject an invalid input?', 'options':opts, 'gold':[0]}]
    return splits, docs


class Reviews(unittest.TestCase):
    def test_exact_rows(self):
        s,d = fixture(); r = prepare(s,d)
        self.assertEqual(list(r['rows']), list(SPLITS))
        self.assertEqual(r['rows']['train'][0]['gold'], [0])
        self.assertEqual(r['rows']['train'][0]['options'][0], 'Family 0: invalid input refused.')
        self.assertEqual(r['provenance']['train'][0]['source_sha256'], s['train'][0]['source_sha256'])
        self.assertEqual(r['provenance']['train'][0]['options'], s['train'][0]['options'])
        self.assertFalse(r['trainingAdmitted']); self.assertFalse(r['productionEligible'])

    def test_negative_review_not_inferred(self):
        s,d = fixture(); s['train'][0]['gold'] = [1]
        self.assertEqual(prepare(s,d)['rows']['train'][0]['gold'], [1])

    def test_malformed(self):
        for field,value in [('gold',[True]),('gold',[-1]),('gold',[0,0]),('gold',[]),('review_id',''),('family','family-0'),('source_sha256','0'*64)]:
            s,d = fixture(); s['test'][0][field] = value
            with self.subTest(field=field,value=value), self.assertRaises(ValueError): prepare(s,d)

    def test_source_and_span_integrity(self):
        s,d = fixture(); h=s['train'][0]['source_sha256']; d[h] += b'!'
        with self.assertRaises(ValueError): prepare(s,d)
        s,d = fixture(); s['train'][0]['options'][0]['sha256']='0'*64
        with self.assertRaises(ValueError): prepare(s,d)
        s,d = fixture(); s['train'][0]['options'][0]['start']=True
        with self.assertRaises(ValueError): prepare(s,d)

    def test_duplicate_or_leaked(self):
        s,d=fixture(); s['test'][0]['options'][1]=copy.deepcopy(s['test'][0]['options'][0])
        with self.assertRaises(ValueError): prepare(s,d)
        s,d=fixture(); s['test'].append(copy.deepcopy(s['test'][0])); s['test'][1]['id']='different'
        with self.assertRaises(ValueError): prepare(s,d)
        s,d=fixture(); a=s['train'][0]; b=s['test'][0]; b['source_sha256']=a['source_sha256']; b['options']=a['options']
        with self.assertRaises(ValueError): prepare(s,d)

    def test_same_passage_different_document(self):
        s,d=fixture(); row=s['test'][0]; raw=d[row['source_sha256']]; a=d[s['train'][0]['source_sha256']].split(b'\n')[0]; raw=a+b'\n'+raw.split(b'\n')[1]; h=digest(raw); d[h]=raw
        row['source_sha256']=h; row['options'][0]={'start':0,'end':len(a),'sha256':digest(a)}; row['options'][1]={'start':len(a)+1,'end':len(raw),'sha256':digest(raw[len(a)+1:])}
        with self.assertRaisesRegex(ValueError,'cross-split passage'): prepare(s,d)

if __name__ == '__main__': unittest.main()
