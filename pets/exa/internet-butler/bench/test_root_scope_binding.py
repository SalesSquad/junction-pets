import unittest
import numpy as np
from train_root_scope_binding import *
class ScopeTests(unittest.TestCase):
    def setUp(self):
        self.obs={"train":[("g","x","a"*40,[True,False,True,False,True,False])]}
        self.index=index_observations(self.obs)
        self.rows=rows(self.obs["train"],"train",1)
    def test_oracle_and_no_label_access(self):
        for r in self.rows:
            self.assertIn(oracle(r,self.index),r["gold"])
            clean={k:v for k,v in r.items() if k not in ("gold","cls","field","kind","unknown")}
            self.assertEqual(bind(r,self.index),bind(clean,self.index))
    def test_unknown_revision_and_unrecognized_query(self):
        for patch in ({"revision":"b"*40},{"repo":"y"},{"question":"Tests passed?"}):
            r=dict(self.rows[0],**patch)
            self.assertEqual(r["options"][oracle(r,self.index)],OPT[2])
    def test_ties_not_correct(self):
        b=enc.pack(self.rows);m=strict(np.zeros(len(b["g"])),b)
        self.assertEqual(m["correct"],0);self.assertEqual(m["ties"],len(self.rows));self.assertEqual(m["answered"],0)
    def test_outcome_boundary(self):
        for r in self.rows:
            if r["kind"]=="outcome":self.assertEqual(r["options"][oracle(r,self.index)],OPT[2])
    def test_duplicate_rejected(self):
        with self.assertRaises(ValueError):index_observations({"train":self.obs["train"]*2})
if __name__=="__main__":unittest.main()
