#!/usr/bin/env python3
"""Offline Butler transfer canary with disjoint synthetic layouts and product-language slices."""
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
from scipy.optimize import minimize
import typed_encoder as enc

MODEL_PIN = '2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f'
FIELDS = {
    'family': [('departure', 'return'), ('lähtö', 'paluu'), ('Abfahrt', 'Rückkehr'), ('salida', 'regreso')],
    'lens': [('verified pages', 'scanned pages'), ('tarkistetut sivut', 'skannatut sivut'),
             ('geprüfte Seiten', 'gescannte Seiten'), ('páginas verificadas', 'páginas escaneadas')],
    'factory': [('passed builds', 'passed tests'), ('läpäistyt koonnit', 'läpäistyt testit'),
                ('erfolgreiche Builds', 'erfolgreiche Tests'), ('compilaciones correctas', 'pruebas correctas')],
    'energy': [('measured output', 'expected output'), ('mitattu tuotanto', 'arvioitu tuotanto'),
               ('gemessener Ertrag', 'erwarteter Ertrag'), ('producción medida', 'producción prevista')],
    'legal': [('approved days', 'requested days'), ('hyväksytyt päivät', 'pyydetyt päivät'),
              ('genehmigte Tage', 'beantragte Tage'), ('días aprobados', 'días solicitados')],
}
LANG = ('en', 'fi', 'de', 'es')
# Independent surface layouts across splits; the outcome generator is still shared.
LAYOUT = {
    'train': ('{r}: {f} = {v}.', '{r}: {f} = {v}.', '{r}: {f} = {v}.', '{r}: {f} = {v}.'),
    'dev': ('For {r}, the value of {f} is {v}.', 'Kohteen {r} kentän {f} arvo on {v}.',
            'Für {r} beträgt der Wert für {f} genau {v}.', 'En {r}, el valor de {f} es {v}.'),
    'cal': ('Recorded {v} under {f} for {r}.', 'Kirjattu {v} kenttään {f} kohteelle {r}.',
            'Bei {r} wurden {v} für {f} eingetragen.', 'Para {r} se registró {v} en {f}.'),
    'test': ('{f} → {v} [case {r}]', '{f} → {v} [tapaus {r}]',
             '{f} → {v} [Akte {r}]', '{f} → {v} [caso {r}]'),
}
QUESTIONS = ('Is {v} established for {f} in {r}?', 'Onko {r}:n kentän {f} vahvistettu arvo {v}?',
             'Ist {v} für {f} in {r} belegt?', '¿Se confirma {v} en {f} para {r}?')
OPTIONS = (
    ('Supported by the evidence', 'Contradicted by the evidence', 'Evidence insufficient'),
    ('Lähde vahvistaa', 'Lähde osoittaa vääräksi', 'Lähde ei riitä'),
    ('Durch den Beleg bestätigt', 'Durch den Beleg widerlegt', 'Nicht ausreichend belegt'),
    ('Confirmado por la evidencia', 'Contradicho por la evidencia', 'Evidencia insuficiente'),
)


def sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def rowset(split, seed, families):
    rng = random.Random(seed)
    rows = []
    for domain, fields in FIELDS.items():
        for i, lang in enumerate(LANG):
            for k in range(families):
                family = f'{seed}-{domain}-{lang}-{k}'
                target, other = (f'X-{rng.getrandbits(108):027x}' for _ in range(2))
                focus, decoy = fields[i] if rng.randrange(2) == 0 else fields[i][::-1]
                nums = rng.sample(range(3, 83), 4)
                value = lambda x: f'{7 + x // 12:02}:{(x % 12) * 5:02}' if domain == 'family' else str(x)
                for gold in range(3):
                    # Always include the claimed value in a distractor. Keep
                    # negative results and missing target fields distinct.
                    claim = value(nums[gold])
                    recorded = value(nums[gold] if gold == 0 else nums[3])
                    facts = [(other, focus, claim), (target, decoy, claim), (other, decoy, value(nums[1]))]
                    if gold != 2:
                        facts.append((target, focus, recorded))
                    else:
                        facts.append((f'{other}B', focus, recorded))
                    rng.shuffle(facts)
                    source = ' '.join(LAYOUT[split][i].format(r=r, f=f, v=v) for r, f, v in facts)
                    order = list(range(3)); rng.shuffle(order)
                    rows.append({'source': source, 'question': QUESTIONS[i].format(r=target, f=focus, v=claim),
                                 'options': [OPTIONS[i][j] for j in order], 'gold': [order.index(gold)],
                                 'unknown': order.index(2), 'cluster': family, 'domain': domain, 'language': lang})
    return rows


def train_arm(item):
    seed, n, train, dev, starting = item
    with open(os.devnull, 'w') as stream, contextlib.redirect_stdout(stream):
        model, history = enc.fit(train, dev, epochs=n, seed=seed, initial=starting)
    return model, history


