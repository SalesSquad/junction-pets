#!/usr/bin/env python3
"""Offline, weak-label repair-span diagnostic using existing Butler encoder.
Does not admit data, qualify a model, or change any runtime route.
"""
import os
for key in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '1'
import argparse
import contextlib
import hashlib
import json
import multiprocessing as mp
from pathlib import Path
import sys
import time
import numpy as np
from scipy.optimize import minimize
from sklearn.feature_extraction.text import TfidfVectorizer
from reviewed_repair_rows import prepare
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'gpu'))
import typed_encoder as enc


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def load_packet(path, expected):
    with path.open('rb') as f:
        raw = f.read(16 * 1024 * 1024 + 1)
    if len(raw) > 16 * 1024 * 1024 or sha(raw) != expected:
        raise ValueError('packet digest or size')
    def unique(pairs):
        out = {}
        for k, v in pairs:
            if k in out:
                raise ValueError('duplicate key')
            out[k] = v
        return out
    packet = json.loads(raw.decode('utf-8'), object_pairs_hook=unique)
    if set(packet) != {'schema', 'provenance', 'splits', 'documents'} or packet['schema'] != 'butler.repair-span-diagnostic/v1' or packet['provenance'] != 'assistant-authored weak labels; original PR-author text; not independent':
        raise ValueError('expected explicitly weak-label packet')
    docs = packet['documents']
    if not isinstance(docs, dict) or any(not isinstance(v, str) for v in docs.values()):
        raise ValueError('invalid documents')
    out = prepare(packet['splits'], {k: v.encode() for k, v in docs.items()})
    if any(len(r['options']) != 2 or len(r['gold']) != 1 for rows in out['rows'].values() for r in rows):
        raise ValueError('binary single-gold diagnostic only')
    return out


def fit_one(args):
    seed, train, dev, epochs = args
    with open(os.devnull, 'w') as sink, contextlib.redirect_stdout(sink):
        p, hist = enc.fit(train, dev, epochs=epochs, seed=seed, batch=16)
    return {'pid': os.getpid(), 'seed': seed, 'updates': hist[-1]['steps'],
            'dev': enc.metrics(enc.score_all(p, dev), dev)}, p


def measure(scores, data):
    s = np.asarray(scores).reshape(-1, 2)
    gold = np.array([r['gold'][0] for r in data['rows']])
    hit = (s.argmax(1) == gold) & (s[:, 0] != s[:, 1])
    groups = {}
    for row, correct in zip(data['rows'], hit):
        groups.setdefault(row['cluster'], []).append(int(correct))
    return {**enc.metrics(scores, data), 'strictCorrect': int(hit.sum()),
            'strictAccuracy': float(hit.mean()), 'ties': int((s[:,0] == s[:,1]).sum()),
            'familyMacroAccuracy': float(np.mean([np.mean(v) for v in groups.values()])),
            'families': len(groups)}


def sparse_baseline(train, analyzer, ngram_range):
    rows = train['rows']
    corpus = [x for r in rows for x in [r['source'], *r['options']]]
    vec = TfidfVectorizer(analyzer=analyzer, ngram_range=ngram_range, sublinear_tf=True)
    vec.fit(corpus)
    def score(data):
        q = vec.transform([r['source'] for r in data['rows']])
        a = vec.transform([x for r in data['rows'] for x in r['options']])
        return np.asarray(a.multiply(q[np.repeat(np.arange(len(data['rows'])),2)]).sum(1)).ravel()
    return score


def run(args):
    start = time.monotonic()
    if not 1 <= args.workers <= 12 or not 1 <= args.trials <= 24 or not 1 <= args.epochs <= 20:
        raise ValueError('invalid worker, trial or epoch count')
    raw = load_packet(args.packet, args.sha256)
    data = {k: enc.pack(v) for k, v in raw['rows'].items()}
    tr, dev = data['train'], data['dev']
    # Model selection only by dev loss, before consulting calibration/test scores.
    jobs = [(6100+i, tr, dev, args.epochs) for i in range(args.trials)]
    with mp.Pool(args.workers) as pool:
        runs = pool.map(fit_one, jobs, chunksize=1)
    winner, p = min(runs, key=lambda x: (x[0]['dev']['nll'], x[0]['seed']))
    def objective(w):
        loss, g = enc.loss_gradient(tr['lex'] @ w, tr)
        return loss + .01*np.dot(w,w), tr['lex'].T @ g + .02*w
    opt = minimize(objective, np.zeros(12), jac=True, method='L-BFGS-B')
    if not opt.success:
        raise ValueError('lexical optimization failed')
    scorers = {'uniform': lambda d: np.zeros(len(d['g'])),
               'charTfidf': sparse_baseline(tr, 'char_wb', (2,4)),
               'wordTfidf': sparse_baseline(tr, 'word', (1,2)),
               'lexicalFit': lambda d: d['lex'] @ opt.x,
               'initial': lambda d: enc.score_all(enc.init(winner['seed']), d),
               'trained': lambda d: enc.score_all(p, d)}
    scores = {k: {name: measure(fn(data[k]), data[k]) for name,fn in scorers.items()} for k in ('dev','cal','test')}
    args.out.mkdir(parents=True, exist_ok=False)
    target = args.out/'model.json'
    enc.save_model(target, p, {'experiment': 'repair-span-weak-label', 'seed': winner['seed'],
                               'packetSha256': args.sha256, 'calibration': {'threshold': 1.01}})
    pin = sha(target.read_bytes())
    restored, _ = enc.load_model(target, expected_sha256=pin)
    np.testing.assert_array_equal(enc.score_all(restored, data['test']), enc.score_all(p, data['test']))
    report = {'schema': 'butler.repair-span-diagnostic-receipt/v1', 'packetSha256': args.sha256,
              'encoderSha256': sha(Path(enc.__file__).read_bytes()), 'rows': {k:len(v) for k,v in raw['rows'].items()},
              'families': {k:len({r['cluster'] for r in v}) for k,v in raw['rows'].items()},
              'runs': [r for r,_ in runs], 'selectedSeed': winner['seed'], 'scores': scores,
              'modelSha256': pin, 'trainingAdmitted': False, 'productionEligible': False,
              'limitations': ['Weak assistant-authored judgments of historical PR author text, not independent gold.',
                              'Question variants within a PR are correlated. No untouched independent test, no incumbent weights.',
                              'Only span ranking among two known excerpts; no unknown or full retrieval evaluation.'],
              'elapsedSeconds': time.monotonic()-start}
    (args.out/'receipt.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k != 'runs'},indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--packet', type=Path, required=True)
    parser.add_argument('--sha256', required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--workers', type=int, default=4)
    parser.add_argument('--trials', type=int, default=12)
    parser.add_argument('--epochs', type=int, default=12)
    run(parser.parse_args())
