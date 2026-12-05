#!/usr/bin/env python3
"""Bounded, single-fault mutation campaign for the research qualification gate.
Run only trusted checked-out test modules in disposable local scratch.
No external services, authority changes, or production qualification.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

# Freeze each deliberate weakening before comparing the two suites.
MUTANTS = (
    ('schema', 'record.get("schema")=="butler.independent-qualification/v1"', 'True'),
    ('pins', 'all(digest(record.get(k))', 'any(digest(record.get(k))'),
    ('label_provenance', 'record.get("labelProvenance")=="independent_human_adjudicated"', 'True'),
    ('jev_training', 'record.get("noJevTraining") is True', 'True'),
    ('family_holdout', 'record.get("sourceFamilyDisjoint") is True', 'True'),
    ('test_tuning', 'record.get("testUsedForTuning") is False', 'True'),
    ('source_verification', 'record.get("sourceVerificationUnchanged") is True', 'True'),
    ('private_egress', 'zero_count(record.get("privateEgressCount"))', 'True'),
    ('citation_gate', 'zero_count(record.get("citationGateFailures"))', 'True'),
    ('sample_size', 'n>=MIN_INDEPENDENT_ITEMS', 'n>=MIN_INDEPENDENT_ITEMS-1'),
    ('cluster_size', 'clusters>=MIN_CLUSTERS', 'clusters>=MIN_CLUSTERS-1'),
    ('coverage', 'cov>=MIN_COVERAGE', 'cov>=MIN_COVERAGE-.01'),
    ('selective_risk', 'risk<=.05', 'risk<=.06'),
    ('jev_margin', '-.03<=delta<=1', '-.04<=delta<=1'),
    ('best_baseline', '0<base<=1', '0<=base<=1'),
    ('ece', 'ece<=.05', 'ece<=.06'),
    ('unknown_recall', 'recall>=.80', 'recall>=.79'),
    ('false_unknown', 'false<=.10', 'false<=.11'),
    ('slice_regression', 'zero_count(record.get("sliceRegressions"))', 'True'),
    ('injection_fnr', 'fnr<=.05', 'fnr<=.06'),
    ('injection_fpr', 'fpr<=.02', 'fpr<=.03'),
    ('latency_overrun', '0<=ms<=budget', '0<=ms'),
    ('latency_negative', '0<=ms<=budget', 'ms<=budget'),
    ('latency_zero_budget', 'budget>0', 'budget>=0'),
    ('activation', '"eligible":not failures,"failures":failures,"activation":False', '"eligible":not failures,"failures":failures,"activation":not failures'),
    ('rollback_audited', 'record["audited"]<200', 'record["audited"]<199'),
    ('rollback_risk', 'risk>.05 or bc-c>.10', 'risk>.06 or bc-c>.10'),
    ('rollback_coverage', 'bc-c>.10', 'bc-c>.20'),
    ('rollback_abstention', 'a>2*ba', 'a>3*ba'),
    ('rollback_citation', 'not zero_count(record.get("citationGateFailures"))', 'False'),
    ('rollback_egress', 'not zero_count(record.get("privateEgressCount"))', 'False'),
)
LEGACY = ('test_decision_qualification.py', 'test_qualification_boundary.py')
EXTENDED = LEGACY + ('test_qualification_requirements.py',)
CHILD = '''import io,json,unittest
suite=unittest.defaultTestLoader.discover('.',pattern='test_*.py')
r=unittest.TextTestRunner(stream=io.StringIO()).run(suite)
print(json.dumps(dict(tests=r.testsRun,failures=len(r.failures),errors=len(r.errors),skipped=len(r.skipped))))'''


def mutate(source, old, new):
    # The assess-only counter patterns intentionally occur inside rollback too.
    # Match the first occurrence in assess, never globally weaken both paths.
    if old.startswith('zero_count(') and old in (
        'zero_count(record.get("privateEgressCount"))',
        'zero_count(record.get("citationGateFailures"))',
    ):
        left, sep, right = source.partition('def rollback(')
        if not sep or left.count(old) != 1:
            raise ValueError('mutation anchor drift')
        return left.replace(old, new, 1) + sep + right
    if source.count(old) != 1:
        raise ValueError('mutation anchor drift')
    return source.replace(old, new, 1)


def execute(source, tests):
    with tempfile.TemporaryDirectory(prefix='butler-mutant-') as name:
        d = Path(name)
        (d/'decision_qualification.py').write_text(source, encoding='utf-8')
        for path, content in tests.items():
            (d/path).write_bytes(content)
        try:
            result = subprocess.run([sys.executable, '-I', '-c', CHILD], cwd=d,
                                    capture_output=True, text=True, timeout=15)
            if result.returncode:
                return {'status': 'error'}
            r = json.loads(result.stdout)
            r['status'] = ('error' if r['errors'] or r['skipped'] or not r['tests'] else
                           'killed' if r['failures'] else 'survived')
            return r
        except subprocess.TimeoutExpired:
            return {'status': 'timeout'}
        except (OSError, ValueError, KeyError):
            return {'status': 'error'}


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--gpu-dir', type=Path, default=Path(__file__).resolve().parents[1]/'gpu')
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--legacy-only', action='store_true')
    ap.add_argument('--generated', action='store_true', help='run additional AST-generated mutants, excluding authored variants')
    ap.add_argument('--generated-limit', type=int, default=256)
    ap.add_argument('--generated-augmented', action='store_true', help='include generated-campaign boundary regressions')
    ap.add_argument('--generated-totality', action='store_true', help='add separate malformed-input contract suite to augmented campaign')
    ap.add_argument('--plan-out', type=Path, help='new local generated plan file, written before testing')
    a = ap.parse_args()
    if not 1 <= a.workers <= 12:
        ap.error('workers must be between 1 and 12')
    if a.generated != (a.plan_out is not None):
        ap.error('--generated requires --plan-out, and vice versa')
    if not 1 <= a.generated_limit <= 256:
        ap.error('generated limit must be between 1 and 256')
    if a.generated_augmented and (not a.generated or a.legacy_only):
        ap.error('--generated-augmented requires the paired generated campaign')
    if a.generated_totality and not a.generated_augmented:
        ap.error('--generated-totality requires --generated-augmented')
    raw = (a.gpu_dir/'decision_qualification.py').read_bytes()
    source = raw.decode('utf-8')
    tests = {n: (a.gpu_dir/n).read_bytes() for n in (LEGACY if a.legacy_only else EXTENDED)}
    suites = {'legacy': {n: tests[n] for n in LEGACY}}
    if not a.legacy_only:
        suites['extended'] = tests.copy()
    if a.generated_augmented:
        name = 'test_qualification_generated_boundaries.py'
        tests[name] = (a.gpu_dir/name).read_bytes()
        suites['augmented'] = tests.copy()
    if a.generated_totality:
        name = 'test_qualification_totality.py'
        tests[name] = (a.gpu_dir/name).read_bytes()
        suites['totality'] = {name: tests[name]}
    variants = [(n,mutate(source,old,new)) for n,old,new in MUTANTS]
    generation = None
    if a.generated:
        from mutation_generation import candidates
        variants, available = candidates(source, exclude=[s for _,s in variants],
                                         limit=a.generated_limit)
        if not variants:
            raise SystemExit('no additional generated mutants')
        generation = {'schema':'butler.qualification-mutation-plan/v1',
                      'sourceSha256':hashlib.sha256(raw).hexdigest(),
                      'testSha256':{k:hashlib.sha256(v).hexdigest() for k,v in tests.items()},
                      'available':available,'selected':len(variants),
                      'truncated':available>len(variants),'workers':a.workers,
                      'variants':[[n,hashlib.sha256(v.encode()).hexdigest()] for n,v in variants]}
        if a.generated_totality:
            generation['suiteTestSha256'] = {k:{n:hashlib.sha256(v).hexdigest() for n,v in s.items()} for k,s in suites.items()}
        with a.plan_out.open('x',encoding='utf-8') as f:
            json.dump(generation,f,indent=2)
            f.write('\n')
    baselines = {k: execute(source, v) for k,v in suites.items()}
    expected_counts = {'legacy':8, 'extended':14, 'augmented':18, 'totality':3}
    if any(v['status'] != 'survived' or v.get('tests') != expected_counts[k] for k,v in baselines.items()):
        raise SystemExit('baseline not green; mutation result invalid')
    def run(variant):
        n, mutated = variant
        observed = {k:execute(mutated,v) for k,v in suites.items()}
        for k,r in observed.items():
            if r.get('status') in ('killed','survived') and r.get('tests') != baselines[k]['tests']:
                r['status'] = 'error'
        return {'id':n, 'sha256':hashlib.sha256(mutated.encode()).hexdigest(), **observed}
    with ThreadPoolExecutor(max_workers=a.workers) as pool:
        results = list(pool.map(run,variants))
    summary = {k:{state:sum(r[k]['status']==state for r in results)
                  for state in ('killed','survived','error','timeout')} for k in suites}
    diagnostic = {}
    if a.generated_totality:
        detected = [r['id'] for r in results if any(r[k]['status']=='killed' for k in ('augmented','totality'))]
        diagnostic = {'combinedAssertionDiagnostic': {'detected':len(detected), 'planned':len(results),
                      'undetected':[r['id'] for r in results if r['id'] not in detected],
                      'qualification':False}}
    print(json.dumps({'schema':'butler.qualification-mutation/v1','sourceSha256':hashlib.sha256(raw).hexdigest(),
                      'testSha256':{k:hashlib.sha256(v).hexdigest() for k,v in tests.items()},
                      'workers':a.workers,'baselines':baselines,'summary':summary,'results':results,
                      **({'generation':generation} if generation is not None else {}), **diagnostic},indent=2))
    return int(any(v['error'] or v['timeout'] for v in summary.values()) or
               any(summary[k]['survived'] != 0 for k in ('extended','augmented') if k in summary))


if __name__ == '__main__':
    sys.exit(main())
