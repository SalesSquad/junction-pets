#!/usr/bin/env python3
"""Join a pinned historical weak-label packet and a new test-only cohort."""
import argparse
import json
from pathlib import Path
from reconstruct_repair_packet import reconstruct, sha
from train_repair_span_diagnostic import load_packet


def combine(prior_bytes, prior_sha, pointers, bodies):
    if sha(prior_bytes) != prior_sha:
        raise ValueError('prior packet digest mismatch')
    prior = json.loads(prior_bytes)
    if not pointers or any(r['split'] != 'test' for r in pointers):
        raise ValueError('new cohort must be test only')
    fresh = json.loads(reconstruct(pointers,bodies))
    if set(prior['documents']) & set(fresh['documents']):
        raise ValueError('document overlap')
    old_families = {r['family'] for rows in prior['splits'].values() for r in rows}
    new_families = {r['family'] for r in fresh['splits']['test']}
    if old_families & new_families:
        raise ValueError('prior/new family overlap')
    # Old test is exposed and not a test anymore. Never move a new test row.
    prior['splits']['train'] += prior['splits']['test']
    prior['splits']['test'] = fresh['splits']['test']
    for r in prior['splits']['test']:
        r['review_id'] = 'assistant-draft-transfer-20261205'
    prior['documents'].update(fresh['documents'])
    return (json.dumps(prior,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode()


if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--prior',type=Path,required=True);p.add_argument('--prior-sha256',required=True)
    p.add_argument('--pointers',type=Path,required=True);p.add_argument('--bodies',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    records=[json.loads(line) for line in a.pointers.read_text().splitlines() if line.strip()]
    result=combine(a.prior.read_bytes(),a.prior_sha256,records,json.loads(a.bodies.read_text()))
    # Validate in memory via existing private scratch file before publishing output.
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        tmp=Path(d)/'packet.json';tmp.write_bytes(result);load_packet(tmp,sha(result))
    with a.out.open('xb') as f:f.write(result)
    print(sha(result))
