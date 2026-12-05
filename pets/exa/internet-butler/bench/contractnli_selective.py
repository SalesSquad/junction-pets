"""Class-specific ContractNLI screening. Research only; never activation.

Threshold search examines development only. Validation uses one held-out
calibration check per predicted class with document-cluster error counts.
"""
import math
import numpy as np
from scipy.special import softmax
from scipy.stats import beta

CLASSES=('support','contradiction')
GRID=(.50,.55,.60,.65,.70,.75,.80,.85,.90,.925,.95,.975,.99)
FDR=.05
MIN_DEV_CASES=15
MIN_TARGET_COVERAGE=.75
DISABLED=1.01


def minimum_zero_error_clusters(alpha=FDR/len(CLASSES), max_risk=FDR):
    return math.ceil(math.log(alpha)/math.log1p(-max_risk))


def _gold(rows):
    if not rows or any(len(r['gold'])!=1 or type(r['gold'][0]) is not int or
                       r['gold'][0] not in (0,1,2) or not r.get('cluster') for r in rows):
        raise ValueError('invalid annotated decision rows')
    return np.asarray([r['gold'][0] for r in rows])


def _check_alignment(matrices, rows):
    groups=[]
    keys=[]
    for part in ('dev','cal','test'):
        q=rows[part]
        x=np.asarray(matrices[part])
        _gold(q)
        if x.shape != (len(q),3) or not np.isfinite(x).all():
            raise ValueError('invalid decision scores')
        ids={r['key'] for r in q}
        if len(ids)!=len(q):
            raise ValueError('duplicate assessed row')
        keys.append({r['key'] for r in q})
        groups.append({r['cluster'] for r in q})
    for i in range(len(groups)):
        for j in range(i):
            if groups[i]&groups[j] or keys[i]&keys[j]:
                raise ValueError('cross-split overlap')


def _temperature(dev, rows):
    y=_gold(rows)
    def loss(temp):
        p=softmax(dev/temp,axis=1)
        return -float(np.log(np.maximum(1e-12,p[np.arange(len(y)),y])).mean())
    return min((.5,.75,1.,1.5,2.,3.,4.,6.),key=loss)


def _events(probs):
    pred=probs.argmax(axis=1)
    conf=probs.max(axis=1)
    shared=(probs==conf[:,None]).sum(axis=1)!=1
    return pred,conf,shared


def _mask(probs, label, threshold):
    p,c,tie=_events(probs)
    return (p==label)&(c>=threshold)&~tie


def _select(dev_probs, rows, precision_target):
    y=_gold(rows)
    cutoffs=[]
    for index,_ in enumerate(CLASSES):
        candidates=[]
        for t in GRID:
            covered=_mask(dev_probs,index,t)
            count=int(covered.sum())
            if count>=MIN_DEV_CASES and float(np.mean(y[covered]==index))>=precision_target:
                candidates.append((count,-t))
        cutoffs.append(-max(candidates)[1] if candidates else DISABLED)
    return tuple(cutoffs)


def _details(probs, rows, cuts):
    gold=_gold(rows)
    parts={}
    mask_any=np.zeros(len(rows),dtype=bool)
    preds=probs.argmax(axis=1)
    for idx,name in enumerate(CLASSES):
        used=_mask(probs,idx,cuts[idx])
        mask_any|=used
        n=int(used.sum()); wrong=int((used&(gold!=idx)).sum())
        subset=np.flatnonzero(used)
        clusters={rows[i]['cluster'] for i in subset}
        bad={rows[i]['cluster'] for i in subset if gold[i]!=idx}
        support=len(clusters); errors=len(bad)
        alpha=FDR/len(CLASSES)
        upper=(None if support==0 else 1. if errors==support else float(beta.ppf(1-alpha,errors+1,support-errors)))
        parts[name]={'threshold':cuts[idx],'accepted':n,'errors':wrong,
                     'precision':(n-wrong)/n if n else None,
                     'acceptedClusters':support,'clustersWithErrors':errors,
                     'upperClusterRisk95':upper}
    eligible=gold!=2
    hits=int((mask_any&(preds==gold)).sum())
    n=int(mask_any.sum())
    return {'classes':parts,'accepted':n,'correct':hits,'precision':hits/n if n else None,
            'knownCoverage':float(mask_any[eligible].mean()) if eligible.any() else None,
            'allQueryCoverage':n/len(gold),
            'falseDecisiveOnUnknown':int((mask_any&~eligible).sum())}


def assess_decisive_cutoffs(scores,rows):
    _check_alignment(scores,rows)
    t=_temperature(scores['dev'],rows['dev'])
    p={k:softmax(scores[k]/t,axis=1) for k in ('dev','cal','test')}
    candidate=_select(p['dev'],rows['dev'],.95)
    advisory=_select(p['dev'],rows['dev'],.90)
    cal=_details(p['cal'],rows['cal'],candidate)
    certified=tuple(x if (cal['classes'][k]['upperClusterRisk95'] is not None and
                     cal['classes'][k]['upperClusterRisk95']<=FDR) else DISABLED
                    for k,x in zip(CLASSES,candidate))
    release_diag=_details(p['test'],rows['test'],certified)
    return {'temperatureFromDevelopment':t,'developmentMinRowsPerClass':MIN_DEV_CASES,
            'minimumZeroErrorClustersPerClass':minimum_zero_error_clusters(),
            'calibrationClustersAvailable':len({r['cluster'] for r in rows['cal']}),
            'nominalPrecisionTarget':.95,'knownCoverageTarget':MIN_TARGET_COVERAGE,
            'candidate':{k:_details(p[k],rows[k],candidate) for k in ('dev','cal','test')},
            'advisoryOnly':{k:_details(p[k],rows[k],advisory) for k in ('dev','cal','test')},
            'calibrationCertifiedTest':release_diag,
            'reachedCoverageTargetOnCertifiedTest':bool(release_diag['knownCoverage'] is not None and
                                                        release_diag['knownCoverage']>=MIN_TARGET_COVERAGE),
            'activation':False,
            'limitations':['Risk is the chance of any wrong selected decision in an assumed independent cluster; not a per-question confidence interval.',
                           'Two one-sided calibration checks, correction across two possible answer classes.',
                           'Development and calibration are separate; historical test is not a release holdout.']}
