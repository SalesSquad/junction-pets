import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
import numpy as np
from portfolio_grounding import EvidenceIndex, Observation, Scope, sha
from portfolio_hybrid_ranker import HybridRanker, fusion, reciprocal_ranks
from typed_encoder import init, save_model


class HybridTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.model = Path(cls.tmp.name) / 'model.json'
        save_model(cls.model, init(92), {'calibration': {'threshold': 1.01}})
        cls.pin = sha(cls.model.read_bytes())
        cls.corpus = ['tests passed', 'build failed', 'testit läpäisty', 'different private event']
        cls.ranker = HybridRanker(cls.corpus, cls.model, cls.pin)

    def fixture(self):
        scope = Scope('a', 'repo', 'a'*40, 'tests', 'outcome', 'status')
        docs, rows = {}, []
        for s, value, text in [(scope, 'pass', 'tests passed'), (scope, 'pass', 'testit läpäisty'),
                               (replace(scope,tenant='b'), 'fail', 'different private event'),
                               (replace(scope,revision='b'*40), 'fail', 'build failed')]:
            raw=text.encode(); h=sha(raw);docs[(s.tenant,h)]=raw
            rows.append(Observation(s,value,h,0,len(raw),h))
        return scope,docs,rows

    def test_exact_scope_before_ranking(self):
        scope,docs,rows=self.fixture(); idx=EvidenceIndex(docs,rows)
        rank=self.ranker.for_question('Läpäisivätkö testit?')
        with patch.object(self.ranker,'channels',wraps=self.ranker.channels) as called:
            out=idx.evaluate(scope,'pass',rank)
            self.assertEqual(out['verdict'],'supported')
            self.assertFalse(out['productionEligible'])
            self.assertEqual(set(out['citations']),set(idx.evaluate(scope,'pass')['citations']))
            self.assertEqual(set(called.call_args.args[1]),{'tests passed','testit läpäisty'})
            self.assertEqual(idx.evaluate(scope,'fail',rank)['verdict'],'contradicted')
            self.assertEqual(idx.evaluate(replace(scope,revision='c'*40),'pass',rank)['verdict'],'unknown')
            self.assertEqual(called.call_count,2)

    def test_conflict_and_budget_precede_rank(self):
        s,d,r=self.fixture(); rank=lambda *_:self.fail('rank called before exact checks')
        self.assertEqual(EvidenceIndex(d,r+[replace(r[0],value='fail')]).evaluate(s,'pass',rank)['verdict'],'unknown')
        self.assertEqual(EvidenceIndex(d,[r[0]]*257).evaluate(s,'pass',rank)['reason'],'scope_budget')

    def test_invalid_channel_abstains(self):
        s,d,r=self.fixture(); idx=EvidenceIndex(d,r)
        with patch.object(self.ranker,'channels',return_value=([1,0],[1,0],[float('nan'),0])):
            self.assertEqual(idx.evaluate(s,'pass',self.ranker.for_question('test'))['reason'],'invalid_ranker')
        for pin in ('0'*64,None):
            with self.assertRaises(ValueError):HybridRanker(self.corpus,self.model,pin)

    def test_equal_scores_and_permutation(self):
        a=np.array([1.,1.,0.]); b=np.array([0.,1.,1.]); c=np.array([0.,0.,0.]); perm=[2,0,1]
        self.assertEqual(reciprocal_ranks(a)[0],reciprocal_ranks(a)[1])
        expected=fusion((a,b,c),(.5,.25,.25))
        np.testing.assert_array_equal(fusion((a[perm],b[perm],c[perm]),(.5,.25,.25)),expected[perm])
        np.testing.assert_array_equal(fusion((c,c,c),(.5,.25,.25)),[1/61]*3)

    def test_strict_inputs(self):
        for w in ((1,1,1),(True,0,0),(.5,.5,float('nan'))):
            with self.assertRaises(ValueError):fusion(([1],[1],[1]),w)
        for c in ([1,2], [True], [float('inf')], ['x'], [[1]]):
            with self.assertRaises(ValueError):fusion(([1],[1],c),(1,0,0))
        for spans in ((), ('x',)*257, (' ',), ['x']):
            with self.assertRaises(ValueError):self.ranker.channels('test',spans)
        for corpus in ([], 'text', [' '], ['text']*4097):
            with self.assertRaises(ValueError):HybridRanker(corpus,self.model,self.pin)

    def test_full_scope_bound(self):
        spans=tuple('test number '+str(i) for i in range(256))
        scores=self.ranker.for_question('test number 255')('pass',spans)
        self.assertEqual(len(scores),256);self.assertTrue(all(np.isfinite(scores)))

if __name__=='__main__':unittest.main()
