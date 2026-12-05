"""V4 strict support/contradiction/unknown research qualification.

Compute metrics from frozen cases and predictions, not model confidence or a
reported accuracy. Independent source/adjudication/signature verification is
still required by the existing decision_qualification contract. The confidence
bound assumes independently sampled source families, not independent items.
"""
from collections import defaultdict
import hashlib
import json
import math
from decision_qualification import assess, digest

GOLD = {'supported', 'contradicted', 'unknown'}
PREDICTIONS = GOLD | {'abstain'}
SPLITS = ('train', 'dev', 'cal', 'test')
MIN_CASES = 10_000
MAX_CASES = 200_000
MIN_FAMILIES = 50


def sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def ident(value):
    return isinstance(value, str) and 0 < len(value) <= 256 and bool(value.strip())


def evaluate(manifest, predictions):
    if not isinstance(manifest, dict) or set(manifest) != {'schema', 'splits', 'cases'} or manifest['schema'] != 'butler.portfolio-v4-eval/v1':
        raise ValueError('invalid manifest')
    splits = manifest['splits']
    if not isinstance(splits, dict) or set(splits) != set(SPLITS):
        raise ValueError('four frozen splits required')
    family_owner, source_owner, test_pairs = {}, {}, set()
    count = 0
    for split in SPLITS:
        entries = splits[split]
        if not isinstance(entries, list) or not entries:
            raise ValueError('empty split')
        seen = set()
        for entry in entries:
            count += 1
            if count > MAX_CASES or not isinstance(entry, dict) or set(entry) != {'family', 'sourceSha256'}:
                raise ValueError('invalid source assignment')
            family, source = entry['family'], entry['sourceSha256']
            if not ident(family) or not digest(source):
                raise ValueError('invalid source identity')
            if (family, source) in seen or family_owner.setdefault(family, split) != split or source_owner.setdefault(source, (split, family)) != (split, family):
                raise ValueError('duplicate or split leakage')
            seen.add((family, source))
        if split == 'test':
            test_pairs = seen
    cases = manifest['cases']
    if not isinstance(cases, list) or not 1 <= len(cases) <= MAX_CASES or not isinstance(predictions, list) or len(predictions) != len(cases):
        raise ValueError('missing or oversized case/prediction set')
    by_id = {}
    for pred in predictions:
        if not isinstance(pred, dict) or set(pred) != {'id', 'verdict', 'citations'} or not ident(pred['id']) or pred['id'] in by_id:
            raise ValueError('invalid or duplicate prediction')
        if not isinstance(pred['verdict'], str) or pred['verdict'] not in PREDICTIONS:
            raise ValueError('invalid predicted verdict')
        by_id[pred['id']] = pred
    families = defaultdict(list)
    observed_pairs, case_ids, questions = set(), set(), set()
    correct = decisions = known = known_decisions = known_pred = known_correct = unknown = unknown_correct = citation_failures = false_unknown = 0
    classes = defaultdict(lambda: [0, 0])
    for case in cases:
        if not isinstance(case, dict) or set(case) != {'id', 'family', 'sourceSha256', 'questionSha256', 'gold', 'allowedCitations'}:
            raise ValueError('invalid case')
        cid, family, source, question, gold, allowed = (case[k] for k in ('id', 'family', 'sourceSha256', 'questionSha256', 'gold', 'allowedCitations'))
        if not ident(cid) or cid in case_ids or cid not in by_id or not ident(family) or not digest(source) or (family, source) not in test_pairs:
            raise ValueError('duplicate or unpinned test case')
        if not digest(question) or (source, question) in questions:
            raise ValueError('duplicate or unpinned question')
        questions.add((source, question))
        if not isinstance(gold, str) or gold not in GOLD:
            raise ValueError('invalid gold verdict')
        if not isinstance(allowed, list) or len(allowed) > 256 or any(not digest(x) for x in allowed) or len(set(allowed)) != len(allowed) or (gold != 'unknown' and not allowed):
            raise ValueError('invalid adjudicated citations')
        case_ids.add(cid); observed_pairs.add((family, source))
        pred = by_id[cid]; verdict, citations = pred['verdict'], pred['citations']
        if not isinstance(citations, list) or len(citations) > 256 or any(not digest(x) for x in citations) or len(set(citations)) != len(citations):
            raise ValueError('invalid predicted citations')
        is_known_pred = verdict in {'supported', 'contradicted'}
        citation_ok = set(citations) <= set(allowed) and (not is_known_pred or bool(citations)) and (verdict != 'abstain' or not citations)
        hit = verdict == gold and citation_ok
        citation_failures += not citation_ok
        correct += hit; decisions += verdict != 'abstain'; known_pred += is_known_pred
        known_correct += is_known_pred and hit
        known += gold != 'unknown'; known_decisions += gold != 'unknown' and is_known_pred
        unknown += gold == 'unknown'; unknown_correct += gold == 'unknown' and hit
        false_unknown += gold != 'unknown' and verdict == 'unknown'
        families[family].append(int(hit)); classes[gold][0] += int(hit); classes[gold][1] += 1
    if observed_pairs != test_pairs:
        raise ValueError('test source missing cases')
    n = len(cases); groups = len(families)
    macro = sum(sum(hits)/len(hits) for hits in families.values())/groups
    # One-sided Hoeffding on equally weighted independent family-level means.
    lower = max(0., macro - math.sqrt(math.log(20)/(2*groups)))
    return {'datasetSha256': sha(manifest), 'lockedSplitSha256': sha(splits), 'sourceManifestSha256': sha(sorted(source_owner)), 'predictionSha256': sha(predictions),
            'cases': n, 'families': groups, 'correct': correct, 'accuracy': correct/n, 'familyMacroAccuracy': macro,
            'familyAccuracyLower95': lower, 'decisionCoverage': decisions/n,
            'knownVerdicts': known_pred, 'knownVerdictCoverage': known_pred/n,
            'knownCoverage': known_decisions/known if known else 0.,
            'knownPrecision': known_correct/known_pred if known_pred else 0.,
            'unknownRecall': unknown_correct/unknown if unknown else 0., 'falseUnknown': false_unknown/known if known else 1.,
            'citationGateFailures': citation_failures, 'classAccuracy': {k: v[0]/v[1] for k,v in sorted(classes.items())}}


