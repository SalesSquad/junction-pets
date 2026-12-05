#!/usr/bin/env python3
"""Synthetic architecture evidence-scoping transfer on the existing Butler encoder.
No real client data, production weights, external services or promotion.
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

FIELDS = {
    'train': ('IFC schema', 'BCF XSD', 'rectangular adjacency', 'IDS requirement'),
    'dev': ('axial equilibrium', 'steady thermal residual'),
    'test': ('LOOM canonical import', 'air pressure balance', 'external vendor interoperability'),
}
FORMATS = {
    'train': ('{project}/{revision} {check} [{kind}]: {state}.',
              'For {project}, revision {revision}, the {kind} {check} result was {state}.'),
    'dev': ('Receipt | {project} | {revision} | {kind} | {check} | {state}.',),
    'test': ('The {kind} outcome of {check} on {project} at {revision} is {state}.',
             '{state} was recorded for {check}, class {kind}, {revision} of {project}.'),
}
QUESTIONS = {
    'train': 'Did {check} for {project} revision {revision} have a {kind} result of {claim}?',
    'dev': 'Does the receipt show {claim} for {kind} {check} on {project} at {revision}?',
    'test': 'Can we substantiate {claim} for the {kind} execution of {check} in {revision} of {project}?',
}


def curriculum(split, count, seed):
    rng = random.Random(seed)
    rows = []
    for i in range(count):
        projects = [f'{split}-building-{i}-{j}' for j in range(2)]
        revisions = [f'r{rng.randint(10, 99)}', f'r{rng.randint(100, 999)}']
        fields = rng.sample(FIELDS[split], 2)
        project = rng.choice(projects)
        revision = rng.choice(revisions)
        check = rng.choice(fields)
        kind = rng.choice(('synthetic', 'external'))
        target = (project, revision, check, kind)
        claim = rng.choice(('passed', 'failed'))
        gold = i % 3
        keys = [(p, v, f, k) for p in projects for v in revisions for f in fields for k in ('synthetic', 'external')]
        wrong_project = (next(p for p in projects if p != project), revision, check, kind)
        wrong_revision = (project, next(v for v in revisions if v != revision), check, kind)
        wrong_kind = (project, revision, check, 'external' if kind == 'synthetic' else 'synthetic')
        wrong_check = (project, revision, next(f for f in fields if f != check), kind)
        mandatory = [wrong_project, wrong_revision, wrong_kind, wrong_check]
        extras = rng.sample([x for x in keys if x not in mandatory and x != target], 3)
        records = {key: rng.choice(('passed', 'failed')) for key in extras}
        records.update({key: claim for key in mandatory})
        if gold != 2:
            records[target] = claim if gold == 0 else ('failed' if claim == 'passed' else 'passed')
        actual = records.get(target)
        assert (2 if actual is None else 0 if actual == claim else 1) == gold
        items = list(records.items()); rng.shuffle(items)
        source = ' '.join(rng.choice(FORMATS[split]).format(project=p, revision=v, check=f, kind=k, state=s) for (p,v,f,k),s in items)
        options = ['The evidence supports this claim', 'The evidence contradicts this claim', enc.UNKNOWN]
        order = list(range(3)); rng.shuffle(order)
        question = QUESTIONS[split].format(project=project, revision=revision, check=check, kind=kind, claim=claim)
        rows.append({'source': source, 'question': question, 'options': [options[j] for j in order],
                     'gold': [order.index(gold)], 'unknown': order.index(2), 'cluster': f'{split}-{i}'})
    return rows


def digest(rows):
    return hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def train_arm(args):
    seed, train, dev, epochs = args
    initial = enc.init(seed)
    start = enc.metrics(enc.score_all(initial, dev), dev)
    with open(os.devnull, 'w') as sink, contextlib.redirect_stdout(sink):
        fitted, hist = enc.fit(train, dev, epochs=epochs, seed=seed, initial=initial)
    end = enc.metrics(enc.score_all(fitted, dev), dev)
    return {'seed': seed, 'initialDev': start, 'dev': end, 'updates': hist[-1]['steps']}, fitted


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True, type=Path)
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--trials', type=int, default=8)
    ap.add_argument('--epochs', type=int, default=4)
    args = ap.parse_args()
    if not 1 <= args.workers <= 4 or not 1 <= args.trials <= 12 or not 1 <= args.epochs <= 8:
        ap.error('bounded worker/trial/epoch limits')
    start = time.monotonic()
    args.out.mkdir(parents=True, exist_ok=False)
    rows = {k: curriculum(k, n, seed) for k,n,seed in [('train',960,5201),('dev',240,5202),('test',360,5203)]}
    assert not (set(FIELDS['train']) & set(FIELDS['dev']) or set(FIELDS['train']) & set(FIELDS['test']) or set(FIELDS['dev']) & set(FIELDS['test']))
    assert len({r['cluster'] for v in rows.values() for r in v}) == sum(map(len,rows.values()))
    data = {k: enc.pack(v) for k,v in rows.items()}
    inputs = [(20261205+i, data['train'], data['dev'], args.epochs) for i in range(args.trials)]
    with mp.Pool(args.workers) as pool:
        results = pool.map(train_arm, inputs)
    winner, p = min(results,key=lambda x:(x[0]['dev']['nll'],x[0]['seed']))
    def objective(w):
        loss, grad = enc.loss_gradient(data['train']['lex']@w, data['train'])
        return loss + .001*np.dot(w,w), data['train']['lex'].T@grad + .002*w
    fitted_lexical = minimize(objective,np.zeros(12),jac=True,method='L-BFGS-B')
    assert fitted_lexical.success
    test = data['test']
    trained = enc.score_all(p,test)
    report = {'schema':'butler.architecture-evidence-canary/v1','productionEligible':False,
              'trainingSource':'synthetic scope, revision, check and execution-class distractors; not real project evidence',
              'encoderCommit':'6568c7e6c8db837d94becc6e72f028c68719453a','encoderBlob':'79881214fb1c24b8fbad44df1aedb9c228e42c68',
              'initialCheckpoint':None,'parameters':sum(x.size for x in p.values()),
              'dataset':{k:{'n':len(v),'sha256':digest(v),'fields':FIELDS[k]} for k,v in rows.items()},
              'workers':args.workers,'trials':args.trials,'epochs':args.epochs,'totalOptimizerUpdates':sum(r['updates'] for r,_ in results),
              'runs':[r for r,_ in results],'selectedSeed':winner['seed'],
              'test':{'uniform':enc.metrics(np.zeros(len(test['g'])),test),
                      'lexical':enc.metrics(test['lex']@fitted_lexical.x,test),
                      'initial':enc.metrics(enc.score_all(enc.init(winner['seed']),test),test),
                      'trained':enc.metrics(trained,test)},'elapsedSec':time.monotonic()-start}
    target = args.out/'architecture-evidence-canary.json'
    enc.save_model(target,p,{'experiment':'architecture-evidence-canary','seed':winner['seed'],
                             'datasetSha256':digest(rows['train']),'calibration':{'yesno':{'temperature':1,'threshold':1.01}}})
    report['modelSha256'] = hashlib.sha256(target.read_bytes()).hexdigest()
    restored,_ = enc.load_model(target)
    assert np.array_equal(trained,enc.score_all(restored,test))
    (args.out/'receipt.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k!='runs'},indent=2))

if __name__ == '__main__':
    main()
