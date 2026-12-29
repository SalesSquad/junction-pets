"""Bounded work-phase evidence advice over existing Butler structured evidence.
No provider call, task dispatch, source admission, or execution authority.
"""
from portfolio_grounding import Scope, hex_digest
from portfolio_json_evidence import StructuredEvidence

PHASES = {"before", "during", "after"}
MAX_CLAIMS = 32

def advise(context, evidence, claims, *, ranker=None):
    if not isinstance(context, dict) or set(context) != {"workId", "phase", "tenant", "entity", "revision"}:
        raise ValueError("invalid work context")
    wid, phase, tenant, entity, revision = (context[k] for k in ("workId", "phase", "tenant", "entity", "revision"))
    if (not isinstance(wid, str) or not wid.strip() or len(wid)>256
            or not isinstance(phase, str) or phase not in PHASES
            or not hex_digest(revision,(40,64))
            or any(not isinstance(value, str) or not value.strip() or len(value)>256
                   for value in (tenant, entity))):
        raise ValueError("invalid work identity")
    if not isinstance(evidence, StructuredEvidence) or not isinstance(claims, list) or not 1 <= len(claims) <= MAX_CLAIMS:
        raise ValueError("invalid admitted evidence or claim count")
    # Validate the complete bounded batch before any optional ranker callback.
    # Capture validated rows so callbacks cannot rewrite later request dictionaries.
    seen=set(); prepared=[]
    for claim in claims:
        if not isinstance(claim,dict) or set(claim)!={"id","scope","value"}:
            raise ValueError("invalid claim")
        cid, scope = claim["id"], claim["scope"]
        if not isinstance(cid,str) or not cid.strip() or len(cid)>128 or cid in seen or not isinstance(scope,Scope):
            raise ValueError("invalid claim identity")
        seen.add(cid)
        if (scope.tenant,scope.entity,scope.revision)!=(tenant,entity,revision):
            raise ValueError("claim outside work scope")
        prepared.append((cid, scope, claim["value"]))
    results=[]
    for cid, scope, value in prepared:
        result=evidence.evaluate(scope,value,ranker)
        results.append({"id":cid, "field":scope.field, **result})
    gaps=[r["id"] for r in results if r["verdict"]!="supported"]
    return {"schema":"butler.work-advice/v1","workId":wid,"phase":phase,"revision":revision,
            "claims":results,"reviewRequired":gaps,"advisoryOnly":True,
            "productionEligible":False,"authorization":"none","activation":False}
