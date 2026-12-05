#!/usr/bin/env python3
"""Synthetic portfolio-evidence curriculum for the existing typed encoder.
No external service, repository data, or model promotion. Select on dev only.
"""
import argparse
import contextlib
import hashlib
import json
import multiprocessing as mp
import os
from pathlib import Path
import random
import sys
import time

for key in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '1'
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'gpu'))
import numpy as np
import typed_encoder as enc
from scipy.optimize import minimize

FIELDS = {'train': ('unit tests', 'type check', 'lint', 'build'),
          'dev': ('integration suite', 'schema validation'),
          'test': ('device trial', 'release verification', 'replay audit')}
FORMATS = {'train': ('{name}: {field} = {state}.', 'For {name}, {field} was {state}.'),
           'dev': ('Record {name} | {field} | result {state}.',),
           'test': ('The {field} result for {name} reads {state}.', 'Report: {state} is the recorded outcome of {field} on {name}.')}


def curriculum(split, count, seed):
    rng = random.Random(seed)
    rows = []
    for i in range(count):
        names = [f'{split}-project-{i}-{j}' for j in range(3)]
        fields = rng.sample(FIELDS[split], 2)
        target = rng.choice(names)
        field = rng.choice(fields)
        gold = i % 3
        records = {(n, f): rng.choice(('passed', 'failed')) for n in names for f in fields}
        claim = rng.choice(('passed', 'failed'))
        if gold == 2:
            del records[target, field]
        else:
            records[target, field] = claim if gold == 0 else ('failed' if claim == 'passed' else 'passed')
        other = next(n for n in names if n != target)
        records[other, field] = claim
        items = list(records.items()); rng.shuffle(items)
        source = ' '.join(rng.choice(FORMATS[split]).format(name=n, field=f, state=s) for (n, f), s in items)
        options = ['Yes, the evidence supports this claim', 'No, the evidence contradicts this claim', enc.UNKNOWN]
        order = list(range(3)); rng.shuffle(order)
        rows.append({'source': source, 'question': f'Did {field} for {target} record {claim}?',
                     'options': [options[j] for j in order], 'gold': [order.index(gold)],
                     'unknown': order.index(2), 'cluster': f'{split}-{i}'})
    return rows


def digest(rows):
    return hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def train_arm(args):
    seed, train, dev, epochs, initial = args
    p = enc.init(seed) if initial is None else initial
    start = enc.metrics(enc.score_all(p, dev), dev)
    with open(os.devnull, 'w') as sink, contextlib.redirect_stdout(sink):
        fitted, hist = enc.fit(train, dev, epochs=epochs, seed=seed, initial=initial)
    end = enc.metrics(enc.score_all(fitted, dev), dev)
    return {'seed': seed, 'initialDev': start, 'dev': end, 'updates': hist[-1]['steps']}, fitted


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True, type=Path)
    ap.add_argument('--initial', type=Path, help='Optional approved experimental checkpoint')
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--trials', type=int, default=12)
    ap.add_argument('--epochs', type=int, default=4)
    args = ap.parse_args()
    if not 1 <= args.workers <= 12 or not 1 <= args.trials <= 24 or not 1 <= args.epochs <= 20:
        ap.error('bounded worker/trial/epoch limits')
    start = time.monotonic()
    rows = {k: curriculum(k, n, seed) for k, n, seed in [('train', 960, 1201), ('dev', 240, 1202), ('test', 360, 1203)]}
    data = {k: enc.pack(v) for k, v in rows.items()}
    initial = enc.load_model(args.initial)[0] if args.initial else None
    inputs = [(20261205+i, data['train'], data['dev'], args.epochs, initial) for i in range(args.trials)]
    with mp.Pool(args.workers) as pool:
        results = pool.map(train_arm, inputs)
    winner, p = min(results, key=lambda x: (x[0]['dev']['nll'], x[0]['seed']))
    test = data['test']
    def objective(w):
        loss, grad = enc.loss_gradient(data['train']['lex']@w, data['train'])
        return loss + .001*np.dot(w,w), data['train']['lex'].T@grad + .002*w
    lexical = minimize(objective, np.zeros(12), jac=True, method='L-BFGS-B').x
    base = enc.init(winner['seed']) if initial is None else initial
    report = {'schema': 'butler.portfolio-quality-canary/v1', 'productionEligible': False,
              'initialSha256': hashlib.sha256(args.initial.read_bytes()).hexdigest() if args.initial else None,
              'trainingSource': 'synthetic construction labels, not real repository receipts',
              'dataset': {k: {'n': len(v), 'sha256': digest(v), 'fields': FIELDS[k]} for k,v in rows.items()},
              'workers': args.workers, 'trials': args.trials, 'epochs': args.epochs,
              'runs': [r for r,_ in results], 'selectedSeed': winner['seed'],
              'test': {'uniform': enc.metrics(np.zeros(len(test['g'])),test),
                       'lexical': enc.metrics(test['lex']@lexical,test),
                       'initial': enc.metrics(enc.score_all(base,test),test),
                       'trained': enc.metrics(enc.score_all(p,test),test)},
              'elapsedSec': time.monotonic()-start}
    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out/'portfolio-quality-canary.json'
    enc.save_model(target,p,{'experiment':'portfolio-quality-canary','seed':winner['seed'],
                             'datasetSha256':digest(rows['train']), 'calibration':{'yesno':{'temperature':1,'threshold':1.01}}})
    report['modelSha256'] = hashlib.sha256(target.read_bytes()).hexdigest()
    restored,_ = enc.load_model(target)
    assert np.array_equal(enc.score_all(p,test),enc.score_all(restored,test))
    (args.out/'receipt.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='runs'},indent=2))

if __name__ == '__main__':
    main()
