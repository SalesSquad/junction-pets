"""Synthetic differential test of valid inputs and malformed numeric receipt mutations.
Run in scratch with baseline.py from the previous source revision.
"""
import json, multiprocessing as mp, os, random, time
import baseline as old
import decision_qualification as new
from test_qualification_boundary import valid


def run(seed):
    rng=random.Random(seed)
    unchanged=0; rejected=0; previously_eligible=0; exceptions=0
    for _ in range(1000):
        r=valid()
        for k in ('coverage','clusterSelectiveRiskUpper95','classwiseECE','unknownRecall','falseUnknown'):
            r[k]=rng.random()
        for k in ('pairedVsJevLower95','pairedVsBestBaselineLower95'):
            r[k]=rng.uniform(-1,1)
        assert old.assess(r)==new.assess(r)
        unchanged+=1
        r=valid(); k=rng.choice(('privateEgressCount','citationGateFailures','sliceRegressions','pairedVsJevLower95','pairedVsBestBaselineLower95','coverage','batch100BudgetMs'))
        if k.endswith('Count') or k in ('citationGateFailures','sliceRegressions'):
            r[k]=rng.choice((False,0.,None,'0',-1))
        elif k.startswith('paired'):
            r[k]=rng.choice((1.01,100.,-1.01,10**400))
        else:
            r[k]=10**400
        assert not new.assess(r)['eligible']
        rejected+=1
        try: previously_eligible+=int(old.assess(r)['eligible'])
        except OverflowError: exceptions+=1
    return dict(pid=os.getpid(),seed=seed,unchanged=unchanged,rejected=rejected,previously_eligible=previously_eligible,previous_overflow_errors=exceptions)

if __name__=='__main__':
    t=time.monotonic()
    with mp.Pool(12) as pool: results=pool.map(run,range(1,13),chunksize=1)
    summary={k:sum(r[k] for r in results) for k in ('unchanged','rejected','previously_eligible','previous_overflow_errors')}
    print(json.dumps({'scope':'synthetic receipt boundary regression, not independent release or model qualification','results':results,'totals':summary,'elapsed_seconds':time.monotonic()-t},indent=2))