def confidence_cutoff(score, packed):
    # Choose only on calibration. Never use a test row to tune the gate.
    choices = [(.5 + i * .025) for i in range(21)]
    good = []
    for threshold in choices:
        v = enc.metrics(score, packed, threshold=threshold)
        if v['answered'] >= 30 and v['selectiveAccuracy'] >= .95:
            good.append((v['answered'], -threshold, v))
    if not good:
        return {'threshold': 1.01, 'metSampleAndPrecision': False, 'answered': 0}
    count, cutoff, m = max(good, key=lambda x: (x[0], x[1]))
    return {'threshold': -cutoff, 'metSampleAndPrecision': True, 'answered': count, 'precision': m['selectiveAccuracy']}


def score_slices(scores, packed, threshold):
    result = {}
    groups = sorted({(x['domain'], x['language']) for x in packed['rows']})
    for domain, lang in groups:
        indexes = [i for i, x in enumerate(packed['rows']) if (x['domain'], x['language']) == (domain, lang)]
        batch = enc.select(packed, np.array(indexes))
        reduced = np.concatenate([scores[packed['offsets'][i]:packed['offsets'][i+1]] for i in indexes])
        result[domain+'/'+lang] = {
            'raw': enc.metrics(reduced, batch),
            'selective': enc.metrics(reduced, batch, threshold=threshold),
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--initial', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    start = time.monotonic()
    rows = {k: rowset(k, seed, n) for k, seed, n in (
        ('train', 501, 24), ('dev', 761, 6), ('cal', 919, 6), ('test', 1303, 8))}
    seen = set(); source_seen = set()
    for data in rows.values():
        families = {r['cluster'] for r in data}
        sources = {sha(r['source']) for r in data}
        if seen & families or source_seen & sources:
            raise ValueError('cross-split source leakage')
        seen |= families
        source_seen |= sources
    packs = {k: enc.pack(v) for k, v in rows.items()}
    incumbent, _ = enc.load_model(args.initial, expected_sha256=MODEL_PIN)
    arms = [(1401, 3, packs['train'], packs['dev'], incumbent),
            (1402, 6, packs['train'], packs['dev'], incumbent),
            (1403, 8, packs['train'], packs['dev'], None)]
    with mp.Pool(3) as pool:
        fitted = pool.map(train_arm, arms)
    winner = min(range(len(fitted)), key=lambda i: (min(x['dev']['nll'] for x in fitted[i][1]), i))
    candidate = fitted[winner][0]
    x = packs['train']['lex']
    def objective(w):
        loss, grad = enc.loss_gradient(x @ w, packs['train'])
        return loss + .001*np.dot(w,w), x.T @ grad + .002*w
    lexical = minimize(objective, np.zeros(12), jac=True, method='L-BFGS-B').x
    reports = {}
    for name, predict in (
        ('incumbent', lambda b: enc.score_all(incumbent,b)),
        ('lexical', lambda b: b['lex'] @ lexical),
        ('candidate', lambda b: enc.score_all(candidate,b)),
    ):
        cutoff = confidence_cutoff(predict(packs['cal']), packs['cal'])
        test_score = predict(packs['test'])
        reports[name] = {'calibration': cutoff,
                         'test': enc.metrics(test_score,packs['test']),
                         'testSelective': enc.metrics(test_score,packs['test'],threshold=cutoff['threshold']),
                         'cohorts': score_slices(test_score,packs['test'],cutoff['threshold'])}
    dest = args.out/'research-candidate.json'
    enc.save_model(dest, candidate, {'experiment':'portfolio-revision-transfer', 'trainSha256':sha(rows['train']),
                                   'calibration':{'yesno':{'temperature':1,'threshold':1.01}}})
    model_digest = hashlib.sha256(dest.read_bytes()).hexdigest()
    saved, _ = enc.load_model(dest, expected_sha256=model_digest)
    if not np.array_equal(enc.score_all(saved,packs['test']), enc.score_all(candidate,packs['test'])):
        raise ValueError('artifact replay divergence')
    receipt = {'schema':'butler.portfolio-revision-transfer/v1', 'activation':False,
               'provenance':'synthetic, shared semantic generator, disjoint layouts and source identities, no citation qualification',
               'baseModelSha256':MODEL_PIN, 'candidateSha256':model_digest,
               'datasets':{k:{'cases':len(v),'families':len({r['cluster'] for r in v}),'sha256':sha(v)} for k,v in rows.items()},
               'arms':[{'seed':a[0],'epochs':a[1],'warm':a[4] is not None,'history':r[1]} for a,r in zip(arms,fitted)],
               'selectedArm':winner, 'metrics':reports, 'elapsedSeconds':round(time.monotonic()-start,3)}
    (args.out/'receipt.json').write_text(json.dumps(receipt,indent=2,sort_keys=True,allow_nan=False)+'\n')
    print(json.dumps({k:{'raw':v['test'],'selective':v['testSelective']} for k,v in reports.items()},indent=2))


if __name__ == '__main__':
    main()
