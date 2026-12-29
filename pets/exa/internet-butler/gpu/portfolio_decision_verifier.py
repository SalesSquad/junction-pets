"""Recipient-side advisory verification of structured claims, not prose semantics.

The caller must supply independently admitted documents, schema-owner bindings
and reviewed calibration. Model proposals cannot add evidence or authorize work.
An exact scalar match is a statement about the admitted field, not its truth in
the world. No provider, action, permission, or production path is invoked.
"""
from dataclasses import asdict
import math

from decision_qualification import rate
from portfolio_grounding import hex_digest
from portfolio_json_evidence import StructuredEvidence, canonical
from portfolio_qualification import assess_v4, sha
from portfolio_work_advice import advise

KNOWN = {"supported", "contradicted"}
LABELS = KNOWN | {"unknown"}
REFUSAL_THRESHOLD = 1.01


def claim_digest(context, claim):
    """Bind the request to exact work phase, field, revision, scalar type/value."""
    return sha({"context": context, "id": claim["id"], "scope": asdict(claim["scope"]),
                "value": canonical(claim["value"])})


def reviewed_threshold(model_sha, calibration):
    """Reuse V4 qualification; the recipient supplies the independently reviewed
    envelope and its pin, never model proposal metadata. Digests do not establish
    review authenticity. Default refuses every model decision.

    'calibrationThreshold' is a reviewed addition to the incumbent qualification
    record, bound by its full record pin; V4 itself does not attest calibration.
    """
    if calibration is None:
        return REFUSAL_THRESHOLD
    try:
        if not isinstance(calibration, dict) or set(calibration) != {
            "record", "recordSha256", "manifest", "predictions"
        }:
            return REFUSAL_THRESHOLD
        record = calibration["record"]
        if (not isinstance(record, dict) or not hex_digest(calibration["recordSha256"])
                or sha(record) != calibration["recordSha256"]
                or record.get("modelSha256") != model_sha
                or not rate(record.get("calibrationThreshold"))):
            return REFUSAL_THRESHOLD
        outcome = assess_v4(calibration["manifest"], calibration["predictions"], record)
        if outcome["eligible"] is not True:
            return REFUSAL_THRESHOLD
        return record["calibrationThreshold"]
    except (ValueError, TypeError, KeyError, OverflowError):
        return REFUSAL_THRESHOLD


def exact_citations(citations):
    """Canonicalize only JSON arrays/tuples of exact byte-addressed citations."""
    if not isinstance(citations, list) or not 1 <= len(citations) <= 256:
        return None
    result = []
    for citation in citations:
        if not isinstance(citation, (list, tuple)) or len(citation) != 4:
            return None
        source, start, end, span = citation
        if (not hex_digest(source) or not hex_digest(span)
                or type(start) is not int or type(end) is not int
                or not 0 <= start < end):
            return None
        result.append((source, start, end, span))
    return set(result) if len(set(result)) == len(result) else None


def verify_work(context, documents, bindings, claims, proposals, *, model_sha,
                reviewed_calibration=None, unresolved_scopes=()):
    """Return a complete recipient-side work receipt. Missing/invalid model
    outputs refuse; malformed admitted source/context raises before any verdict.

    Each proposal carries the exact request digest, declared model digest,
    unconditional three-class probability masses and its full cited scope.
    Receiver recomputes every claim (including omitted/conflicting observations).
    """
    if not hex_digest(model_sha):
        raise ValueError("expected model digest required")
    evidence = StructuredEvidence(documents, bindings, unresolved_scopes=unresolved_scopes)
    source = advise(context, evidence, claims)
    if not isinstance(proposals, list) or len(proposals) > len(claims):
        raise ValueError("invalid proposal count")
    by_id = {}
    claim_ids = {c["id"] for c in claims}
    for proposal in proposals:
        if (not isinstance(proposal, dict) or not isinstance(proposal.get("id"), str)
                or proposal["id"] not in claim_ids or proposal["id"] in by_id):
            raise ValueError("unbound or duplicate proposal")
        by_id[proposal["id"]] = proposal

    threshold = reviewed_threshold(model_sha, reviewed_calibration)
    rows = []
    for claim, expected in zip(claims, source["claims"]):
        cid = claim["id"]
        p = by_id.get(cid)
        verdict, reason, citations = "abstain", "missing_proposal", []
        if expected["verdict"] not in KNOWN:
            reason = expected["reason"]
        elif p is not None:
            if set(p) != {"id", "claimSha256", "modelSha256", "verdict", "probabilities", "citations"}:
                reason = "invalid_proposal"
            elif p["modelSha256"] != model_sha or p["claimSha256"] != claim_digest(context, claim):
                reason = "proposal_pin_mismatch"
            else:
                probs = p["probabilities"]
                if (not isinstance(probs, dict) or set(probs) != LABELS
                        or any(not rate(v) for v in probs.values())
                        or not math.isclose(sum(probs.values()), 1., rel_tol=0., abs_tol=1e-6)
                        or not isinstance(p["verdict"], str) or p["verdict"] not in LABELS):
                    reason = "invalid_probabilities"
                elif sum(v == max(probs.values()) for v in probs.values()) != 1 or probs[p["verdict"]] != max(probs.values()):
                    reason = "ambiguous_prediction"
                elif p["verdict"] != expected["verdict"]:
                    reason = "prediction_evidence_disagreement"
                elif exact_citations(p["citations"]) != exact_citations(expected["citations"]):
                    reason = "citation_mismatch"
                elif probs[p["verdict"]] < threshold:
                    reason = "calibration_threshold"
                else:
                    verdict, reason = expected["verdict"], "verified_structured_observation"
                    citations = expected["citations"]
        rows.append({"id": cid, "field": expected["field"], "verdict": verdict,
                     "reason": reason, "citations": citations})
    return {"schema": "butler.work-decision-verification/v1",
            "workId": source["workId"], "phase": source["phase"], "revision": source["revision"],
            "modelSha256": model_sha, "threshold": threshold, "claims": rows,
            "reviewRequired": [r["id"] for r in rows if r["verdict"] != "supported"],
            "advisoryOnly": True, "productionEligible": False,
            "authorization": "none", "activation": False}
