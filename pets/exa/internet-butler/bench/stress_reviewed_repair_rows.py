"""Synthetic randomized admission checks; not training data or model eval."""
import copy
import json
import os
import random
import sys
from reviewed_repair_rows import prepare
from test_reviewed_repair_rows import fixture

seed = int(sys.argv[1])
rng = random.Random(seed)
counts = {'valid': 0, 'invalid': 0}
for i in range(1000):
    s, d = fixture()
    split = rng.choice(list(s))
    row = s[split][0]
    if rng.randrange(2):
        row['options'].reverse()
        row['gold'] = [1]
    mode = rng.randrange(6)
    if mode == 1:
        row['gold'] = [True]
    elif mode == 2:
        row['options'][0]['sha256'] = '0'*64
    elif mode == 3:
        row['options'][1] = copy.deepcopy(row['options'][0])
    elif mode == 4:
        d[row['source_sha256']] += b'!'
    elif mode == 5:
        row['family'] = next(s[k][0]['family'] for k in s if k != split)
    try:
        result = prepare(s, d)
    except ValueError:
        assert mode != 0
        counts['invalid'] += 1
    else:
        assert mode == 0 and result['rows'][split][0]['gold'] == row['gold']
        assert result['provenance'][split][0]['options'] == row['options']
        assert not result['trainingAdmitted'] and not result['productionEligible']
        counts['valid'] += 1
print(json.dumps({'pid': os.getpid(), 'seed': seed, **counts}))
