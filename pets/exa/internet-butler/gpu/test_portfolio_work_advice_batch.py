"""Regressions for complete work-batch validation before optional ranking."""
import hashlib
import unittest
from portfolio_grounding import Scope
from portfolio_json_evidence import StructuredEvidence, FieldBinding
from portfolio_work_advice import advise

REV = 'a' * 40


def fixture():
    context = dict(workId='work-fixture', phase='before', tenant='tenant-a',
                   entity='repo-a', revision=REV)
    a = Scope('tenant-a', 'repo-a', REV, 'reviewed', 'receipt', 'count')
    b = Scope('tenant-a', 'repo-a', REV, 'pending', 'receipt', 'count')
    raw = b'{"reviewed": 2, "pending": 1}'
    pin = hashlib.sha256(raw).hexdigest()
    evidence = StructuredEvidence({('tenant-a', pin): raw},
                                  [FieldBinding(a, pin, ('reviewed',)),
                                   FieldBinding(b, pin, ('pending',))])
    claims = [dict(id='reviewed', scope=a, value=2),
              dict(id='pending', scope=b, value=1)]
    return context, evidence, claims


class BatchTests(unittest.TestCase):
    def test_bad_tail_never_calls_ranker(self):
        context, evidence, claims = fixture()
        bad_rows = [dict(claims[1], id='reviewed'),
                    dict(claims[1], id=''),
                    dict(claims[1], scope=Scope('foreign', 'repo-a', REV,
                         'pending', 'receipt', 'count')),
                    dict(claims[1], scope=Scope('tenant-a', 'repo-a', 'b'*40,
                         'pending', 'receipt', 'count')),
                    dict(claims[1], scope=Scope('tenant-a', 'foreign', REV,
                         'pending', 'receipt', 'count')),
                    dict(claims[1], scope=None), None,
                    {'id':'pending', 'scope':claims[1]['scope']},
                    dict(claims[1], extra=True)]
        for bad in bad_rows:
            with self.subTest(bad=bad):
                calls = []
                def ranker(value, spans):
                    calls.append(value)
                    return [0] * len(spans)
                with self.assertRaises(ValueError):
                    advise(context, evidence, [claims[0], bad], ranker=ranker)
                self.assertEqual(calls, [])

    def test_malformed_context_raises_value_error(self):
        context, evidence, claims = fixture()
        for value in ([], {}, 1, None, 'future'):
            with self.subTest(phase=value):
                with self.assertRaises(ValueError):
                    advise(dict(context, phase=value), evidence, claims)

    def test_ranker_cannot_rewrite_submitted_batch(self):
        context, evidence, claims = fixture()
        calls = []
        def ranker(value, spans):
            calls.append(value)
            if len(calls) == 1:
                claims[1]['id'] = 'rewritten'
                claims[1]['value'] = 999
                claims.clear()
                context['phase'] = 'after'
            return [0] * len(spans)
        result = advise(context, evidence, claims, ranker=ranker)
        self.assertEqual([x['id'] for x in result['claims']], ['reviewed', 'pending'])
        self.assertEqual([x['verdict'] for x in result['claims']], ['supported'] * 2)
        self.assertEqual(result['phase'], 'before')
        self.assertEqual(calls, ['2', '1'])
        self.assertEqual(result['authorization'], 'none')

    def test_supported_contradicted_unknown_abstain_unchanged(self):
        for phase in ('before', 'during', 'after'):
            context, evidence, claims = fixture()
            context['phase'] = phase
            claims[1]['value'] = 0
            unknown = Scope('tenant-a', 'repo-a', REV, 'missing', 'receipt', 'count')
            claims += [dict(id='missing', scope=unknown, value=1),
                       dict(id='unsupported', scope=claims[0]['scope'], value=1.5)]
            result = advise(context, evidence, claims, ranker=lambda v,s:[0]*len(s))
            self.assertEqual([x['verdict'] for x in result['claims']],
                             ['supported', 'contradicted', 'unknown', 'abstain'])
            self.assertEqual(result['reviewRequired'], ['pending','missing','unsupported'])
            self.assertTrue(result['advisoryOnly'])
            self.assertFalse(result['productionEligible'])
            self.assertFalse(result['activation'])
            self.assertEqual(result['authorization'], 'none')

    def test_valid_batch_limit_and_order(self):
        context, evidence, claims = fixture()
        claims = [dict(claims[i % 2], id=str(i)) for i in range(32)]
        result = advise(context, evidence, claims)
        self.assertEqual([x['id'] for x in result['claims']], [str(i) for i in range(32)])
        with self.assertRaises(ValueError):
            advise(context, evidence, claims + [dict(claims[0], id='33')])

if __name__ == '__main__':
    unittest.main()
