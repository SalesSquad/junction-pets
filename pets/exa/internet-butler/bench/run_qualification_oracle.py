#!/usr/bin/env python3
"""Research-only adapter for the existing Python V4 contract and Rust oracle.
No statistical logic, dependency additions, model calls, signing or activation.
The caller must independently verify artifact custody, labels, family assignment,
preregistration, and that both prediction sets use the identical frozen policy.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'gpu'))
from portfolio_qualification import assess_v4, evaluate, digest

LIMIT = 128 * 1024 * 1024
HEADER = 'split\tid\tfamily\tsource_sha256\tquestion_sha256\tgold\tverdict\n'
FIELDS = {'schema', 'calManifest', 'calPredictions', 'testManifest', 'testPredictions', 'record'}


def unique(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError('duplicate JSON key')
        out[key] = value
    return out


def reject_constant(value):
    raise ValueError('nonfinite JSON constant')


def pinned_bytes(path, expected):
    if not digest(expected):
        raise ValueError('invalid expected hash')
    with path.open('rb') as stream:
        raw = stream.read(LIMIT + 1)
    if len(raw) > LIMIT or hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError('artifact size or hash mismatch')
    return raw


def prepare(packet, model_pin, protocol_pin):
    if not isinstance(packet, dict) or set(packet) != FIELDS or packet['schema'] != 'butler.qualification-oracle-input/v1':
        raise ValueError('packet schema')
    record = packet['record']
    if not isinstance(record, dict) or not digest(model_pin) or not digest(protocol_pin) or record.get('modelSha256') != model_pin or record.get('protocolSha256') != protocol_pin:
        raise ValueError('frozen model or protocol mismatch')
    cal, test = packet['calManifest'], packet['testManifest']
    if not isinstance(cal, dict) or not isinstance(test, dict) or set(cal) != set(test) or set(test) != {'schema', 'splits', 'cases'} or cal['schema'] != test['schema'] or cal['splits'] != test['splits']:
        raise ValueError('different locked split inventories')
    # Existing evaluate expects the evaluated partition to be named test.
    # Swap names for calibration validation only; original test pins stay intact.
    splits = dict(cal['splits'])
    splits['cal'], splits['test'] = splits['test'], splits['cal']
    cal_metrics = evaluate({**cal, 'splits': splits}, packet['calPredictions'])
    v4 = assess_v4(test, packet['testPredictions'], record)
    if v4['metrics'] is None or cal_metrics['citationGateFailures'] or v4['metrics']['citationGateFailures']:
        raise ValueError('invalid evaluation or citation')
    rows = [HEADER]
    for part, manifest, predictions in [('cal', cal, packet['calPredictions']), ('test', test, packet['testPredictions'])]:
        by_id = {p['id']: p for p in predictions}
        for c in manifest['cases']:
            fields = (part, c['id'], c['family'], c['sourceSha256'], c['questionSha256'], c['gold'], by_id[c['id']]['verdict'])
            if any(not isinstance(x, str) or any(ord(ch) < 32 or ord(ch) == 127 for ch in x) for x in fields):
                raise ValueError('invalid TSV field')
            rows.append('\t'.join(fields) + '\n')
    if len(rows) - 1 > 200_000:
        raise ValueError('combined row limit')
    return ''.join(rows).encode(), v4


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('packet', 'oracle'):
        parser.add_argument('--' + name, type=Path, required=True)
    for name in ('packet-sha256', 'oracle-sha256', 'model-sha256', 'protocol-sha256'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    try:
        raw = pinned_bytes(args.packet, args.packet_sha256)
        pinned_bytes(args.oracle, args.oracle_sha256)
        packet = json.loads(raw, object_pairs_hook=unique, parse_constant=reject_constant)
        tsv, v4 = prepare(packet, args.model_sha256, args.protocol_sha256)
        if len(tsv) > LIMIT:
            raise ValueError('TSV size limit')
        # Trusted, task-private executable supplied by independent runner.
        r = subprocess.run([str(args.oracle.resolve())], input=tsv, capture_output=True, timeout=120, check=False)
        statistical = r.returncode == 0 and r.stdout.endswith(b'statistical_screen_pass=true\nactivation=false\n')
        valid = r.returncode in (0, 1) and r.stdout.endswith(b'activation=false\n')
        if not valid:
            raise ValueError('invalid Rust oracle result')
        eligible = v4['eligible'] and statistical
        print(json.dumps({'schema': 'butler.qualification-oracle-receipt/v1', 'packetSha256': args.packet_sha256,
                          'oracleSha256': args.oracle_sha256, 'modelSha256': args.model_sha256,
                          'protocolSha256': args.protocol_sha256, 'tsvSha256': hashlib.sha256(tsv).hexdigest(),
                          'v4': v4, 'statisticalScreen': statistical, 'oracleOutput': r.stdout.decode(),
                          'jointResearchScreen': eligible, 'activation': False}, allow_nan=False, sort_keys=True))
        return 0 if eligible else 1
    except (ValueError, TypeError, KeyError, OverflowError, OSError, subprocess.SubprocessError) as exc:
        print(json.dumps({'schema': 'butler.qualification-oracle-receipt/v1', 'errorType': type(exc).__name__,
                          'jointResearchScreen': False, 'activation': False}), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
