"""Fictional registry identities must remain distinct within each record."""
import random
import re
import unittest
from train_typed_encoder import synthetic

class SyntheticRegistry(unittest.TestCase):
    def test_historical_collision(self):
        seed=25303
        historical=random.Random(seed)
        self.assertEqual(len({historical.randrange(10000,99999) for _ in range(3)}),2)
        row=synthetic("train",1,seed)[0]
        self.assertEqual(len(set(re.findall(r"train-\d{5}",row["source"]))),3)

    def test_all_splits_and_labels(self):
        for split in ("train","dev","cal","test"):
            for row in synthetic(split,512,20261205):
                self.assertEqual(len(set(re.findall(split+r"-\d{5}",row["source"]))),3)
                self.assertEqual(len(row["gold"]),1)
                self.assertTrue(0<=row["gold"][0]<len(row["options"]))

if __name__=="__main__":unittest.main()
