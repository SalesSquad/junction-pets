import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
import numpy as np
from reconstruct_repair_packet import reconstruct
from train_repair_span_diagnostic import load_packet, measure, enc


def sha(b):
    return hashlib.sha256(b).hexdigest()


def fixture():
    rows, bodies = [], {}
    for i, split in enumerate(('train','dev','cal','test')):
        repo=f'SalesSquad/repo-{i}'
        a=f'Verified {i} repair.'; b=f'Unverified {i} release.'
        # Astral character tests UTF-16 offsets, not Python codepoint offsets.
        text='🧪 '+a+' / '+b
        start_a=3; start_b=start_a+len(a)+3
        head=f'{i+1:040x}'
        rows.append({'repo':repo,'pr':1,'head':head,'split':split,'sha256':sha((a+'\n'+b).encode()),
          'spans':[[start_a,len(a),sha(a.encode())],[start_b,len(b),sha(b.encode())]],
          'claims':[[f'case-{i}',f'Which repair {i}?',1,True]]})
        bodies[repo+'#1']={'head':head,'body':text}
    return rows,bodies


class Diagnostic(unittest.TestCase):
    def test_roundtrip(self):
        rows,bodies=fixture(); raw=reconstruct(rows,bodies)
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'packet.json'; p.write_bytes(raw)
            result=load_packet(p,sha(raw))
            self.assertEqual(len(result['rows']['test']),1)
            self.assertEqual(result['rows']['test'][0]['gold'],[1])
            self.assertFalse(result['trainingAdmitted'])
            with self.assertRaises(ValueError): load_packet(p,'0'*64)

    def test_changed_body_or_head(self):
        rows,bodies=fixture(); key=rows[0]['repo']+'#1'
        changed=copy.deepcopy(bodies); changed[key]['head']='0'*40
        with self.assertRaisesRegex(ValueError,'head'): reconstruct(rows,changed)
        changed=copy.deepcopy(bodies); changed[key]['body']=changed[key]['body'].replace('Verified','Modified')
        with self.assertRaisesRegex(ValueError,'digest'): reconstruct(rows,changed)

    def test_ties_not_correct(self):
        rows,bodies=fixture(); raw=reconstruct(rows,bodies)
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'packet.json'; p.write_bytes(raw); data=enc.pack(load_packet(p,sha(raw))['rows']['test'])
            self.assertEqual(measure(np.array([0.,0.]),data)['strictCorrect'],0)
            self.assertEqual(measure(np.array([0.,1.]),data)['strictCorrect'],1)
            self.assertEqual(measure(np.array([1.,0.]),data)['strictCorrect'],0)

    def test_duplicate_json(self):
        rows,bodies=fixture(); raw=reconstruct(rows,bodies)
        raw=raw.replace(b'{\n',b'{\n  "schema": "duplicate",\n',1)
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'packet.json'; p.write_bytes(raw)
            with self.assertRaisesRegex(ValueError,'duplicate'): load_packet(p,sha(raw))

if __name__=='__main__': unittest.main()
