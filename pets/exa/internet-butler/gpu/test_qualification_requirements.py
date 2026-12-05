"""Independent requirement-boundary cases; never grant model activation."""
import unittest
from decision_qualification import assess, rollback
from test_qualification_boundary import valid


class QualificationRequirements(unittest.TestCase):
    def test_pins_each_required_and_well_formed(self):
        for field in ('modelSha256', 'sourceManifestSha256', 'datasetSha256',
                      'lockedSplitSha256', 'protocolSha256', 'receiptSha256'):
            for value in (None, '', 'g'*64, 'a'*63):
                with self.subTest(field=field, value=value):
                    result = assess({**valid(), field: value})
                    self.assertFalse(result['eligible'])
                    self.assertIn('source_pins', result['failures'])
                    self.assertIs(result['activation'], False)

    def test_independent_authority_each_required(self):
        for field, value, reason in (
            ('schema', 'other', 'schema'),
            ('labelProvenance', 'synthetic', 'independent_labels'),
            ('noJevTraining', False, 'independent_labels'),
            ('sourceFamilyDisjoint', False, 'holdout'),
            ('testUsedForTuning', True, 'holdout'),
            ('sourceVerificationUnchanged', False, 'authority_privacy'),
            ('privateEgressCount', 1, 'authority_privacy'),
            ('citationGateFailures', 1, 'authority_privacy'),
            ('sliceRegressions', 1, 'slice_regressions'),
        ):
            with self.subTest(field=field):
                result = assess({**valid(), field: value})
                self.assertFalse(result['eligible'])
                self.assertIn(reason, result['failures'])
                self.assertIs(result['activation'], False)

    def test_numeric_requirements_immediately_outside_boundaries(self):
        for field, value, reason in (
            ('accepted', 399, 'sample_size'), ('clusters', 49, 'sample_size'),
            ('coverage', .695, 'coverage'), ('clusterSelectiveRiskUpper95', .055, 'selective_risk'),
            ('pairedVsJevLower95', -.035, 'jev_noninferiority'),
            ('pairedVsBestBaselineLower95', 0, 'baseline'), ('classwiseECE', .055, 'calibration'),
            ('unknownRecall', .795, 'unknown'), ('falseUnknown', .105, 'unknown'),
            ('batch100P95Ms', 101, 'latency'), ('batch100P95Ms', -1, 'latency'),
        ):
            with self.subTest(field=field):
                result = assess({**valid(), field: value})
                self.assertFalse(result['eligible'])
                self.assertIn(reason, result['failures'])
        result = assess({**valid(), 'batch100P95Ms': 0, 'batch100BudgetMs': 0})
        self.assertFalse(result['eligible'])
        self.assertIn('latency', result['failures'])

    def test_injection_requires_both_bounds_and_fields(self):
        r = {**valid(), 'kind': 'injection', 'fnrUpper95': .05, 'fpr': .02}
        self.assertTrue(assess(r)['eligible'])
        for field, value in (('fnrUpper95', .055), ('fpr', .025),
                             ('fnrUpper95', None), ('fpr', None)):
            with self.subTest(field=field, value=value):
                result = assess({**r, field: value})
                self.assertFalse(result['eligible'])
                self.assertIn('injection', result['failures'])

    def test_exact_acceptable_boundaries(self):
        r = {**valid(), 'accepted': 400, 'clusters': 50, 'coverage': .70,
             'clusterSelectiveRiskUpper95': .05, 'pairedVsJevLower95': -.03,
             'pairedVsBestBaselineLower95': .0001, 'classwiseECE': .05,
             'unknownRecall': .80, 'falseUnknown': .10, 'batch100P95Ms': 100}
        self.assertEqual(assess(r), {'eligible': True, 'failures': [], 'activation': False})

    def test_rollback_independent_faults(self):
        b = {'coverage': .8, 'abstentionRate': .2}
        r = {'audited': 200, 'coverage': .8, 'abstentionRate': .2,
             'clusterSelectiveRiskUpper95': .04, 'citationGateFailures': 0,
             'privateEgressCount': 0}
        self.assertFalse(rollback(r, b))
        for field, value in (('audited', 199), ('clusterSelectiveRiskUpper95', .055),
                             ('coverage', .65), ('abstentionRate', .5),
                             ('citationGateFailures', 1), ('privateEgressCount', 1)):
            with self.subTest(field=field):
                self.assertTrue(rollback({**r, field: value}, b))


if __name__ == '__main__':
    unittest.main()
