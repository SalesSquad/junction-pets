#!/usr/bin/env python3
"""Compare frozen predictions for a portfolio without exporting cases or source text."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import sys

from decision_qualification import digest
from portfolio_qualification import GOLD, evaluate, sha

PROFILE = 'butler.portfolio-cohorts/v1'
RUN = 'butler.portfolio-predictions/v1'
MAX_BYTES = 64 * 1024 * 1024
MIN_FAMILIES = 5
DOMAINS = frozenset({
    'family', 'education', 'legal', 'compliance', 'architecture', 'energy',
    'quality', 'commerce', 'finance', 'communications', 'creative',
})
# Compact syntactic language tags, not an assertion of supported locales.
LANG = re.compile(r'[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?\Z')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def keys(value, expected):
    return isinstance(value, dict) and set(value) == expected


def profile_key(domain, language):
    require(isinstance(domain, str) and domain in DOMAINS, 'unrecognized product domain')
    require(isinstance(language, str) and LANG.fullmatch(language), 'invalid language tag')
    return domain, language


def model_run(run, dataset):
    require(keys(run, {'schema', 'modelSha256', 'datasetSha256', 'predictions'}) and
            run['schema'] == RUN and run['datasetSha256'] == dataset and digest(run['modelSha256']),
            'invalid prediction or dataset pin')
    return run['predictions']


def exact_map(profile, dataset, cases):
    require(keys(profile, {'schema', 'datasetSha256', 'requiredCohorts', 'cohorts'}) and
            profile['schema'] == PROFILE and profile['datasetSha256'] == dataset,
            'invalid cohort manifest or dataset pin')
    required = profile['requiredCohorts']
    require(isinstance(required, list) and 1 <= len(required) <= 256, 'invalid required coverage')
    targets = set()
    for profile_row in required:
        require(keys(profile_row, {'domain', 'language'}), 'invalid required cohort')
        target = profile_key(profile_row['domain'], profile_row['language'])
        require(target not in targets, 'duplicate required cohort')
        targets.add(target)
    rows = profile['cohorts']
    require(isinstance(rows, list) and len(rows) == len(cases), 'case metadata must cover every case exactly once')
    profiles = {}
    for row in rows:
        require(keys(row, {'id', 'domain', 'language'}) and isinstance(row['id'], str) and
                row['id'] in cases and row['id'] not in profiles, 'unmapped or duplicate case metadata')
        key = profile_key(row['domain'], row['language'])
        require(key in targets, 'cohort is absent from required coverage')
        profiles[row['id']] = key
    return targets, profiles


def classify(case, pred):
    verdict = pred['verdict']
    known = verdict in GOLD - {'unknown'}
    citation_ok = set(pred['citations']) <= set(case['allowedCitations']) and (
        bool(pred['citations']) if known else verdict != 'abstain' or not pred['citations'])
    correct = verdict == case['gold'] and citation_ok
    case_known = case['gold'] != 'unknown'
    return {
        'knownGold': case_known,
        'knownAnswers': known,
        'knownAnswersOnKnownGold': known and case_known,
        'correctKnownAnswers': known and correct,
        'wrongKnownAnswers': known and not correct,
        'unknownGold': not case_known,
        'correctUnknown': not case_known and correct,
        'citationFailures': not citation_ok,
        'abstentions': verdict == 'abstain',
        'correct': correct,
    }


def rates(value, total):
    ratio = lambda n, k: n / k if k else None
    return dict(value, knownPrecision=ratio(value['correctKnownAnswers'], value['knownAnswers']),
                actionableCoverage=ratio(value['knownAnswersOnKnownGold'], value['knownGold']),
                unknownRecall=ratio(value['correctUnknown'], value['unknownGold']),
                decisionCoverage=ratio(total - value['abstentions'], total))


def compare(manifest, cohort, incumbent, candidate):
    dataset = sha(manifest)
    a, b = [model_run(run, dataset) for run in (incumbent, candidate)]
    # Retain all current V4 lineage, split, source coverage and citation checks.
    ma, mb = (evaluate(manifest, r) for r in (a, b))
    require(incumbent['modelSha256'] != candidate['modelSha256'], 'expected two model identities')
    cases = {case['id']: case for case in manifest['cases']}
    keys_required, profiles = exact_map(cohort, dataset, cases)
    prior = {row['id']: row for row in a}
    proposed = {row['id']: row for row in b}
    slices = defaultdict(lambda: (Counter(), Counter(), Counter(), set()))
    for cid, case in cases.items():
        first, second = classify(case, prior[cid]), classify(case, proposed[cid])
        x, y, d, families = slices[profiles[cid]]
        x.update(first); y.update(second); families.add(case['family'])
        d.update({
            'cases': 1,
            'newWrongKnownAnswers': second['wrongKnownAnswers'] and not first['wrongKnownAnswers'],
            'newCorrectKnownAnswers': second['correctKnownAnswers'] and not first['correctKnownAnswers'],
            'lostCorrectKnownAnswers': first['correctKnownAnswers'] and not second['correctKnownAnswers'],
            'newCitationFailures': second['citationFailures'] and not first['citationFailures'],
        })
    output = []
    for (domain, lang) in sorted(keys_required):
        x, y, d, families = slices[(domain, lang)]
        n = d['cases']
        a_metrics, b_metrics = rates(x, n), rates(y, n)
        alerts = []
        if len(families) < MIN_FAMILIES: alerts.append('insufficient_source_families')
        if not x['knownGold'] or not x['unknownGold']: alerts.append('missing_known_or_unknown_examples')
        if d['newWrongKnownAnswers']: alerts.append('new_wrong_actionable_answers')
        if d['newCitationFailures']: alerts.append('new_citation_failures')
        if d['lostCorrectKnownAnswers'] > d['newCorrectKnownAnswers']: alerts.append('fewer_correct_actionable_answers')
        if y['knownAnswersOnKnownGold'] < x['knownAnswersOnKnownGold']: alerts.append('lower_actionable_coverage')
        if y['correctUnknown'] < x['correctUnknown']: alerts.append('lower_unknown_recall')
        if (a_metrics['knownPrecision'] is not None and
            (b_metrics['knownPrecision'] is None or b_metrics['knownPrecision'] < a_metrics['knownPrecision'])):
            alerts.append('lower_actionable_precision')
        output.append({'domain': domain, 'language': lang, 'families': len(families),
                       **dict(d), 'cases': n, 'incumbent': a_metrics, 'candidate': b_metrics, 'flags': alerts})
    return {
        'schema': 'butler.portfolio-cohort-diagnostics/v1', 'datasetSha256': dataset,
        'cohortManifestSha256': sha(cohort),
        'incumbentModelSha256': incumbent['modelSha256'], 'candidateModelSha256': candidate['modelSha256'],
        'incumbent': ma, 'candidate': mb,
        'slices': sorted(output, key=lambda row: (
            -row.get('newWrongKnownAnswers', 0), -row.get('newCitationFailures', 0), row['domain'], row['language'])),
        'flaggedCohorts': sum(bool(row['flags']) for row in output),
        'authorization': 'none', 'activation': False,
    }


def pinned_file(path, expected):
    require(digest(expected), 'explicit sha256 pin required')
    with Path(path).open('rb') as handle:
        raw = handle.read(MAX_BYTES + 1)
    require(len(raw) <= MAX_BYTES and hashlib.sha256(raw).hexdigest() == expected, 'input pin mismatch or size limit')
    def unique_pairs(pairs):
        row = dict(pairs)
        require(len(row) == len(pairs), 'duplicate JSON key')
        return row
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique_pairs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('manifest', 'cohorts', 'incumbent', 'candidate'):
        parser.add_argument('--' + name, required=True)
        parser.add_argument('--' + name + '-sha256', required=True)
    args = vars(parser.parse_args())
    try:
        composed = [pinned_file(args[n], args[n + '_sha256']) for n in ('manifest', 'cohorts', 'incumbent', 'candidate')]
        result = compare(*composed)
    except (OSError, ValueError, TypeError, KeyError, OverflowError, RecursionError):
        print('Portfolio cohort diagnostic refused invalid or unpinned input.', file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, sort_keys=True, allow_nan=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
