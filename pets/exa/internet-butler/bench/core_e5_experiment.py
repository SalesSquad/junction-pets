#!/usr/bin/env python3
"""Offline ML experiment only; no model/source acquisition or production authority."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import types

import numpy as np

DIM = 384
SPAN = ('supported', 'refuted', 'unknown')
GOLD = ('supported', 'refuted', 'conflict', 'unknown')
ARMS = ((.1, .5), (.1, .7), (1., .5), (1., .7))
PINS = {'e5': 'e25bfa616e74946af8d5a10331183dd67c3a269d',
        'typed': 'bccd40a5f53658076e9aecfdad8da89f935fa8f3',
        'nano': '2eac219320106a3eeeeaf8baf5601a42348270e0d457a4aa04dc2eb498c7409f',
        'scratch': 'f4e8d139bffe4ed9a19ed4079328388c5131d6f21c25eeb73d8bac82c5c77591'}
OPTIONS = ['The observed values consistently establish the asserted exact value.',
           'The observed values consistently establish a different exact value.',
           'The observed values contain both the asserted value and a different value.',
           'Insufficient evidence to decide']


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(x):
    return json.dumps(x, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()


def digest(x):
    return isinstance(x, str) and re.fullmatch('[a-f0-9]{64}', x) is not None


def unique(items):
    d = {}
    for k, v in items:
        need(k not in d, 'duplicate JSON key')
        d[k] = v
    return d


def pinned(path, pin, limit=8*1024*1024):
    need(digest(pin), 'explicit digest required')
    with Path(path).open('rb') as f:
        raw = f.read(limit+1)
    need(len(raw) <= limit and sha(raw) == pin, 'artifact digest or size')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique)


def donor(path, blob, name):
    with Path(path).open('rb') as f:
        raw = f.read(1024*1024+1)
    need(len(raw) <= 1024*1024 and hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest() == blob, 'donor source pin')
    mod = types.ModuleType(name)
    mod.__file__ = str(path)
    exec(compile(raw, str(path), 'exec'), mod.__dict__)
    return mod


def protocol(p):
    need(p.get('schema') == 'butler.e5-core-protocol/v1' and p.get('researchFitAuthorized') is True and p.get('productionEligible') is False, 'owner research protocol required')
    need(digest(p.get('rightsEvidenceSha256')) and digest(p.get('reviewEvidenceSha256')), 'rights/review receipt pins')
    need(set(p.get('splits', {})) == {'train', 'dev', 'test'}, 'three splits required')
    seen, split_hashes = set(), set()
    for k in ('train', 'dev', 'test'):
        s = p['splits'][k]
        fs = s.get('families', [])
        need(digest(s.get('sha256')) and isinstance(fs, list) and 1 <= len(fs) <= 1024 and all(isinstance(f, str) and 0 < len(f) <= 160 for f in fs), 'split declaration')
        need(len(set(fs)) == len(fs) and not seen.intersection(fs), 'family leakage')
        need(s['sha256'] not in split_hashes and s.get('labelKind') in ('independent_review','synthetic_fixture'), 'split digest or label declaration')
        split_hashes.add(s['sha256']); seen.update(fs)
    return p


def corpus(packet, split, spec):
    need(packet.get('schema') == 'butler.e5-core-cases/v1' and packet.get('split') == split and packet.get('productionEligible') is False, 'split packet')
    need(packet.get('labelKind') == spec['labelKind'], 'label origin')
    rows = packet.get('rows')
    need(isinstance(rows, list) and 1 <= len(rows) <= 1024, 'row bounds')
    ids, families, texts, sources, groups, reviews = set(), set(), set(), set(), set(), set()
    def text(t):
        need(isinstance(t, str) and 0 < len(t.strip()) <= 2000 and len(t) <= 2000, 'bounded text')
        texts.add(sha(' '.join(t.casefold().split()).encode()))
    for r in rows:
        need(isinstance(r.get('id'), str) and 0 < len(r['id']) <= 160 and r['id'] not in ids, 'case identity')
        need(r.get('family') in spec['families'] and r.get('gold') in GOLD and digest(r.get('templateGroupSha256')) and digest(r.get('reviewReceiptSha256')), 'case provenance')
        need(r['reviewReceiptSha256'] not in reviews, 'duplicate review receipt')
        reviews.add(r['reviewReceiptSha256']); ids.add(r['id']); families.add(r['family']); groups.add(r['templateGroupSha256']); text(r.get('claim'))
        ps = r.get('passages')
        need(isinstance(ps, list) and len(ps) <= 8, 'passage bounds')
        seen = set()
        for p in ps:
            need(digest(p.get('sourceSha256')) and digest(p.get('rightsEvidenceSha256')), 'source/rights pin')
            text(p.get('text')); h = sha(' '.join(p['text'].casefold().split()).encode())
            need(h not in seen, 'duplicate passage'); seen.add(h); sources.add(p['sourceSha256'])
            if split == 'train': need(p.get('gold') in SPAN, 'train passage label required')
            else: need('gold' not in p, 'held-out passage labels forbidden')
        if split == 'train':
            labels = {p['gold'] for p in ps}
            derived = 'conflict' if {'supported','refuted'} <= labels else 'supported' if 'supported' in labels else 'refuted' if 'refuted' in labels else 'unknown'
            need(derived == r['gold'], 'inconsistent training case gold')
        need(len('\n\n'.join(p['text'] for p in ps)) <= 24000, 'matched source budget')
    need(families == set(spec['families']), 'split family mismatch')
    return rows, {'ids':sorted(ids),'families':sorted(families),'texts':sorted(texts),'sources':sorted(sources),'groups':sorted(groups),'reviews':sorted(reviews)}


def disjoint(a, b):
    for k in ('ids', 'families', 'texts', 'sources', 'groups', 'reviews'):
        need(not set(a[k]).intersection(b[k]), 'split leakage: '+k)


def features(q, p):
    q, p = np.asarray(q, dtype=np.float64), np.asarray(p, dtype=np.float64)
    for v in (q,p): need(v.shape == (DIM,) and np.isfinite(v).all() and abs(np.linalg.norm(v)-1) <= 1e-4, 'invalid E5 vector')
    return np.concatenate((q,p,np.abs(q-p),q*p,[q@p]))


def embed_rows(rows, encoder):
    inputs = sorted({ 'query: '+r['claim'] for r in rows } | {'passage: '+p['text'] for r in rows for p in r['passages']})
    # The donor enables truncation; refuse over-limit input rather than silently dropping evidence.
    encoder.tokenizer.no_truncation()
    try:
        for i in range(0,len(inputs),8):
            need(all(sum(x.attention_mask) <= 512 for x in encoder.tokenizer.encode_batch(inputs[i:i+8])), 'E5 token limit')
    finally: encoder.tokenizer.enable_truncation(max_length=512)
    values = encoder.encode(inputs,batch_size=8,normalize_embeddings=True)
    need(values.shape == (len(inputs),DIM), 'embedding row count')
    vectors = dict(zip(inputs,values,strict=True))
    return [[features(vectors['query: '+r['claim']],vectors['passage: '+p['text']]) for p in r['passages']] for r in rows]


def fit(rows, xs, c):
    from sklearn.linear_model import LogisticRegression
    x = [v for group in xs for v in group]
    y = [SPAN.index(p['gold']) for r in rows for p in r['passages']]
    need(3 <= len(x) <= 8192 and set(y) == {0,1,2} and len(x) == len(y), 'all three train classes required')
    m = LogisticRegression(C=c,solver='lbfgs',max_iter=200,random_state=0).fit(x,y)
    need(list(m.classes_) == [0,1,2] and max(m.n_iter_) < 200, 'head fit convergence')
    return {'coef':m.coef_.tolist(),'bias':m.intercept_.tolist(),'c':c}


def probabilities(head, x):
    w,b = np.asarray(head['coef']),np.asarray(head['bias'])
    need(w.shape == (3,4*DIM+1) and b.shape == (3,) and np.isfinite(w).all() and np.isfinite(b).all(), 'head tensor contract')
    z = w@x+b; a = np.exp(z-z.max()); return a/a.sum()


def reduce_spans(ps, threshold):
    need(threshold in (.5,.7), 'fixed threshold')
    votes = set()
    for p in ps:
        p = np.asarray(p)
        need(p.shape == (3,) and np.isfinite(p).all() and (p>=0).all() and abs(p.sum()-1)<1e-6, 'invalid probabilities')
        if p.max() >= threshold and sum(p == p.max()) == 1: votes.add(SPAN[int(p.argmax())])
    return 'conflict' if {'supported','refuted'} <= votes else 'supported' if 'supported' in votes else 'refuted' if 'refuted' in votes else 'unknown'


def head_predictions(head, threshold, xs):
    return [reduce_spans([probabilities(head,x) for x in group],threshold) for group in xs]


def baseline_predictions(rows, encoder, weights):
    out = []
    for r in rows:
        source = '\n\n'.join(p['text'] for p in r['passages']) or 'No evidence supplied.'
        q = 'Does the supplied evidence establish the following assertion: '+r['claim']+' Use only the supplied evidence. Missing evidence is insufficient. Conflicting evidence must not be resolved by guessing.'
        try:
            z = encoder.score_prepared(weights,encoder.prepare_source(weights,source),source,q,OPTIONS)
            need(z.shape == (4,) and np.isfinite(z).all(), 'baseline score contract')
            out.append(GOLD[int(z.argmax())] if sum(z == z.max()) == 1 else 'tie')
        except (ValueError, FloatingPointError):
            out.append('error')
    return out


def metrics(rows, predictions):
    need(len(rows) == len(predictions) and len(rows)>0 and all(p in (*GOLD,'tie','error') for p in predictions), 'prediction count/labels')
    counts = {k:{'cases':0,'correct':0} for k in GOLD}
    for r,p in zip(rows,predictions,strict=True):
        c=counts[r['gold']]; c['cases']+=1; c['correct']+=int(r['gold']==p)
    return {'cases':len(rows),'correct':sum(c['correct'] for c in counts.values()),'byClass':{k:{**v,'accuracy':v['correct']/v['cases'] if v['cases'] else None} for k,v in counts.items()},
            'rawFalseSupport':sum(p=='supported' and r['gold']!='supported' for r,p in zip(rows,predictions)),
            'rawKnownOnUnknownConflict':sum(p in ('supported','refuted') and r['gold'] in ('unknown','conflict') for r,p in zip(rows,predictions)),
            'ties':predictions.count('tie'),'errors':predictions.count('error'),'withheld':len(rows),'accepted':0,'falseAccepted':0,'coverage':0,'productionEligible':False}


def select(rows, xs, train, tx):
    heads = {c:fit(train,tx,c) for c in (.1,1.)}
    reports = [metrics(rows,head_predictions(heads[c],t,xs)) for c,t in ARMS]
    i = min(range(len(ARMS)),key=lambda i:(-reports[i]['correct'],reports[i]['rawFalseSupport'],reports[i]['rawKnownOnUnknownConflict'],i))
    c,t=ARMS[i]; return heads[c],t,reports,i


def write(path, obj):
    raw=canonical(obj)+b'\n'
    with Path(path).open('xb') as f: f.write(raw)
    print(json.dumps({'path':str(path),'sha256':sha(raw)},sort_keys=True))


def main():
    a=argparse.ArgumentParser(description=__doc__)
    a.add_argument('phase',choices=('fit','test')); a.add_argument('--protocol',required=True); a.add_argument('--protocol-sha',required=True)
    for k in ('e5-source','typed-source','model-dir','nano','scratch','out'): a.add_argument('--'+k,required=True)
    for k in ('train','dev','test','lock','lock-sha','native-bin','native-bin-sha'): a.add_argument('--'+k)
    x=a.parse_args(); p=protocol(pinned(x.protocol,x.protocol_sha))
    need(bool(x.native_bin)==bool(x.native_bin_sha) and (not x.native_bin or x.phase=='test'), 'native parity requires pinned test binary')
    need((x.phase=='fit' and x.train and x.dev and not (x.test or x.lock or x.lock_sha)) or (x.phase=='test' and x.test and x.lock and x.lock_sha and not (x.train or x.dev)), 'separate phases')
    def read(split,path): return corpus(pinned(path,p['splits'][split]['sha256']),split,p['splits'][split])
    if x.phase=='fit':
        train,ti=read('train',x.train); dev,di=read('dev',x.dev); disjoint(ti,di)
    else:
        lock=pinned(x.lock,x.lock_sha); need(lock.get('schema')=='butler.e5-core-lock/v1' and lock.get('protocolSha256')==x.protocol_sha and lock.get('productionEligible') is False and lock.get('testRead') is False, 'lock contract')
        need((lock['head']['c'],lock['threshold']) in ARMS, 'locked arm')
        test,ei=read('test',x.test); disjoint(lock['trainIdentity'],ei); disjoint(lock['devIdentity'],ei)
    e5=donor(x.e5_source,PINS['e5'],'offline_e5'); enc=donor(x.typed_source,PINS['typed'],'typed_encoder'); encoder=e5.OfflineE5(x.model_dir)
    baselines={k:enc.load_model(getattr(x,k),expected_sha256=PINS[k])[0] for k in ('nano','scratch')}
    common={'experimentSha256':sha(Path(__file__).read_bytes()),'protocolSha256':x.protocol_sha,'labelKinds':{k:v['labelKind'] for k,v in p['splits'].items()},'encoder':encoder.provenance,'baselinePins':{k:PINS[k] for k in baselines},'donorPins':{k:PINS[k] for k in ('e5','typed')},'trainingAdmitted':False,'productionEligible':False,'activation':False,'independentGoldVerified':False}
    def compare(rows): return {k:metrics(rows,baseline_predictions(rows,enc,w)) for k,w in baselines.items()}
    if x.phase=='fit':
        tx,dx=embed_rows(train,encoder),embed_rows(dev,encoder); h,t,rs,i=select(dev,dx,train,tx)
        write(x.out,{'schema':'butler.e5-core-lock/v1',**common,'head':h,'threshold':t,'arms':ARMS,'devReports':rs,'selectedArm':i,'devBaselines':compare(dev),'trainIdentity':ti,'devIdentity':di,'testRead':False})
    else:
        need(lock['experimentSha256']==common['experimentSha256'] and lock['encoder']==common['encoder'] and lock['baselinePins']==common['baselinePins'] and lock['donorPins']==common['donorPins'], 'runtime/weight drift')
        xs=embed_rows(test,encoder); pred=head_predictions(lock['head'],lock['threshold'],xs)
        native=None
        if x.native_bin:
            from core_native_replay import native_replay
            native=native_replay(x.native_bin,x.native_bin_sha,lock['head'],lock['threshold'],xs)
            need(native['labels']==pred,'native decision mismatch')
            native={k:v for k,v in native.items() if k!='labels'}
        write(x.out,{'schema':'butler.e5-core-test/v1',**common,'lockSha256':x.lock_sha,'candidate':metrics(test,pred),'baselines':compare(test),'testIdentity':ei,'nativeParity':native})


if __name__ == '__main__':
    main()
