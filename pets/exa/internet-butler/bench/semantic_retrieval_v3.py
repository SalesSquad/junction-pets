#!/usr/bin/env python3
"""Exposed-cohort retrieval diagnostic. No production admission or authority."""
import argparse
from collections import Counter
import json
import math
from pathlib import Path
import re
import unittest

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from semantic_retrieval_v2 import fresh_set, pinned_json, variants, require, sha
from portfolio_hybrid_ranker import fusion

TOKEN = re.compile(r'\w+', re.UNICODE)
BUDGET = 20

def tokens(text):
    return TOKEN.findall(text.casefold())

class CorpusLexical:
    """Index document text only, never queries, targets or withheld passages."""
    def __init__(self, passages):
        self.texts = [p['text'] for p in passages]
        self.counts = [Counter(tokens(t)) for t in self.texts]
        self.lengths = np.array([sum(c.values()) for c in self.counts], dtype=float)
        self.avg = max(float(self.lengths.mean()), 1.)
        self.df = Counter(w for c in self.counts for w in c)
        self.char = TfidfVectorizer(analyzer='char_wb', ngram_range=(2,4),
                                   sublinear_tf=True, max_features=100000)
        self.matrix = self.char.fit_transform(self.texts)

    def score(self, query):
        n = len(self.texts)
        bm = np.zeros(n)
        norm = 1.2 * (.25 + .75 * self.lengths / self.avg)
        for word in sorted(set(tokens(query))):
            df = self.df[word]
            if not df:
                continue
            tf = np.array([c[word] for c in self.counts], dtype=float)
            bm += math.log1p((n-df+.5)/(df+.5)) * (2.2*tf)/(tf+norm)
        char = np.asarray(self.matrix.multiply(self.char.transform([query])).sum(1)).ravel()
        return char, bm

def checked_vectors(packet, dataset, manifest_pin, body_pin):
    """External vector receipt, not a proof of actual model execution."""
    require(isinstance(packet,dict) and set(packet)=={
        'schema','manifestSha256','bodiesSha256','model','embeddingSpaceSha256',
        'queries','passages'}, 'vector packet fields')
    require(packet['schema']=='butler.retrieval-v3-vectors/v1' and
            packet['manifestSha256']==manifest_pin and packet['bodiesSha256']==body_pin,
            'vector source binding')
    require(isinstance(packet['model'],str) and 0<len(packet['model'])<=200 and
            isinstance(packet['embeddingSpaceSha256'],str) and
            re.fullmatch(r'[a-f0-9]{64}',packet['embeddingSpaceSha256']),
            'embedding space identity')
    dim = None
    def parse(rows, expected):
        nonlocal dim
        require(isinstance(rows,dict) and set(rows)==expected,'vector IDs')
        out = {}
        for key, raw in rows.items():
            require(isinstance(raw,list) and 1<=len(raw)<=4096 and
                    all(type(v) in (int,float) for v in raw),'vector shape')
            a = np.asarray(raw,dtype=float)
            require(np.isfinite(a).all(),'nonfinite vector')
            require(dim is None or dim==len(a),'mixed vector dimensions')
            dim = len(a)
            scale = float(np.max(np.abs(a)))
            require(scale>0,'zero vector')
            a = a/scale
            out[key] = a/np.linalg.norm(a)
        return out
    q = parse(packet['queries'],{q['id'] for q in dataset['queries']})
    p = parse(packet['passages'],{p['id'] for p in dataset['pool']})
    return q,p

def worst_rank(scores, target):
    require(np.isfinite(scores).all(),'nonfinite score')
    return int(np.count_nonzero(scores>=scores[target]))

def evaluate(dataset, vectors=None):
    """Score only present-target cases. Removed-family variants are not gold unknowns."""
    index = CorpusLexical(dataset["pool"])
    results = {}
    for q, absent, pool in variants(dataset):
        if absent:
            continue
        char,bm = index.score(q['claim'])
        zero = np.zeros(len(pool))
        channels = {'corpusChar':char,'bm25':bm,
                    'lexicalRRF':fusion((char,bm,zero),(.5,.5,0.))}
        if vectors is not None:
            qs,ps = vectors
            dense = np.stack([ps[p['id']] for p in pool]) @ qs[q['id']]
            channels['dense'] = dense
            channels['hybridRRF'] = fusion((char,bm,dense),(.25,.25,.5))
        target = next(i for i,p in enumerate(pool) if p['id']==q['target'])
        for name,scores in channels.items():
            results.setdefault(name,[]).append((q['language'],worst_rank(scores,target)))
    def metrics(rows):
        ranks = [r for _,r in rows]
        return {'n':len(ranks),'hit1':sum(r==1 for r in ranks),
                'recall5':sum(r<=5 for r in ranks),'recall10':sum(r<=10 for r in ranks),
                'recall20':sum(r<=BUDGET for r in ranks),
                'mrr':sum(1/r for r in ranks)/len(ranks),
                'languageHit1':{lang:sum(l==lang and r==1 for l,r in rows) for lang in ('fi','en')}}
    return {name:metrics(rows) for name,rows in results.items()}

def minimum_zero_error_families(risk=.05, alpha=.05, thresholds=1):
    """Necessary, not sufficient, for a one-sided independent-family risk bound."""
    require(0<risk<1 and 0<alpha<1 and type(thresholds) is int and thresholds>=1,
            'invalid risk design')
    return math.ceil(math.log(alpha/thresholds)/math.log1p(-risk))

