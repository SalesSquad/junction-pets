"""Independent, provider-free reconstruction of Council's public state machine."""
from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import re

ID = re.compile(r"^[a-z0-9][a-z0-9._:/-]{0,99}$")
DIGEST = re.compile(r"^sha256:([a-f0-9]{64})$")
SHA = re.compile(r"^[a-f0-9]{40}$")
ALLOWED = {"synthetic", "public"}


class ContractError(ValueError):
    pass


def _time(value):
    if not isinstance(value, str) or not value.endswith("Z"):
        raise ContractError("invalid timestamp")
    try:
        return datetime.fromisoformat(value[:-1] + "+00:00")
    except ValueError as exc:
        raise ContractError("invalid timestamp") from exc


def decode_chain(caller, requests, now):
    """Validate and normalize the exact two-hop, read-only collaboration chain."""
    if not isinstance(requests, list) or len(requests) != 2:
        raise ContractError("exactly two requests required")
    out = []
    for depth, raw in enumerate(requests):
        r = deepcopy(raw)
        required = {"schemaVersion", "kind", "requestId", "conversationId", "tenantId",
                    "actorPetId", "recipientPetId", "capabilityId", "authorityRef", "sourceSha",
                    "requestedEffect", "createdAt", "expiresAt", "depth", "context", "budget"}
        if not isinstance(r, dict) or not required <= r.keys():
            raise ContractError("required fields missing")
        if r["schemaVersion"] != "pet-collaboration.v1" or r["kind"] != "request":
            raise ContractError("unsupported version")
        if r["tenantId"] != caller["tenantId"] or r["requestedEffect"] != "read":
            raise ContractError("authority/effect boundary")
        if r["depth"] != depth or not SHA.fullmatch(r["sourceSha"]):
            raise ContractError("depth or source invalid")
        if any(not isinstance(r[k], str) or not ID.fullmatch(r[k]) for k in
               ("requestId", "conversationId", "actorPetId", "recipientPetId", "capabilityId", "authorityRef")):
            raise ContractError("invalid identifier")
        context, budget = r["context"], r["budget"]
        if set(context) != {"ref", "digest", "dataClass"} or not DIGEST.fullmatch(context["digest"]):
            raise ContractError("invalid scoped context")
        if context["dataClass"] not in ALLOWED:
            raise ContractError("private context denied")
        if set(budget) != {"maxTokens", "maxDepth"} or type(budget["maxTokens"]) is not int or not 1 <= budget["maxTokens"] <= 4096:
            raise ContractError("invalid budget")
        if type(budget["maxDepth"]) is not int or not depth <= budget["maxDepth"] <= 2:
            raise ContractError("invalid depth budget")
        created, expires = _time(r["createdAt"]), _time(r["expiresAt"])
        if created > now or not now < expires or (expires-created).total_seconds() > 300:
            raise ContractError("request not fresh")
        out.append(r)
    a, b = out
    if a.get("parentRequestId") is not None or b.get("parentRequestId") != a["requestId"]:
        raise ContractError("parent mismatch")
    if a["recipientPetId"] != b["actorPetId"] or a["actorPetId"] != caller["activePet"]:
        raise ContractError("chain mismatch")
    for key in ("tenantId", "conversationId", "sourceSha"):
        if a[key] != b[key]: raise ContractError(f"cross-{key} denied")
    if a["context"] != b["context"]: raise ContractError("context mutation denied")
    return {"phase": "reserved", "caller": deepcopy(caller), "requests": out,
            "results": [], "reviewStatus": "not-reviewed"}


def apply_authorized_step(state, decision, result):
    """Advance one hop only when a host decision binds every material request field."""
    s = deepcopy(state); index = len(s["results"])
    if s["phase"] not in ("reserved", "executing") or index >= 2:
        raise ContractError("invalid state transition")
    request = s["requests"][index]
    bindings = {"tenantId", "requestId", "actorPetId", "recipientPetId", "capabilityId", "sourceSha"}
    if decision.get("allowed") is not True or any(decision.get(k) != request.get(k) for k in bindings):
        raise ContractError("host decision missing or mismatched")
    if not isinstance(result, dict): raise ContractError("executor result invalid")
    s["results"].append(deepcopy(result)); s["phase"] = "awaiting-review" if index == 1 else "executing"
    return s


def review(state, approved):
    s = deepcopy(state)
    if s["phase"] != "awaiting-review" or type(approved) is not bool:
        raise ContractError("review transition denied")
    s["reviewStatus"] = "approved" if approved else "rejected"; s["phase"] = "complete"
    return s
