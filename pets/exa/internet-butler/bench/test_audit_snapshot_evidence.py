"""Pure adapter unit checks plus explicit pinned-UDF differential qualification."""
import argparse
from collections import Counter
from itertools import combinations
import json
import multiprocessing as mp
import os
from pathlib import Path
import random
import tempfile
import unittest
import audit_snapshot_evidence as exp


def row(i, split='train', family=None, revision=None, flags='111110'):
    return (split, family or f'family-{i}', f'project-{i}', revision or f'{i+1:040x}', flags)


def fixture():
    return [row(0), row(1, 'dev'), row(2, 'test')]


def expected(rows):
    """Independent quadratic oracle over raw observations, no UDF manifests."""
    names = {r[2].casefold() for r in rows}
    if len(names) != len(rows):
        raise ValueError('duplicate repository identity')
    family, parent = {}, {}
    exact, near = Counter(), Counter()
    count = 0
    for s, f, _, rev, _ in rows:
        family.setdefault(f.casefold(), set()).add(s)
        parent.setdefault(rev, set()).add(s)
    for a, b in combinations(rows, 2):
        if a[0] == b[0]:
            continue
        count += 1
        key = '/'.join(sorted((exp.SPLITS[a[0]], exp.SPLITS[b[0]])))
        distance = sum(x != y for x, y in zip(a[4], b[4]))
        if distance == 0:
            exact[key] += 1
        if distance <= 1:
            near[key] += 1
    train = {r[4] for r in rows if r[0] == 'train'}
    return (sum(len(v) > 1 for v in family.values()), sum(len(v) > 1 for v in parent.values()),
            count, dict(exact), dict(near), sum(r[0] == 'test' and r[4] in train for r in rows))


def check(rows, result):
    f, p, count, exact, near, seen = expected(rows)
    if not result['complete'] or result['lineageClearInDeclaredScope'] != (f == 0 and p == 0):
        raise AssertionError('unexpected completeness or lineage outcome')
    if result['training_authorized'] is not False or result['productionEligible'] is not False or result['semanticIndependenceEstablished'] is not False:
        raise AssertionError('authority boundary')
    if result['testRowsWithSeenTrainMarkerPattern'] != seen:
        raise AssertionError('train pattern count')
    for label, matches in [('identity', {}), ('marker_exact', exact), ('marker_one_bit', near)]:
        a = result['audit'][label]
        if (a['familyConflicts'], a['parentConflicts'], a['possible_cross_split_pairs'],
            a['matches'], a['matchesBySplit']) != (f, p, count, sum(matches.values()), matches):
            raise AssertionError(f'pair/lineage mismatch: {label}')


class AdapterTests(unittest.TestCase):
    def test_feature_views_do_not_mix_identity_and_markers(self):
        a, b, patterns = exp.manifests(fixture())
        self.assertEqual(a[0]['tokens'], ['repo:project-0', 'commit:'+'1'.zfill(40)])
        self.assertEqual(b[0]['tokens'], ['agent:1','readme:1','toolchain:1','tests:1','lock:1','github:0'])
        self.assertEqual(b[2]['split'], 'holdout')
        self.assertEqual(patterns['train'], {'111110': 1})

    def test_invalid_rows_and_missing_splits(self):
        for bad in (None, [], [row(0)], fixture()+[row(3, 'unknown')],
                    fixture()+[row(3, family='  ')], fixture()+[row(3, flags='11111')],
                    fixture()+[row(3, revision='g'*40)], fixture()+[(1, 'f', 'name', 'a'*40, '111111')],
                    fixture()+[('train','x','PROJECT-0','b'*40,'111111')]):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                exp.manifests(bad)

    def test_pins_fail_before_guard_execution(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)/'not-guard.py'
            p.write_text("raise AssertionError('must never execute')\n")
            with self.assertRaisesRegex(ValueError, 'pinned bytes'):
                exp.load_guard(p)
            with self.assertRaisesRegex(ValueError, 'pinned bytes'):
                exp.read_snapshot(p)

    def test_casefold_family_and_commit_lineage_preserved(self):
        a, b, _ = exp.manifests([row(0, family='Family'), row(1, 'dev', family='family'),
                                row(2, 'test', revision='1'.zfill(40))])
        self.assertEqual(a[0]['family'], a[1]['family'])
        self.assertEqual(a[0]['parent'], a[2]['parent'])
        self.assertEqual([r['parent'] for r in a], [r['parent'] for r in b])


def lane(path, seed_start, count):
    guard = exp.load_guard(path)
    rows_n = pairs = 0
    for seed in range(seed_start, seed_start+count):
        rng = random.Random(seed)
        rows = [row(i, ('train', 'dev', 'test')[i] if i<3 else rng.choice(tuple(exp.SPLITS)),
                    family=f'f{rng.randrange(1, 25)}', revision=f'{rng.randrange(1, 70):040x}',
                    flags=f'{rng.randrange(64):06b}') for i in range(rng.randrange(3, 100))]
        result = exp.audit_observations(rows, guard)
        check(rows, result)
        rng.shuffle(rows)
        if result != exp.audit_observations(rows, guard):
            raise AssertionError('input-order dependence')
        rows_n += len(rows)
        pairs += result['audit']['identity']['possible_cross_split_pairs']
    return {'pid': os.getpid(), 'seedStart': seed_start, 'manifests': count,
            'observations': rows_n, 'crossSplitPairChecks': pairs}


def qualify(path, snapshot, workers, per_worker):
    guard = exp.load_guard(path)
    rows = exp.read_snapshot(snapshot)
    result = exp.audit_observations(rows, guard)
    check(rows, result)
    blocked = exp.audit_observations(rows, guard, 1)
    if blocked['complete'] or blocked['lineageClearInDeclaredScope'] or blocked['training_authorized']:
        raise AssertionError('budget stop not propagated')
    for item in blocked['audit'].values():
        if not item['complete'] and 'matches' in item:
            raise AssertionError('partial matches advertised')
    with mp.Pool(workers) as pool:
        lanes = pool.starmap(lane, [(path, 8000+i*per_worker, per_worker) for i in range(workers)])
    if len({r['pid'] for r in lanes}) != workers:
        raise AssertionError('distinct worker count not observed')
    return {'actualSnapshot': result, 'budgetStopVerified': True, 'lanes': lanes}


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--quality-guard', required=True)
    p.add_argument('--snapshot', required=True)
    p.add_argument('--workers', type=int, default=4)
    p.add_argument('--per-worker', type=int, default=250)
    a = p.parse_args()
    if not 1 <= a.workers <= 12 or not 1 <= a.per_worker <= 1000:
        p.error('bounded worker and fixture counts')
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(AdapterTests))
    if not result.wasSuccessful():
        raise SystemExit(1)
    print(json.dumps(qualify(a.quality_guard, a.snapshot, a.workers, a.per_worker), indent=2, sort_keys=True, allow_nan=False))
