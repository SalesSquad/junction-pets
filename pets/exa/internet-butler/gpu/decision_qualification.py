"""Research-only acceptance/rollback contract. Does not grant production permissions.
A signed independent release authority must separately verify source-bound evidence.
"""
import math,re
MIN_COVERAGE=.70
MIN_INDEPENDENT_ITEMS=400
MIN_CLUSTERS=50
def finite(x):
    try:
        return type(x) in (int,float) and math.isfinite(x)
    except OverflowError:
        return False

def zero_count(x):return type(x) is int and x==0
def rate(x):return finite(x) and 0<=x<=1
def digest(x):return isinstance(x,str) and bool(re.fullmatch(r"[a-f0-9]{64}",x))
def assess(record):
    failures=[]
    def req(cond,name):
        if not cond:failures.append(name)
    if not isinstance(record,dict):return {"eligible":False,"failures":["missing_record"],"activation":False}
    req(record.get("schema")=="butler.independent-qualification/v1","schema")
    req(all(digest(record.get(k)) for k in ("modelSha256","sourceManifestSha256","datasetSha256","lockedSplitSha256","protocolSha256","receiptSha256")),"source_pins")
    req(record.get("labelProvenance")=="independent_human_adjudicated" and record.get("noJevTraining") is True,"independent_labels")
    req(record.get("sourceFamilyDisjoint") is True and record.get("testUsedForTuning") is False,"holdout")
    req(record.get("sourceVerificationUnchanged") is True and zero_count(record.get("privateEgressCount")) and zero_count(record.get("citationGateFailures")),"authority_privacy")
    n=record.get("accepted",0);clusters=record.get("clusters",0)
    req(type(n) is int and n>=MIN_INDEPENDENT_ITEMS and type(clusters) is int and clusters>=MIN_CLUSTERS,"sample_size")
    cov=record.get("coverage");risk=record.get("clusterSelectiveRiskUpper95")
    req(rate(cov) and cov>=MIN_COVERAGE,"coverage")
    req(rate(risk) and risk<=.05,"selective_risk")
    delta=record.get("pairedVsJevLower95");req(finite(delta) and -.03<=delta<=1,"jev_noninferiority")
    base=record.get("pairedVsBestBaselineLower95");req(finite(base) and 0<base<=1,"baseline")
    ece=record.get("classwiseECE");req(rate(ece) and ece<=.05,"calibration")
    recall=record.get("unknownRecall");false=record.get("falseUnknown")
    req(rate(recall) and recall>=.80 and rate(false) and false<=.10,"unknown")
    req(zero_count(record.get("sliceRegressions")),"slice_regressions")
    if record.get("kind")=="injection":
        fnr=record.get("fnrUpper95");fpr=record.get("fpr")
        req(rate(fnr) and fnr<=.05 and rate(fpr) and fpr<=.02,"injection")
    ms=record.get("batch100P95Ms");budget=record.get("batch100BudgetMs")
    req(finite(ms) and finite(budget) and 0<=ms<=budget and budget>0,"latency")
    return {"eligible":not failures,"failures":failures,"activation":False}
def rollback(record,baseline):
    # Fail closed when required monitoring data is missing, never auto-promote.
    if not isinstance(record,dict) or not isinstance(baseline,dict):return True
    if type(record.get("audited")) is not int or record["audited"]<200:return True
    risk=record.get("clusterSelectiveRiskUpper95");c=record.get("coverage");bc=baseline.get("coverage")
    a=record.get("abstentionRate");ba=baseline.get("abstentionRate")
    if not all(rate(x) for x in (risk,c,bc,a,ba)):return True
    return risk>.05 or bc-c>.10 or a>2*ba or not zero_count(record.get("citationGateFailures")) or not zero_count(record.get("privateEgressCount"))
