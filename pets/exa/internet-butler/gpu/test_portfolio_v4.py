import copy
import hashlib
import unittest
from dataclasses import replace
from portfolio_grounding import Scope, Observation, EvidenceIndex, sha
from portfolio_qualification import evaluate, assess_v4


def digest(x):
    return hashlib.sha256(str(x).encode()).hexdigest()


def fixture(groups=1000, per_group=10):
    splits = {k: [{'family': k, 'sourceSha256': digest(k)}] for k in ('train', 'dev', 'cal')}
    splits['test'] = [{'family': f'f{i}', 'sourceSha256': digest(f's{i}')} for i in range(groups)]
    cases, preds = [], []
    for i, source in enumerate(splits['test']):
        for j in range(per_group):
            gold = 'unknown' if j % 5 == 0 else 'supported' if j % 2 == 0 else 'contradicted'
            cid = f'{i}:{j}'; citations = [] if gold == 'unknown' else [digest(cid)]
            cases.append({'id': cid, **source, 'questionSha256': digest('q'+cid), 'gold': gold, 'allowedCitations': citations})
            preds.append({'id': cid, 'verdict': gold, 'citations': citations[:]})
    return {'schema': 'butler.portfolio-v4-eval/v1', 'splits': splits, 'cases': cases}, preds


def record(m, p):
    v = evaluate(m,p)
    return {'schema':'butler.independent-qualification/v1', 'modelSha256':'a'*64, 'protocolSha256':'b'*64, 'receiptSha256':'c'*64,
            **{k:v[k] for k in ('datasetSha256','lockedSplitSha256','sourceManifestSha256','predictionSha256')},
            'labelProvenance':'independent_human_adjudicated','noJevTraining':True,'sourceFamilyDisjoint':True,
            'testUsedForTuning':False,'sourceVerificationUnchanged':True,'privateEgressCount':0,'citationGateFailures':0,
            'accepted':v['knownVerdicts'],'clusters':v['families'],'coverage':v['knownVerdictCoverage'],
            'clusterSelectiveRiskUpper95':.01,'pairedVsJevLower95':0.,'pairedVsBestBaselineLower95':.01,
            'classwiseECE':.01,'unknownRecall':1.,'falseUnknown':0.,'sliceRegressions':0,'batch100P95Ms':10,
            'batch100BudgetMs':100,'kind':'yesno'}


class GroundingTests(unittest.TestCase):
    def setUp(self):
        self.scope = Scope('tenantA','repo','a'*40,'tests','observed_outcome','status')
        raw = 'Testit läpäisty'.encode(); h = sha(raw)
        self.docs = {('tenantA',h):raw}
        self.o = Observation(self.scope,'passed',h,0,len(raw),h)

    def test_exact_and_cross_scope(self):
        i=EvidenceIndex(self.docs,[self.o]); self.assertEqual(i.evaluate(self.scope,'passed')['verdict'],'supported')
        self.assertEqual(i.evaluate(self.scope,'failed')['verdict'],'contradicted')
        for key, value in [('tenant','tenantB'),('entity','other'),('revision','b'*40),('field','build'),('kind','marker'),('unit','count')]:
            with self.subTest(key=key):
                out=i.evaluate(replace(self.scope,**{key:value}),'passed');self.assertEqual(out['verdict'],'unknown');self.assertEqual(out['citations'],[])
        self.assertFalse(i.evaluate(self.scope,'passed')['productionEligible'])

    def test_integrity(self):
        for obs in (replace(self.o,span_sha256='0'*64),replace(self.o,start=True),replace(self.o,end=999),replace(self.o,scope=replace(self.scope,tenant='tenantB'))):
            with self.subTest(obs=obs),self.assertRaises(ValueError):EvidenceIndex(self.docs,[obs])
        with self.assertRaises(ValueError):EvidenceIndex({next(iter(self.docs)):b'other'},[self.o])
        raw=next(iter(self.docs.values())); start=raw.index(b'\xc3')+1
        with self.assertRaises(ValueError):EvidenceIndex(self.docs,[replace(self.o,start=start,span_sha256=sha(raw[start:]))])

    def test_conflict_budget_ranker(self):
        i=EvidenceIndex(self.docs,[self.o,replace(self.o,value='failed')])
        self.assertEqual(i.evaluate(self.scope,'passed',lambda *_: self.fail('ranker called on conflict'))['verdict'],'unknown')
        i=EvidenceIndex(self.docs,[self.o]*257);self.assertEqual(i.evaluate(self.scope,'passed')['verdict'],'abstain')
        i=EvidenceIndex(self.docs,[self.o]);
        for bad in ([float('nan')], [True], [10**1000], [], [0,1]):
            self.assertEqual(i.evaluate(self.scope,'passed',lambda *_:bad)['verdict'],'abstain')
        self.assertEqual(i.evaluate(self.scope,'passed',lambda *_:[0])['verdict'],'supported')


class QualificationTests(unittest.TestCase):
    def test_hypothetical_pass_and_synthetic_refusal(self):
        m,p=fixture();r=record(m,p);o=assess_v4(m,p,r)
        self.assertTrue(o['eligible'],o['failures']);self.assertFalse(o['activation']);self.assertGreater(o['metrics']['familyAccuracyLower95'],.95)
        r['labelProvenance']='synthetic';self.assertFalse(assess_v4(m,p,r)['eligible'])

    def test_not_enough_independent_families(self):
        m,p=fixture(50,200);o=assess_v4(m,p,record(m,p));self.assertIn('v4_accuracy',o['failures']);self.assertEqual(o['metrics']['accuracy'],1.)

    def test_unknown_abstention_and_wrong_citations(self):
        m,p=fixture();p[0]['verdict']='abstain';p[1]['citations']=[];p[2]['verdict']='unknown';v=evaluate(m,p)
        self.assertEqual(v['correct'],9997);self.assertEqual(v['citationGateFailures'],1);self.assertLess(v['unknownRecall'],1)
        self.assertIn('v4_citations',assess_v4(m,p,record(m,p))['failures'])

    def test_pins_and_counts(self):
        m,p=fixture();r=record(m,p);p[0]['verdict']='abstain'
        self.assertIn('evaluation_pins',assess_v4(m,p,r)['failures'])
        r=record(m,p);r['accepted']+=1;self.assertIn('incumbent_scope',assess_v4(m,p,r)['failures'])

    def test_leakage_and_missing_cases(self):
        m,p=fixture(10,10)
        for mutation in ('family','source','same_source_other_family','duplicate_question','missing_prediction','missing_source'):
            a,b=copy.deepcopy(m),copy.deepcopy(p)
            if mutation=='family':a['splits']['train'][0]['family']=a['splits']['test'][0]['family']
            if mutation=='source':a['splits']['cal'][0]['sourceSha256']=a['splits']['test'][0]['sourceSha256']
            if mutation=='same_source_other_family':a['splits']['test'][1]['sourceSha256']=a['splits']['test'][0]['sourceSha256']
            if mutation=='duplicate_question':a['cases'][1]['questionSha256']=a['cases'][0]['questionSha256']
            if mutation=='missing_prediction':b.pop()
            if mutation=='missing_source':a['splits']['test'].append({'family':'extra','sourceSha256':digest('extra')})
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):evaluate(a,b)

if __name__=='__main__':unittest.main()