def export_inputs(dataset, manifest_pin, body_pin):
    return {'schema':'butler.retrieval-v3-inputs/v1',
            'manifestSha256':manifest_pin,'bodiesSha256':body_pin,
            'queries':{q['id']:q['claim'] for q in dataset['queries']},
            'passages':{p['id']:p['text'] for p in dataset['pool']}}

class Tests(unittest.TestCase):
    def setUp(self):
        self.data={'pool':[{'id':'p','family':'a','text':'revision fence'},{'id':'r','family':'b','text':'apple tree'}],
                   'queries':[{'id':'q','family':'a','target':'p','claim':'revision','language':'en'}]}
        self.packet={'schema':'butler.retrieval-v3-vectors/v1','manifestSha256':'m','bodiesSha256':'b',
                     'model':'synthetic only','embeddingSpaceSha256':'a'*64,
                     'queries':{'q':[1,0]},'passages':{'p':[1,0],'r':[0,1]}}

    def test_exact(self):
        self.assertEqual(evaluate(self.data)['bm25']['hit1'],1)
        self.assertEqual(evaluate(self.data,checked_vectors(self.packet,self.data,'m','b'))['dense']['hit1'],1)

    def test_ties(self):
        self.assertEqual(worst_rank(np.array([1.,1.,0.]),0),2)

    def test_source_mismatch(self):
        with self.assertRaises(ValueError):
            checked_vectors(self.packet,self.data,'wrong','b')

    def test_invalid_vectors(self):
        for bad in ([0,0],[1,float('nan')],[1,2,3],[True,1],['1',0]):
            self.packet['passages']['p']=bad
            with self.assertRaises(ValueError):
                checked_vectors(self.packet,self.data,'m','b')

    def test_missing_and_extra(self):
        self.packet['passages']['foreign']=[1,0]
        with self.assertRaises(ValueError):
            checked_vectors(self.packet,self.data,'m','b')

    def test_no_query_fit(self):
        index=CorpusLexical(self.data['pool'])
        self.assertNotIn('foreignword',index.df)
        self.assertTrue(np.all(index.score('foreignword')[1]==0))

    def test_sample_requirements(self):
        self.assertEqual(minimum_zero_error_families(),59)
        self.assertEqual(minimum_zero_error_families(thresholds=9),102)
        self.assertEqual(minimum_zero_error_families(risk=.01),299)
        self.assertEqual(minimum_zero_error_families(risk=.01,thresholds=9),517)

    def test_export_excludes_labels(self):
        packet=export_inputs(self.data,'m','b')
        self.assertEqual(packet['queries'],{'q':'revision'})
        self.assertEqual(packet['passages'],{'p':'revision fence','r':'apple tree'})
        self.assertNotIn('target',packet)

    def test_permutation(self):
        a=evaluate(self.data)
        self.data['pool'].reverse()
        self.assertEqual(a,evaluate(self.data))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for n in ('manifest','bodies','vectors'):
        p.add_argument('--'+n,type=Path)
        p.add_argument('--'+n+'-sha256')
    p.add_argument('--self-test',action='store_true')
    p.add_argument('--export-inputs',action='store_true')
    a=p.parse_args()
    if a.self_test:
        suite=unittest.defaultTestLoader.loadTestsFromTestCase(Tests)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    require(all((a.manifest,a.manifest_sha256,a.bodies,a.bodies_sha256)),'explicit input pins')
    require(bool(a.vectors)==bool(a.vectors_sha256),'explicit vector pin')
    dataset=fresh_set(pinned_json(a.manifest,a.manifest_sha256,128*1024),
                      pinned_json(a.bodies,a.bodies_sha256,2*1024*1024),set())
    if a.export_inputs:
        require(not a.vectors,'export excludes vectors')
        print(json.dumps(export_inputs(dataset,a.manifest_sha256,a.bodies_sha256),ensure_ascii=False,allow_nan=False))
        return 0
    packet=pinned_json(a.vectors,a.vectors_sha256,128*1024*1024) if a.vectors else None
    vectors=checked_vectors(packet,dataset,a.manifest_sha256,a.bodies_sha256) if packet is not None else None
    report={'schema':'butler.retrieval-v3-exposed/v1','manifestSha256':a.manifest_sha256,
            'bodiesSha256':a.bodies_sha256,'vectorsSha256':a.vectors_sha256,
            'model':packet['model'] if packet else None,'embeddingSpaceSha256':packet['embeddingSpaceSha256'] if packet else None,
            'families':len({p['family'] for p in dataset['pool']}),'passages':len(dataset['pool']),
            'metrics':evaluate(dataset,vectors),'labels':'exposed weak span annotations',
            'withheldVariantsExcluded':len(dataset['queries']),
            'minimumAcceptedIndependentFamilies':{'risk05Fixed':minimum_zero_error_families(),
                'risk05NineThresholds':minimum_zero_error_families(thresholds=9)},
            'unknownQualified':False,'productionEligible':False,'trainingAdmitted':False}
    print(json.dumps(report,indent=2,allow_nan=False))
    return 0

if __name__=='__main__':
    raise SystemExit(main())
