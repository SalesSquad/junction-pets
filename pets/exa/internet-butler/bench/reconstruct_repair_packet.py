#!/usr/bin/env python3
"""Reconstruct a diagnostic packet from private, caller-supplied PR body snapshots.
Never fetches, posts, authorizes access or authenticates a reviewer.
"""
import argparse
import hashlib
import json
from pathlib import Path


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def reconstruct(records, bodies):
    splits = {k: [] for k in ('train','dev','cal','test')}
    documents = {}
    for r in records:
        key = f"{r['repo']}#{r['pr']}"
        body = bodies[key]
        if body['head'] != r['head'] or not isinstance(body['body'], str):
            raise ValueError('PR head mismatch')
        u16 = body['body'].encode('utf-16-le')
        values = []
        if len(r['spans']) != 2:
            raise ValueError('two passages required')
        for start, n, pin in r['spans']:
            if type(start) is not int or type(n) is not int or start < 0 or n <= 0 or 2*(start+n) > len(u16):
                raise ValueError('invalid source interval')
            value = u16[2*start:2*(start+n)].decode('utf-16-le').encode('utf-8')
            if sha(value) != pin:
                raise ValueError('PR passage digest mismatch')
            values.append(value)
        a, b = values
        raw = a+b'\n'+b
        pin = sha(raw)
        if pin != r['sha256']:
            raise ValueError('assembled document digest mismatch')
        if pin in documents:
            raise ValueError('duplicate document')
        documents[pin] = raw.decode('utf-8')
        spans = [{'start':0,'end':len(a),'sha256':sha(a)},
                 {'start':len(a)+1,'end':len(raw),'sha256':sha(b)}]
        for cid, claim, gold, reverse in r['claims']:
            if type(gold) is not int or gold not in (0,1) or type(reverse) is not bool:
                raise ValueError('invalid annotation')
            splits[r['split']].append({'id':cid,'family':r['repo'].split('/',1)[1].casefold(),
                'review_id':'assistant-draft-20261205','source_sha256':pin,'claim':claim,
                'options':spans[::-1] if reverse else spans[:],'gold':[gold]})
    packet = {'schema':'butler.repair-span-diagnostic/v1',
              'provenance':'assistant-authored weak labels; original PR-author text; not independent',
              'splits':splits,'documents':documents}
    return (json.dumps(packet,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode()


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--pointers',type=Path,required=True)
    p.add_argument('--bodies',type=Path,required=True,help='Private JSON mapping owner/repo#PR to {head, body}')
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    records=[json.loads(line) for line in a.pointers.read_text().splitlines() if line.strip()]
    result=reconstruct(records,json.loads(a.bodies.read_text()))
    with a.out.open('xb') as f:
        f.write(result)
    print(sha(result))