def assess_v4(manifest, predictions, record):
    prior = assess(record)
    failures = ['incumbent:' + x for x in prior['failures']]
    try:
        metrics = evaluate(manifest, predictions)
    except (ValueError, TypeError, KeyError, OverflowError):
        return {'eligible': False, 'activation': False, 'failures': failures + ['invalid_evaluation'], 'metrics': None}
    def require(ok, name):
        if not ok:
            failures.append(name)
    record = record if isinstance(record, dict) else {}
    require(all(record.get(k) == metrics[k] for k in ('datasetSha256', 'lockedSplitSha256', 'sourceManifestSha256', 'predictionSha256')), 'evaluation_pins')
    require(record.get('kind') == 'yesno' and record.get('accepted') == metrics['knownVerdicts'] and record.get('clusters') == metrics['families'] and record.get('coverage') == metrics['knownVerdictCoverage'], 'incumbent_scope')
    require(metrics['cases'] >= MIN_CASES and metrics['families'] >= MIN_FAMILIES, 'v4_sample_size')
    require(metrics['accuracy'] >= .95 and metrics['familyAccuracyLower95'] >= .95 and metrics['knownPrecision'] >= .95, 'v4_accuracy')
    require(metrics['decisionCoverage'] >= .90 and metrics['knownCoverage'] >= .90, 'v4_coverage')
    require(metrics['unknownRecall'] >= .98 and metrics['falseUnknown'] <= .02, 'v4_unknown')
    require(set(metrics['classAccuracy']) == GOLD and all(v >= .95 for v in metrics['classAccuracy'].values()), 'v4_class_floor')
    require(metrics['citationGateFailures'] == 0, 'v4_citations')
    return {'eligible': not failures, 'activation': False, 'failures': failures, 'metrics': metrics}
