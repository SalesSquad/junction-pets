"""Boundary checks motivated by the deterministic generated mutation campaign."""
import unittest
from decision_qualification import assess, rollback, rate, digest
from test_qualification_boundary import valid


class GeneratedBoundaries(unittest.TestCase):
    def test_exact_rate_endpoints_and_nonfinite_values(self):
        for value in (0, 0.0, 1, 1.0):
            self.assertTrue(rate(value))
        for value in (-.001, 1.001, None, False, float("nan"), float("inf"), -float("inf"), "0"):
            self.assertFalse(rate(value))
        self.assertTrue(digest("a"*64))
        for value in (None, 42, False, "a"*63, "A"*64, "a"*64+"\n"):
            self.assertFalse(digest(value))

    def test_invalid_record_never_activates(self):
        for value in (None, [], "", 0, False):
            self.assertEqual(assess(value), {"eligible": False, "failures": ["missing_record"], "activation": False})

    def test_count_types_and_delta_upper_endpoint(self):
        for field in ("accepted", "clusters"):
            for value in (True, 400.0, "400", None):
                self.assertFalse(assess({**valid(), field: value})["eligible"])
        self.assertTrue(assess({**valid(), "pairedVsJevLower95": 1})["eligible"])
        self.assertTrue(assess({**valid(), "batch100P95Ms": 0})["eligible"])

    def test_rollback_boundary_and_missing_inputs(self):
        b = {"coverage": .1, "abstentionRate": .2}
        r = {"audited": 200, "coverage": 0, "abstentionRate": .4,
             "clusterSelectiveRiskUpper95": .05, "citationGateFailures": 0, "privateEgressCount": 0}
        self.assertFalse(rollback(r,b))
        for a,z in ((None,b),(r,None),([],b),(r,[])):
            self.assertTrue(rollback(a,z))
        for value in (200.0, True, None, "200"):
            self.assertTrue(rollback({**r,"audited":value},b))
        for field in ("coverage","abstentionRate","clusterSelectiveRiskUpper95"):
            for value in (None, float("nan"), -1, 2):
                self.assertTrue(rollback({**r,field:value},b))
        for field in ("coverage","abstentionRate"):
            for value in (None, float("nan"), -1, 2):
                self.assertTrue(rollback(r,{**b,field:value}))


if __name__ == "__main__":
    unittest.main()
