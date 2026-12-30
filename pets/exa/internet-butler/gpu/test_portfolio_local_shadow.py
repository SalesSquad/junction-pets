from dataclasses import replace
from pathlib import Path
from unittest import TestCase, mock
from portfolio_rag_advice import rag_advice
from test_portfolio_rag_advice import RAGAdviceTests, MODEL, MODEL_PIN

class LocalShadowTests(TestCase):
    def setUp(self):
        self.f=RAGAdviceTests();self.f.setUp()
    def call(self, *, bindings=None, claims=None, docs=None, path=MODEL, pin=MODEL_PIN, **extra):
        f=self.f;raw,digest=f.seal()
        return rag_advice(f.context,f.task,raw,digest,f.snapshot,f.pins,
            f.docs if docs is None else docs,f.bindings if bindings is None else bindings,
            f.claims if claims is None else claims,shadow_model_path=path,shadow_model_sha256=pin,**extra)
    def test_real_checkpoint_and_owner_verification(self):
        exact=self.f.run_advice();out=self.call();s=out['localDecisionShadow'];v=out['decisionVerification']
        self.assertEqual(out['claims'],exact['claims']);self.assertEqual(s['scoredClaims'],2)
        self.assertEqual(s['modelLoads'],1);self.assertEqual(s['modelBatches'],2)
        self.assertEqual(s['claims'][2]['status'],'source_held');self.assertEqual(s['withheld'],3)
        self.assertEqual(v['threshold'],1.01);self.assertTrue(all(c['verdict']=='abstain' for c in v['claims']))
        self.assertEqual(v['authorization'],'none');self.assertFalse(v['activation'])
    def test_missing_model_keeps_exact_owner_result(self):
        out=self.call(path=Path('/nonexistent/owner-model.json'));s=out['localDecisionShadow']
        self.assertEqual(s['modelLoads'],0);self.assertEqual(s['modelBatches'],0);self.assertEqual(s['failedBatches'],2)
        self.assertEqual(out['claims'],self.f.run_advice()['claims'])
        self.assertTrue(all(c['verdict']=='abstain' for c in out['decisionVerification']['claims']))
    def test_stale_or_conflicting_never_loads_model(self):
        f=self.f
        with mock.patch('portfolio_local_shadow.EncoderBackend',side_effect=AssertionError('unexpected model')) as ctor:
            out=self.call(bindings=[replace(f.bindings[0],revision='d'*40)],claims=f.claims[:1]);self.assertEqual(out['localDecisionShadow']['modelBatches'],0)
            b=replace(f.bindings[1],scope=f.claims[0]['scope']);out=self.call(bindings=[f.bindings[0],b],claims=f.claims[:1]);self.assertEqual(out['localDecisionShadow']['modelBatches'],0)
            ctor.assert_not_called()
    def test_duplicate_source_batches_distinct_claims(self):
        f=self.f; claims=[f.claims[0],{**f.claims[0],'id':'second','value':'different'}]
        out=self.call(bindings=f.bindings[:1],claims=claims);s=out['localDecisionShadow']
        self.assertEqual(s['scoredClaims'],2);self.assertEqual(s['modelBatches'],1);self.assertEqual(s['withheld'],2)
        self.assertNotEqual(s['claims'][0]['claimSha256'],s['claims'][1]['claimSha256'])
        self.assertEqual(s['claims'][0]['requestSha256'],s['claims'][1]['requestSha256'])
    def test_shadow_cannot_inherit_external_calibration(self):
        for kw in ({'reviewed_calibration':{}},{'decision_proposals':[]},{'decision_model_sha256':MODEL_PIN}):
            with self.assertRaises(ValueError):self.call(**kw)
        with self.assertRaises(ValueError):self.call(pin=None)
        with self.assertRaises(ValueError):self.call(pin='z'*64)
    def test_tampered_source_refused_before_model(self):
        f=self.f
        with mock.patch('portfolio_local_shadow.EncoderBackend') as ctor:
            with self.assertRaises(ValueError):self.call(docs=[replace(f.docs[0],raw=f.docs[0].raw+b' '),f.docs[1]])
            ctor.assert_not_called()
    def test_unsupported_scalar_keeps_existing_abstention(self):
        f=self.f
        with mock.patch('portfolio_local_shadow.EncoderBackend') as ctor:
            out=self.call(bindings=f.bindings[:1],claims=[{**f.claims[0],'value':None}])
            self.assertEqual(out['claims'][0]['verdict'],'abstain')
            self.assertEqual(out['localDecisionShadow']['claims'][0]['status'],'source_held')
            ctor.assert_not_called()
    def test_no_default_model_or_provider(self):
        self.assertNotIn('localDecisionShadow',self.f.run_advice())
