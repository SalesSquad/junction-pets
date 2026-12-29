import unittest
from temporal_association import (Detection, Query, FAMILIES, datasets, make_mask, pair_features,
    decide, metrics, qualify, FEATURES)


class TemporalAssociationTests(unittest.TestCase):
    def test_exact_translation_oracle(self):
        # A different hand-drawn oracle than the experiment generator.
        a=Detection(frozenset({(4,4),(4,5),(5,4),(5,5)}),(0.2,0.3,0.4))
        b=Detection(frozenset({(6,4),(6,5),(7,4),(7,5)}),a.color)
        c=Detection(frozenset({(8,4),(8,5),(9,4),(9,5)}),a.color)
        self.assertEqual(pair_features(a,b,c),(0,1,1,1,1))
        self.assertEqual(len(make_mask(10,10,2,"box")),25)
        self.assertEqual(len(make_mask(10,10,2,"diamond")),13)

    def test_ambiguity_absence_invalid_and_false_proposal(self):
        self.assertIsNone(decide([.95,.95],.5,0))
        self.assertIsNone(decide([.95,.94],.5,.025))
        self.assertIsNone(decide([],0,0))
        self.assertEqual(decide([.5,.9],.8,.1),1)
        with self.assertRaises(ValueError): decide([float("nan")],.5,0)
        q=Query("independent",1,(),None)
        m=metrics([q],[(.99,)],.8,0)
        self.assertEqual((m["wrongProposal"],m["absenceFalseProposal"]),(1,1))

    def test_group_disjoint_and_actual_fit(self):
        families=[{family for family,_ in rows} for rows in FAMILIES.values()]
        self.assertTrue(all(not families[i]&families[j] for i in range(3) for j in range(i)))
        rows=[datasets(s) for s in FAMILIES]
        self.assertTrue(all(any(q.truth is None for q in group) for group in rows))
        result=qualify()
        self.assertNotEqual(result["training"]["initialWeightSha256"],result["training"]["trainedWeightSha256"])
        self.assertEqual(result["model"]["featureNames"],list(FEATURES))
        self.assertTrue(all(a["calibration"]["wrongProposal"]==0 for a in result["arms"].values()))
        self.assertFalse(any(result[k] for k in ("nativeMlxQualified","physicalIdentityVerified",
                                                  "actionAuthorized","productionActivationAuthorized")))
        for arm in result["arms"].values():
            m=arm["holdout"]
            self.assertEqual(m["queries"],sum(m[k] for k in ("correctProposal","wrongProposal","abstainPresent","abstainAbsent")))
        self.assertEqual(result,qualify())  # exact deterministic replay, not an independent external oracle


if __name__=="__main__":
    unittest.main()
