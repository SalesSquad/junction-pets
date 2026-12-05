import hashlib
from pathlib import Path
import tempfile
import unittest
from dataclasses import replace
import numpy as np
from scipy.special import logsumexp
from portfolio_grounding import Scope, Observation, EvidenceIndex, encoder_span_ranker, sha
from typed_encoder import init, save_model, prepare_source, score_prepared
from typed_shadow import compile_question


class EncoderRankerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'model.json'
        self.p = init(91)
        save_model(self.path, self.p, {'calibration': {'yesno': {'threshold': 1.01, 'temperature': 1.0}}})
        self.pin = hashlib.sha256(self.path.read_bytes()).hexdigest()
        self.scope = Scope('t', 'repo', 'a'*40, 'tests', 'outcome', 'status')
        self.docs, self.obs = {}, []
        for text in ['Test suite recorded passed.', 'Build passed; tests also passed.', 'The test run completed without failures.']:
            raw = text.encode(); h = sha(raw)
            self.docs[('t', h)] = raw
            self.obs.append(Observation(self.scope, 'passed', h, 0, len(raw), h))

    def test_exact_scoring_and_citation_order(self):
        rank = encoder_span_ranker('Did tests pass?', self.path, self.pin)
        ordered = sorted(self.obs, key=lambda x: x.source_sha256)
        spans = tuple(self.docs[('t', x.source_sha256)].decode() for x in ordered)
        q = compile_question({'name':'rank','kind':'yesno','instructions':'Did tests pass?\nClaimed value: passed'})
        expected = []
        for span in spans:
            z = score_prepared(self.p, prepare_source(self.p,span),span,q['question'],q['options'])
            expected.append(float(logsumexp(z[:2])-z[2]))
        np.testing.assert_array_equal(list(rank('passed',spans)),expected)
        idx = EvidenceIndex(self.docs,self.obs)
        out = idx.evaluate(self.scope,'passed',rank)
        want = [o.source_sha256 for _,o in sorted(zip(expected,ordered),key=lambda x:-x[0])]
        self.assertEqual([x[0] for x in out['citations']],want)
        self.assertEqual(out['verdict'],'supported'); self.assertFalse(out['productionEligible'])
        self.assertEqual(idx.evaluate(self.scope,'failed',rank)['verdict'],'contradicted')

    def test_scope_and_conflict_do_not_invoke_ranker(self):
        rank = lambda *_: self.fail('out-of-scope ranking')
        idx = EvidenceIndex(self.docs,self.obs)
        self.assertEqual(idx.evaluate(replace(self.scope,revision='b'*40),'passed',rank)['verdict'],'unknown')
        self.assertEqual(EvidenceIndex(self.docs,self.obs+[replace(self.obs[0],value='failed')]).evaluate(self.scope,'passed',rank)['verdict'],'unknown')

    def test_pin_and_budget(self):
        for pin in (None, '0'*64):
            with self.assertRaises(ValueError): encoder_span_ranker('question',self.path,pin)
        rank = encoder_span_ranker('x'*6000,self.path,self.pin)
        self.assertEqual(EvidenceIndex(self.docs,self.obs).evaluate(self.scope,'passed',rank)['verdict'],'abstain')
        self.path.write_bytes(self.path.read_bytes()+b' ')
        with self.assertRaises(ValueError): encoder_span_ranker('question',self.path,self.pin)

if __name__ == '__main__': unittest.main()
