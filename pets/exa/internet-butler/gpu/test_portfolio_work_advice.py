import hashlib,json
from portfolio_grounding import Scope
from portfolio_json_evidence import StructuredEvidence,FieldBinding
from portfolio_work_advice import advise
rev="a"*40
def scope(field,tenant="fictional",revision=rev):
 return Scope(tenant,"document-review",revision,field,"receipt","count")
raw=b'{"reviewed": 2, "pending": 1}'
digest=hashlib.sha256(raw).hexdigest()
reviewed,pending,missing=scope("reviewed"),scope("pending"),scope("missing")
evidence=StructuredEvidence({("fictional",digest):raw},[FieldBinding(reviewed,digest,("reviewed",)),FieldBinding(pending,digest,("pending",)),FieldBinding(missing,digest,("missing",))])
context={"workId":"synthetic-work","phase":"before","tenant":"fictional","entity":"document-review","revision":rev}
claims=[{"id":"r","scope":reviewed,"value":2},{"id":"p","scope":pending,"value":0},{"id":"m","scope":missing,"value":0}]
for phase in ("before","during","after"):
 result=advise({**context,"phase":phase},evidence,claims)
 assert result["phase"]==phase and result["reviewRequired"]==["p","m"]
 assert [r["verdict"] for r in result["claims"]]==["supported","contradicted","unknown"]
 assert result["authorization"]=="none" and result["activation"] is False
for bad in (scope("reviewed","other"),scope("reviewed",revision="b"*40)):
 try:advise(context,evidence,[{"id":"x","scope":bad,"value":2}]);raise AssertionError("scope admitted")
 except ValueError:pass
try:advise(context,evidence,[claims[0],claims[0]]);raise AssertionError("duplicate admitted")
except ValueError:pass
print("PASS: 3 work phases, supported/contradicted/unknown, foreign tenant, stale revision, duplicate refusal")
