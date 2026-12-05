#!/usr/bin/env python3
"""Read-only UDF split diagnostics for the existing Butler root-marker corpus.

Repository and family identity checks are separate from six-bit feature
collisions. Marker collisions are not a semantic leakage verdict. The corpus
and its test outcomes are historical/exposed; nothing here grants training or
release authority. No labels or model weights are needed for this audit.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import types

GUARD_SHA256 = 'c6fdf0ea04742dd5aa7d8e08573f39366d590897dc9f2cb2d0403a22bafe9059'
SNAPSHOT_SHA256 = 'd62a8aeba61b7e212d2d7da809732f12a14e7478e2eaba62b63a7648fff1168e'
SOURCE_PROJECTION_BLOB = '452fd101984cd479041f19eb3473021ec0b79f1e'
FIELDS = ('agent', 'readme', 'toolchain', 'tests', 'lock', 'github')
SPLITS = {'train': 'train', 'dev': 'dev', 'cal': 'eval_only', 'test': 'holdout'}
MAX_INPUT_BYTES = 1_000_000
MAX_OBSERVATIONS = 1000


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def pinned_read(path, expected):
    with Path(path).open('rb') as source:
        raw = source.read(MAX_INPUT_BYTES + 1)
    if len(raw) > MAX_INPUT_BYTES or sha(raw) != expected:
        raise ValueError('input does not match pinned bytes')
    return raw


def load_guard(path):
    # Execute only the reviewed immutable UDF source. No ambient module lookup,
    # unpinned package, new dependency or registry. Validate bytes before exec.
    raw = pinned_read(path, GUARD_SHA256)
    module = types.ModuleType('pinned_udf_quality_guard')
    exec(compile(raw, '<pinned UDF quality_guard>', 'exec'), module.__dict__)
    return module


def read_snapshot(path):
    raw = pinned_read(path, SNAPSHOT_SHA256)
    return [tuple(line.split('|')) for line in raw.decode('utf-8').splitlines()]


def manifests(observations):
    if not isinstance(observations, (list, tuple)) or not 1 <= len(observations) <= MAX_OBSERVATIONS:
        raise ValueError('invalid observation count')
    identities, markers = [], []
    names = set()
    patterns = {split: Counter() for split in SPLITS}
    for row in observations:
        if not isinstance(row, (list, tuple)) or len(row) != 5 or any(type(v) is not str for v in row):
            raise ValueError('invalid observation row')
        split, family, name, revision, flags = row
        if (split not in SPLITS or not re.fullmatch(r'[A-Za-z0-9._:-]{1,256}', family)
            or not re.fullmatch(r'[A-Za-z0-9._-]{1,200}', name)
            or not re.fullmatch(r'[a-f0-9]{40}', revision) or not re.fullmatch(r'[01]{6}', flags)):
            raise ValueError('invalid root observation')
        rid = name.casefold()
        if rid in names:
            raise ValueError('duplicate repository identity')
        names.add(rid)
        common = dict(owner='SalesSquad', id=rid, family=family.casefold(),
                      parent='commit:'+revision, split=SPLITS[split])
        # Same immutable commit across repositories is a conservative lineage
        # conflict, not a proof of repository identity. Never reassign splits.
        identities.append(dict(common, task='butler-root-identity',
                               tokens=['repo:'+rid, 'commit:'+revision]))
        markers.append(dict(common, task='butler-root-markers',
                            tokens=[f'{field}:{bit}' for field, bit in zip(FIELDS, flags)]))
        patterns[split][flags] += 1
    if any(not patterns[s] for s in ('train', 'dev', 'test')):
        raise ValueError('missing frozen split')
    return identities, markers, patterns


def audit_observations(observations, guard, work_limit=2_000_000):
    identity, marker, patterns = manifests(observations)
    names = {row['id']: row['split'] for row in identity}
    receipts = {'identity': guard.audit(identity, 1, 1, work_limit, work_scope='cross_split'),
                'marker_exact': guard.audit(marker, 1, 1, work_limit, work_scope='cross_split'),
                'marker_one_bit': guard.audit(marker, 2, 3, work_limit, work_scope='cross_split')}
    summary = {}
    for label, receipt in receipts.items():
        if receipt.get('training_authorized') is not False:
            raise ValueError('unexpected training authority')
        item = {key: receipt[key] for key in ('status', 'complete', 'manifest_sha256', 'threshold',
                                              'possible_cross_split_pairs', 'posting_visits', 'exact_comparisons')}
        item['receiptSha256'] = guard.digest(receipt)
        if receipt['complete']:
            by_split = Counter('/'.join(sorted((names[a], names[b]))) for _, _, a, b, _, _ in receipt['pairs'])
            item.update(matches=len(receipt['pairs']), matchesBySplit=dict(sorted(by_split.items())),
                        familyConflicts=len(receipt['family_conflicts']), parentConflicts=len(receipt['parent_conflicts']))
        summary[label] = item
    complete = all(r['complete'] for r in receipts.values())
    lineage_clear = (complete and receipts['identity']['status'] == 'no_conflict_in_declared_metric')
    return {'schema': 'butler.root-split-diagnostic/v1', 'complete': complete,
            'lineageClearInDeclaredScope': lineage_clear,
            'observations': {s: sum(c.values()) for s, c in patterns.items() if c},
            'distinctMarkerPatterns': {s: len(c) for s, c in patterns.items() if c},
            'testRowsWithSeenTrainMarkerPattern': sum(n for sig, n in patterns['test'].items() if sig in patterns['train']),
            'testPreviouslyExposed': True, 'audit': summary,
            'semanticIndependenceEstablished': False, 'training_authorized': False,
            'productionEligible': False}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--snapshot', required=True, type=Path)
    ap.add_argument('--quality-guard', required=True, type=Path)
    ap.add_argument('--work-limit', type=int, default=2_000_000)
    args = ap.parse_args()
    guard = load_guard(args.quality_guard)
    result = audit_observations(read_snapshot(args.snapshot), guard, args.work_limit)
    result.update(snapshotSha256=SNAPSHOT_SHA256, qualityGuardSha256=GUARD_SHA256,
                  sourceProjectionBlob=SOURCE_PROJECTION_BLOB)
    print(json.dumps(result, indent=2, sort_keys=True, allow_nan=False))
    return 0 if result['complete'] and result['lineageClearInDeclaredScope'] else 2


if __name__ == '__main__':
    raise SystemExit(main())
