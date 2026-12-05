#!/usr/bin/env python3
"""Weak-label PR source-family transfer; research only, no automatic admission."""
import argparse
import contextlib
import json
import multiprocessing as mp
import os
from pathlib import Path
import time
from train_repair_span_diagnostic import enc, load_packet, measure, sha, sparse_baseline, np, minimize


def fit_one(args):
    arm, seed, tr, dev, initial = args
    with open(os.devnull, 'w') as sink, contextlib.redirect_stdout(sink):
        p, hist = enc.fit(tr, dev, epochs=16, seed=seed, batch=16,
                          initial=initial if arm == 'warm' else None)
    return {'arm': arm, 'seed': seed, 'pid': os.getpid(), 'updates': hist[-1]['steps'],
            'dev': enc.metrics(enc.score_all(p, dev), dev)}, p


def strict_hits(scores, data):
    s = np.asarray(scores).reshape(-1, 2)
    g = np.array([r['gold'][0] for r in data['rows']])
    return (s.argmax(1) == g) & (s[:, 0] != s[:, 1])


def paired(candidate, baseline, data):
    groups = {}
    for r, diff in zip(data['rows'], strict_hits(candidate, data).astype(int)-strict_hits(baseline, data).astype(int)):
        groups.setdefault(r['cluster'], []).append(int(diff))
    values = np.array([np.mean(v) for v in groups.values()])
    rng = np.random.default_rng(20261205)
    draws = values[rng.integers(0, len(values), (2000, len(values)))].mean(1)
    return {'families': len(values), 'delta': float(values.mean()),
            'descriptiveBootstrap95': [float(v) for v in np.quantile(draws, [.025, .975])]}


def language_scores(scores, data, provenance):
    hits = strict_hits(scores, data)
    return {lang: {'correct': int(hits[ids].sum()), 'n': int(ids.sum())}
            for lang, suffix in [('en','-0'), ('fi','-1')]
            for ids in [np.array([r['id'].endswith(suffix) for r in provenance])]}


def run(args):
    start = time.monotonic()
    raw = load_packet(args.packet, args.sha256)
    initial, _ = enc.load_model(args.initial, expected_sha256=args.initial_sha256)
    data = {k: enc.pack(v) for k,v in raw['rows'].items()}
    tr, dev = data['train'], data['dev']
    jobs = [(arm, 7400+i, tr, dev, initial) for arm in ('warm','scratch') for i in range(6)]
    with mp.Pool(12) as pool:
        runs = pool.map(fit_one, jobs, chunksize=1)
    selected = {arm:min((x for x in runs if x[0]['arm']==arm), key=lambda x:(x[0]['dev']['nll'],x[0]['seed'])) for arm in ('warm','scratch')}
    char = sparse_baseline(tr,'char_wb',(2,4)); word = sparse_baseline(tr,'word',(1,2))
    def features(d):
        return np.column_stack((d['lex'],char(d),word(d)))
    x = features(tr)
    def objective(w):
        loss, grad = enc.loss_gradient(x@w,tr)
        return loss+.01*np.dot(w,w), x.T@grad+.02*w
    fitted = minimize(objective,np.zeros(x.shape[1]),jac=True,method='L-BFGS-B')
    if not fitted.success:
        raise ValueError('lexical fit failed')
    scorers = {'char':char,'word':word,'lexical':lambda d:features(d)@fitted.x,
               'prior':lambda d:enc.score_all(initial,d)}
    for arm, (_, weights) in selected.items():
        scorers[arm] = lambda d, weights=weights:enc.score_all(weights,d)
    # Model/mixture selection uses only development scores. Temperature/weight
    # grid is fixed in source, no test-selected candidate or calibrated claim.
    candidates = []
    for name in ('prior','warm','scratch'):
        for alpha in (0.,.25,.5,.75,1.):
            for temp in (.5,1.,2.,4.):
                fn = lambda d,n=name,a=alpha,t=temp: ((1-a)*char(d)+a*scorers[n](d))/t
                candidates.append((enc.metrics(fn(dev),dev)['nll'],name,alpha,temp,fn))
    best = min(candidates,key=lambda v:v[:4]); scorers['devSelectedBlend']=best[4]
    scores = {split:{name:measure(fn(d),d) for name,fn in scorers.items()}
              for split,d in data.items() if split!='train'}
    test=data['test']; values={k:fn(test) for k,fn in scorers.items()}
    args.out.mkdir(parents=True,exist_ok=False)
    pins={}
    for arm,(info,p) in selected.items():
        path=args.out/(arm+'.json')
        enc.save_model(path,p,{'experiment':'repair-transfer-weak-label','seed':info['seed'],
                              'calibration':{'threshold':1.01},'packetSha256':args.sha256})
        pins[arm]=sha(path.read_bytes()); restored,_=enc.load_model(path,expected_sha256=pins[arm])
        np.testing.assert_array_equal(enc.score_all(restored,test),values[arm])
    report={'schema':'butler.repair-transfer-diagnostic/v1','packetSha256':args.sha256,
            'priorSha256':args.initial_sha256,'encoderSha256':sha(Path(enc.__file__).read_bytes()),
            'rows':{k:len(v) for k,v in raw['rows'].items()},
            'families':{k:len({r['cluster'] for r in v}) for k,v in raw['rows'].items()},
            'runs':[info for info,_ in runs],'selected':{k:v[0] for k,v in selected.items()},
            'blend':{'scorer':best[1],'alpha':best[2],'temperature':best[3],'devNll':best[0]},
            'scores':scores,'testLanguages':{k:language_scores(v,test,raw['provenance']['test']) for k,v in values.items()},
            'pairedVsChar':{k:paired(v,values['char'],test) for k,v in values.items() if k!='char'},
            'modelSha256':pins,'trainingAdmitted':False,'productionEligible':False,
            'limitations':['Assistant-authored weak labels of PR-author statements, not independent gold.',
                           'Prior exposed test moved to train; new test repo-disjoint from all prior cohort families.',
                           'New test contains correlated bilingual questions and two known passages per source; some PRs were previously inspected.',
                           'Not independent qualification, a product decision benchmark or deployment.'],
            'elapsedSeconds':time.monotonic()-start}
    (args.out/'receipt.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k not in ('runs','scores')},indent=2))


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--packet',type=Path,required=True);p.add_argument('--sha256',required=True)
    p.add_argument('--initial',type=Path,required=True);p.add_argument('--initial-sha256',required=True)
    p.add_argument('--out',type=Path,required=True);run(p.parse_args())
