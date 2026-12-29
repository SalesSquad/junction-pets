#!/usr/bin/env python3
"""Replay prior Butler weights on exposed V3 cohort. Research only; no promotion."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import unittest

import numpy as np
from semantic_retrieval_v2 import fresh_set, pinned_json, require, sha, enc, PROMPT
from semantic_retrieval_v3 import checked_vectors, CorpusLexical, worst_rank
from portfolio_hybrid_ranker import fusion, reciprocal_ranks

# Each path is an explicit observed checkpoint with its historical receipt pin.
CANDIDATES = (
 ('semantic','butler-consolidation-20261205-0554/warm.json','aec6f114f3d85bf77f963661617b1251f886da9711f531e2658b28acdf130323'),
 ('contract','butler-contractnli-continuation-20261205-0358/initial/hard-20261205.json','05f3324ba789655298393ef268f6ab045604d0279792377a0ea8cb8f4699a8a8'),
 ('contract','butler-contractnli-continuation-20261205-0358/initial/hard-20261206.json','375604a901778e5d4dffe0f6e9a2b704beba5405e38ebc5166ce614320e4139d'),
 ('contract','butler-contractnli-continuation-20261205-0358/initial/random-20261205.json','c9b028cba6e144ae60c99c8718f9deddff17c45196e5d9999826426a42f0f2d6'),
 ('contract','butler-contractnli-continuation-20261205-0358/initial/random-20261206.json','d4a1b9d0028222b27b1dbbcf575eaa5e589fc93557ef1afc738c28804187bfa0'),
 ('contract','butler-contractnli-continuation-20261205-0358/replay/mixed25-20261205.json','b3e90d493314888514ba928ce8171f1810786b296a94aee023856cd7b94dccee'),
 ('contract','butler-contractnli-continuation-20261205-0358/replay/mixed25-20261206.json','3f499d33e497af3b2f1c7e8930a49d09d144f1d5d2f3e48e7abc55110c9472f4'),
 ('contract','butler-contractnli-continuation-20261205-0358/replay/random-20261205.json','4410ad4955563b313a423e2b831a836a527ca18090012cd2f72f540fdaca43c2'),
 ('contract','butler-contractnli-continuation-20261205-0358/replay/random-20261206.json','2a34910f8a84730e0a19916904f2542d9984ff547288251445401f292fc09eb8'),
 ('scope','butler-root-scope-binding-20261205-0430/current/scratch.json','d3301ee18df53e21219ff69fa11e20c952b31f614274745f9ad335efd2402120'),
 ('scope','butler-root-scope-binding-20261205-0430/current/warm.json','bff3f55f51b8fd5256671875aa64104c00d6d5659dc60ff304a890a21dd9c6ac'),
 ('scope','butler-root-scope-binding-20261205-0430/prior/scratch.json','79f40b75a27069d826b513bd5ee79755602f5aa3ae5a042cb91fc38587f5b79c'),
 ('scope','butler-root-scope-binding-20261205-0430/prior/warm.json','c235b14d1b581d9e224d7a345a4345b184006eb28d075c6e6d636eb10c75a854'),
 ('semantic','butler-semantic-ensemble-20261205-0437/warm.json','aec6f114f3d85bf77f963661617b1251f886da9711f531e2658b28acdf130323'),
 ('span','butler-span-pair-diagnostic-20261205/scratch.json','a733cc27012b4e9ce0b7cc5bdc1c3b8e3bbe6a7b56cf8a52b0936fb595de9ea2'),
 ('span','butler-span-pair-diagnostic-20261205/warm.json','be2f6b027160a1132dba9596a973f148a28ed236f2ef6c300d08925aad42b86d'),
)

def unique(candidates):
    seen={}
    for family,path,pin in candidates:
        if pin in seen:
            require(seen[pin][0]==family,'same model in different groups')
        else:
            seen[pin]=(family,path,pin)
    return list(seen.values())

def score_model(job):
    root, item, data=job
    group,rel,pin=item
    path=root/rel
    receipt=(path.parent/'receipt.json').read_bytes()
    require(len(receipt)<=4*1024*1024 and pin.encode() in receipt,'historical pin absent')
    p,_=enc.load_model(path,expected_sha256=pin)
    texts=[r['text'] for r in data['pool']]
    scores=[]
    for q in data['queries']:
        claim=q['claim']
        row=enc.score_prepared(p,enc.prepare_source(p,claim),claim,PROMPT,texts)
        require(row.shape==(len(texts),) and np.isfinite(row).all(),'invalid scores')
        scores.append(row.astype(float))
    return {'group':group,'path':rel,'modelSha256':pin,'historicalReceiptSha256':sha(receipt)},np.stack(scores)

def rrf(rows):
    return np.stack([reciprocal_ranks(r) for r in rows])

def metrics(scores,targets,langs):
    ranks=[worst_rank(row,t) for row,t in zip(scores,targets,strict=True)]
    return {'hit1':sum(r==1 for r in ranks),'recall5':sum(r<=5 for r in ranks),
            'recall10':sum(r<=10 for r in ranks),'recall20':sum(r<=20 for r in ranks),
            'mrr':sum(1/r for r in ranks)/len(ranks),
            'languageHit1':{l:sum(r==1 and lang==l for r,lang in zip(ranks,langs,strict=True)) for l in ('en','fi')}}

def group_fusion(models):
    groups={}
    for meta,scores in models:
        groups.setdefault(meta['group'],[]).append(rrf(scores))
    require(bool(groups),'no groups')
    return {g:np.mean(rows,axis=0) for g,rows in groups.items()}

class Tests(unittest.TestCase):
    def test_duplicates(self):
        self.assertEqual(len(unique(CANDIDATES)),15)
        with self.assertRaises(ValueError):
            unique([('a','x','pin'),('b','y','pin')])
    def test_group_balance(self):
        a=np.array([[3.,1.]])
        b=np.array([[1.,3.]])
        g=group_fusion([({'group':'a'},a),({'group':'a'},a),({'group':'b'},b)])
        np.testing.assert_array_equal(g['a'],rrf(a))
        self.assertEqual(worst_rank(np.mean(list(g.values()),axis=0)[0],0),2)
    def test_rank_metrics(self):
        self.assertEqual(metrics(np.array([[2.,2.,1.]]),[0],['en'])['hit1'],0)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for n in ('manifest','bodies','vectors'):
        parser.add_argument('--'+n,type=Path)
        parser.add_argument('--'+n+'-sha256')
    parser.add_argument('--model-root',type=Path)
    parser.add_argument('--self-test',action='store_true')
    a=parser.parse_args()
    if a.self_test:
        return 0 if unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Tests)).wasSuccessful() else 1
    require(all((a.manifest,a.manifest_sha256,a.bodies,a.bodies_sha256,a.vectors,a.vectors_sha256,a.model_root)),'missing pins')
    ds=fresh_set(pinned_json(a.manifest,a.manifest_sha256,128*1024),pinned_json(a.bodies,a.bodies_sha256,2*1024*1024),set())
    qs,ps=checked_vectors(pinned_json(a.vectors,a.vectors_sha256,128*1024*1024),ds,a.manifest_sha256,a.bodies_sha256)
    targets=[next(i for i,p in enumerate(ds['pool']) if p['id']==q['target']) for q in ds['queries']]
    langs=[q['language'] for q in ds['queries']]
    index=CorpusLexical(ds['pool'])
    char,bm=map(np.stack,zip(*(index.score(q['claim']) for q in ds['queries'])))
    dense=np.stack([np.stack([ps[p['id']] for p in ds['pool']])@qs[q['id']] for q in ds['queries']])
    jobs=[(a.model_root,item,ds) for item in unique(CANDIDATES)]
    with ProcessPoolExecutor(max_workers=4) as pool:
        models=list(pool.map(score_model,jobs))
    groups=group_fusion(models)
    prior=np.mean(list(groups.values()),axis=0)
    base=np.stack([fusion((c,b,d),(.25,.25,.5)) for c,b,d in zip(char,bm,dense)])
    # Predefined diagnostic fusion: no tuning on this exposed cohort.
    combined=.25*rrf(char)+.50*rrf(dense)+.25*prior
    # Matched ablation: preserve all three V3 channels at their relative weights.
    additive=.75*base+.25*prior
    dense_char=.3333333333333333*rrf(char)+.6666666666666666*rrf(dense)
    arm=lambda x:metrics(x,targets,langs)
    result={'schema':'butler.prior-model-replay/v1','sourcePins':{'manifest':a.manifest_sha256,'bodies':a.bodies_sha256,'vectors':a.vectors_sha256,
             'encoder':sha(Path(enc.__file__).read_bytes())},'modelFiles':len(CANDIDATES),'uniqueModels':len(models),'workers':4,
             'queries':len(targets),'sourceFamilies':len({p['family'] for p in ds['pool']}),
             'baseline':{'E5':arm(dense),'V3Hybrid':arm(base)},
             'individual':[dict(meta,metrics=arm(s)) for meta,s in models],
             'groups':{name:arm(s) for name,s in groups.items()},
             'priorEnsemble':arm(prior),'combined':arm(combined),'matchedAdditive':arm(additive),
             'denseCharControl':arm(dense_char),
             'paired':{'corrected':sum(worst_rank(b,t)!=1 and worst_rank(c,t)==1 for b,c,t in zip(base,combined,targets)),
                       'regressed':sum(worst_rank(b,t)==1 and worst_rank(c,t)!=1 for b,c,t in zip(base,combined,targets))},
             'matchedPaired':{'corrected':sum(worst_rank(b,t)!=1 and worst_rank(c,t)==1 for b,c,t in zip(base,additive,targets)),
                              'regressed':sum(worst_rank(b,t)==1 and worst_rank(c,t)!=1 for b,c,t in zip(base,additive,targets))},
             'labels':'exposed weak span annotations; prior-model training overlap not excluded; additive/control are post-hoc diagnostics',
             'productionEligible':False,'trainingAdmitted':False}
    print(json.dumps(result,indent=2,allow_nan=False))
    return 0

if __name__=='__main__':
    raise SystemExit(main())
