#!/usr/bin/env python3
"""Replay reviewed exact receipt fields. No external API or model promotion."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import random
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'gpu'))
from portfolio_grounding import Scope
from portfolio_json_evidence import FieldBinding, StructuredEvidence

BASE = 'eebf5a9e4ea666b09193811ae986790bbb6d6a8b'
# Literal hand-reviewed expectations, not looked up in the evaluation adapter.
FIXTURES = {
 'portfolio-revision-transfer-20261205.json': ('ab8ea47eb8e44361d114cc77dfaff2ee32253f1d', {
   ('activation',):False, ('selectedArm',):0, ('datasets','train','cases'):1440,
   ('datasets','dev','cases'):360, ('datasets','cal','cases'):360, ('datasets','test','cases'):480,
   ('datasets','test','families'):160, ('datasets','train','families'):480,
 }),
 'root-split-diagnostic-20261205.json': ('0d9555bcd841153f34fc416c695875f48396507f', {
   ('actualSnapshot','semanticIndependenceEstablished'):False, ('actualSnapshot','testPreviouslyExposed'):True,
   ('actualSnapshot','observations','train'):30, ('actualSnapshot','observations','test'):18,
   ('actualSnapshot','testRowsWithSeenTrainMarkerPattern'):15, ('actualSnapshot','training_authorized'):False,
   ('budgetStopVerified',):True, ('lanes',0,'manifests'):250,
 }),
 'contractnli-span-pair-20261205.json': ('3f3b9a085e8603cde6e3c2e93fe5cdea16c1b6a9', {
   ('testLoaded',):False, ('productionEligible',):False, ('rows','train'):1600,
   ('rows','dev'):233, ('rows','cal'):225, ('dataset','excludedCrossSplitDocuments'):15,
   ('dataset','documents','train'):423, ('dataset','clusters','dev'):23,
 }),
 'architecture-evidence-20261205.json': ('3693ac1a09b4b8b7cfa88e21616fa381a3064e01', {
   ('productionEligible',):False, ('checkpointReloadExact',):True, ('trials',):8,
   ('epochs',):4, ('optimizerUpdates',):480, ('datasets','train','n'):960,
   ('datasets','dev','n'):240, ('datasets','test','n'):360,
 }),
}


def d(raw):
    return hashlib.sha256(raw).hexdigest()


def scope(name, field, revision=BASE, tenant='owner'):
    return Scope(tenant, name, revision, field, 'reviewed_json', 'literal')


def result(index, key, value, expected, raw, counts):
    out = index.evaluate(key, value)
    counts['total'] += 1
    counts['exact'] += out['verdict'] == expected
    counts['knownExpected'] += expected in {'supported','contradicted'}
    if out['verdict'] in {'supported','contradicted'}:
        counts['decisive'] += 1
        counts['decisiveCorrect'] += out['verdict'] == expected
        if not out['citations']:
            counts['badCitations'] += 1
        for corpus, lo, hi, pin in out['citations']:
            counts['badCitations'] += (d(raw) != corpus or not 0 <= lo < hi <= len(raw) or d(raw[lo:hi]) != pin)
    elif out['citations']:
        counts['badCitations'] += 1


def summarize(c):
    return {'counts': dict(c), 'accuracy': c['exact']/c['total'],
            'precisionAmongDecisive': c['decisiveCorrect']/c['decisive'] if c['decisive'] else None,
            'decisiveCoverage': c['decisive']/c['total']}


def real(directory):
    counts, pins = Counter(), {}
    for filename, (expected, fields) in FIXTURES.items():
        raw = (directory/filename).read_bytes()
        if hashlib.sha1(f'blob {len(raw)}\0'.encode()+raw).hexdigest() != expected:
            raise ValueError('receipt pin mismatch')
        source = d(raw)
        pins[filename] = expected
        routes = [FieldBinding(scope(filename,str(k)), source, k) for k in fields]
        index = StructuredEvidence({('owner',source):raw}, routes)
        for field, literal in fields.items():
            key = scope(filename,str(field))
            result(index,key,literal,'supported',raw,counts)
            wrong = not literal if type(literal) is bool else literal+1
            result(index,key,wrong,'contradicted',raw,counts)
            result(index,scope(filename,str(field),revision='a'*40),literal,'unknown',raw,counts)
            result(index,scope(filename,str(field),tenant='other'),literal,'unknown',raw,counts)
    return dict(summarize(counts), sourceReceipts=pins, sourceRevision=BASE, sourceFamilies=len(pins))


def synthetic():
    r = random.Random(20261205)
    counts = Counter()
    for i in range(240):
        label = ['lähtö','Abfahrt','salida','departure'][i%4]
        n = r.randrange(100_000,900_000)
        raw = json.dumps({'📘': [{'decoy':n+1,label:n}, {label:n+1,'other':True}]},
                         ensure_ascii=i%2==0, indent=i%3).encode()
        key = scope('fictional',label)
        digest = d(raw)
        idx = StructuredEvidence({('owner',digest):raw}, [FieldBinding(key,digest,('📘',0,label))])
        result(idx,key,n,'supported',raw,counts)
        result(idx,key,n+1,'contradicted',raw,counts)
        result(idx,key,str(n),'contradicted',raw,counts)
        result(idx,scope('fictional',label,tenant='outsider'),n,'unknown',raw,counts)
    return summarize(counts)


def refusal_checks():
    outcome = {}
    key = scope('fictional','limit')
    raw = b'{"value":6}'; digest = d(raw)
    for name, body, pin in [('duplicate_key',b'{"value":5,"value":6}',None),
                            ('wrong_pin',raw,'0'*64),('trailing_tokens',b'{"value":6} {}',None)]:
        pin = pin or d(body)
        try:
            StructuredEvidence({('owner',pin):body}, [FieldBinding(key,pin,('value',))])
        except ValueError:
            outcome[name]=True
        else:
            outcome[name]=False
    body = b'{"value":7}'; pin=d(body)
    conflicted = StructuredEvidence({('owner',digest):raw,('owner',pin):body},
                                [FieldBinding(key,digest,('value',)),FieldBinding(key,pin,('value',))])
    outcome['conflicting_authorized_rows'] = conflicted.evaluate(key,6)['verdict']=='unknown'
    incomplete = StructuredEvidence({('owner',digest):raw,('owner',pin):body},
                                [FieldBinding(key,digest,('value',)),FieldBinding(key,pin,('missing',))])
    outcome['incomplete_authorized_scope'] = incomplete.evaluate(key,6)['verdict']=='unknown'
    outcome['unsupported_claim'] = incomplete.evaluate(key,0.6)['verdict']=='abstain'
    return outcome


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--receipts', required=True, type=Path)
    args = parser.parse_args()
    output = {'schema':'butler.structured-json-evidence-replay/v1',
              'actualReceipts':real(args.receipts), 'synthetic':synthetic(),
              'refusals':refusal_checks(), 'productionEligible':False,
              'limitations':'literal structured fields with owner-provided mapping; four hand-reviewed historical receipts; no natural-language inference or independently sampled corpus'}
    for item in (output['actualReceipts'], output['synthetic']):
        if item['accuracy'] != 1 or item['counts']['badCitations']:
            raise SystemExit('mismatch')
    if not all(output['refusals'].values()):
        raise SystemExit('unexpected admission')
    print(json.dumps(output,indent=2,sort_keys=True,allow_nan=False))


if __name__ == '__main__':
    main()
