"""Source-bound cross-project RAG into existing Butler work-phase advice.

Accept only explicit owner-admitted benign JSON metadata and already-read
Notes/Agents navigation evidence. No network, retrieval tool execution,
scheduler, registry, new decision authority, or model promotion. Source
digests establish byte identity, not the truth/freshness of a claim.
"""
from dataclasses import dataclass
import hashlib
import json
import math
import re
from urllib.parse import quote, unquote

from portfolio_grounding import Scope, hex_digest, sha, encoder_span_ranker
from portfolio_json_evidence import StructuredEvidence, FieldBinding, MAX_JSON_BYTES
from portfolio_work_advice import advise

MAX_PACKET = 16385
MAX_REFS = 320
MAX_SCOPES = 8
MAX_DOCUMENTS = 32
MAX_BINDINGS = 128
REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}")
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}")
PATH = re.compile(r"[A-Za-z0-9_.@+ /-]+")
KINDS = {"historical_graph_ref", "explicit_local_git_tree"}


@dataclass(frozen=True)
class SourcePin:
    project_id: str
    repository: str
    revision: str


@dataclass(frozen=True)
class SourceDocument:
    project_id: str
    revision: str
    path: str
    blob_sha: str
    source_sha256: str
    data_scope: str
    raw: bytes


@dataclass(frozen=True)
class SourceBinding:
    scope: Scope
    project_id: str
    revision: str
    path: str
    selector: tuple


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def match(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def exact_digest(value, lengths=(64,)):
    return hex_digest(value, lengths) and value != "0" * len(value)


def encoded(value):
    # Exact existing Agents federated-context digest serialization.
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=True, allow_nan=False).encode()


def unique(pairs):
    out = {}
    for key, value in pairs:
        require(key not in out, "duplicate packet key")
        out[key] = value
    return out


def path_ok(value, json_only=False):
    return (match(PATH, value) and len(value) <= 1000 and
            all(p not in ("", ".", "..") for p in value.split("/")) and
            (not json_only or (value.endswith(".json") and
             not any(x in value.casefold() for x in ("secret", "credential", "password", ".env")))))


def key_for(project, revision, path):
    require(match(ID, project) and exact_digest(revision, (40,)) and
            path_ok(path), "invalid source identity")
    return (project, revision, path)


def git_blob(raw):
    return hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()


def checked_sources(pins, task):
    require(isinstance(pins, list) and 1 <= len(pins) <= MAX_SCOPES,
            "source scope budget")
    result = {}
    repos = set()
    for pin in pins:
        require(isinstance(pin, SourcePin) and match(ID, pin.project_id) and
                match(REPO, pin.repository) and all(p not in (".", "..") for p in pin.repository.split("/")) and
                exact_digest(pin.revision, (40,)), "invalid current source pin")
        repo = pin.repository.casefold()
        require(pin.project_id not in result and repo not in repos, "duplicate source scope")
        result[pin.project_id] = pin
        repos.add(repo)
    target = result.get(task["projectId"])
    require(target is not None and target.repository.casefold() == task["repository"].casefold()
            and target.revision == task["sourceSha"], "target pin mismatch")
    return result


def checked_packet(raw, digest, snapshot, task, pins):
    require(isinstance(raw, bytes) and 1 <= len(raw) <= MAX_PACKET and exact_digest(digest),
            "invalid supplement bytes or pin")
    doc = json.loads(raw, object_pairs_hook=unique,
                     parse_constant=lambda _: require(False, "invalid number"))
    require(isinstance(doc, dict) and doc.get("schema") == "nexus.federated-context-supplement/v1"
            and all(doc.get(k) == v for k, v in task.items()) and
            doc.get("sourceStatus") == "agent_supplied_navigation_only" and
            doc.get("executionAuthorized") is False and type(doc.get("modelCalls")) is int and doc.get("modelCalls") == 0,
            "supplement task or authority mismatch")
    require(doc.get("supplementSha256") == digest and
            sha(encoded({k: v for k, v in doc.items() if k != "supplementSha256"})) == digest,
            "supplement digest mismatch")
    require(isinstance(snapshot,dict) and set(snapshot)=={"graph_sha256","index_sha256"} and
            all(exact_digest(x) for x in snapshot.values()), "invalid snapshot pins")
    graph = doc.get("portfolioGraph")
    require(isinstance(graph, dict) and graph.get("snapshot") == snapshot and
            graph.get("sourceStatus") == "snapshot_and_explicit_tree_navigation_only" and
            graph.get("executionAuthorized") is False, "graph scope or snapshot mismatch")
    observed, missing, omitted = (graph.get(k) for k in ("queriesObserved","queriesMissing","omittedCount"))
    require(type(observed) is int and type(missing) is int and 0 <= observed <= 4 and
            0 <= missing <= 4 and 1 <= observed+missing <= 4 and
            type(omitted) is int and 0 <= omitted <= MAX_REFS, "graph coverage budget")
    coverage = graph.get("coverage")
    require(isinstance(coverage,list) and len(coverage) <= MAX_SCOPES,"invalid coverage")
    clean, seen = [], set()
    counts = ("matches","indexedNoMatch","notIndexed","treeObservations")
    for row in coverage:
        require(isinstance(row,dict) and set(row)=={"projectId","repository",*counts},
                "invalid coverage row")
        project = row["projectId"]
        require(isinstance(project,str) and project in pins and project not in seen and
                row["repository"] == pins[project].repository.casefold() and
                all(type(row[k]) is int and 0 <= row[k] <= observed for k in counts) and
                sum(row[k] for k in counts[:3]) == observed, "foreign or inconsistent coverage")
        seen.add(project)
        clean.append(dict(row))
    refs = graph.get("refs")
    require(isinstance(refs,list) and len(refs) <= MAX_REFS,"reference budget")
    result = {}
    for row in refs:
        require(isinstance(row,dict) and set(row) <= {"projectId","sourceRevision","sourceRef","kind","sourceVerificationRequired","blobSha"} and
                row.get("sourceVerificationRequired") is True and isinstance(row.get("kind"),str) and row.get("kind") in KINDS,
                "invalid navigation ref")
        project, rev, ref = (row.get(k) for k in ("projectId","sourceRevision","sourceRef"))
        require(isinstance(project,str) and project in seen and exact_digest(rev,(40,)) and
                isinstance(ref,str) and len(ref) <= 1200, "foreign navigation ref")
        repo = pins[project].repository.casefold()
        prefix = f"https://github.com/{repo}/blob/{rev}/"
        require(ref.startswith(prefix), "source ref identity mismatch")
        path = unquote(ref[len(prefix):],errors="strict")
        require(path_ok(path) and ref == prefix + quote(path,safe="/._-@+"), "noncanonical source ref")
        key = key_for(project,rev,path)
        blob = row.get("blobSha")
        require((blob is None and row["kind"]=="historical_graph_ref") or exact_digest(blob,(40,)),
                "missing or invalid blob pin")
        require(key not in result, "duplicate navigation ref")
        result[key] = {"projectId":project,"repository":repo,"sourceRevision":rev,
                       "sourceRef":ref,"kind":row["kind"],"blobSha":blob}
    hq_counts=("missingSearches","partialSearches","unavailableSearches","staleRecordObservations",
               "unsupportedRecordObservations","omittedCount")
    require(all(type(doc.get(k)) is int and 0<=doc[k]<=10000 for k in hq_counts),
            "invalid HQ coverage counters")
    hq_coverage=doc.get("coverage")
    require(isinstance(hq_coverage,list) and len(hq_coverage)<=MAX_SCOPES and
            all(isinstance(row,dict) and row.get("listing") in ("listed","partial","unavailable")
                and isinstance(row.get("projectId"),str) and row["projectId"] in pins for row in hq_coverage),
            "invalid HQ coverage")
    hq_projects={row["projectId"] for row in hq_coverage}
    require(len(hq_projects)==len(hq_coverage),"duplicate HQ coverage")
    provenance = {"supplementSha256":digest,"snapshot":dict(snapshot),
                  "coverage":clean,"missingProjectCoverage":sorted(set(pins)-seen),
                  "queriesObserved":observed,"queriesMissing":missing,"omittedCount":omitted,
                  "navigationRefs":len(refs),
                  "staleNavigationRefs":sum(k[1]!=pins[k[0]].revision for k in result),
                  "hqCoverage":{**{k:doc[k] for k in hq_counts},
                                "missingOrPartialListings":sum(row["listing"]!="listed" for row in hq_coverage),
                                "missingProjectListings":sorted(set(pins)-hq_projects)},
                  "coverageIsComplete":False}
    return result, provenance


def rag_advice(context, task, supplement, expected_supplement_sha256,
               expected_snapshot, source_pins, documents, bindings, claims, *,
               model_path=None, model_sha256=None, decision_proposals=None,
               decision_model_sha256=None, reviewed_calibration=None,
               shadow_model_path=None, shadow_model_sha256=None):
    """Advisory replay from caller-approved scope, source bytes and schema mapping.

    Packet metadata supplies navigation only; independent source pins and Git
    blob verification are required before converting exact scalar spans.
    """
    require((shadow_model_path is None)==(shadow_model_sha256 is None), "explicit shadow model path and digest required")
    if shadow_model_path is not None:
        require(exact_digest(shadow_model_sha256) and decision_proposals is None and
                decision_model_sha256 is None and reviewed_calibration is None,
                "local shadow cannot inherit external proposals or calibration")
    require(isinstance(task, dict) and set(task)=={"projectId","repository","sourceSha","workId","ledgerSha"}
            and match(ID,task["projectId"]) and match(ID,task["workId"]) and
            match(REPO,task["repository"]) and exact_digest(task["sourceSha"],(40,)) and
            exact_digest(task["ledgerSha"],(40,)), "invalid original work pin")
    require(isinstance(context,dict) and set(context)=={"workId","phase","tenant","entity","revision"}
            and context["workId"]==task["workId"] and context["revision"]==task["sourceSha"]
            and isinstance(context["entity"],str) and context["entity"].casefold()==task["repository"].casefold()
            and isinstance(context["tenant"],str) and 1<=len(context["tenant"])<=256
            and context["tenant"].strip()==context["tenant"] and isinstance(context["phase"],str) and context["phase"] in {"before","during","after"},
            "work scope mismatch")
    pins = checked_sources(source_pins,task)
    refs, retrieval = checked_packet(supplement,expected_supplement_sha256,expected_snapshot,task,pins)
    require(isinstance(documents,list) and len(documents)<=MAX_DOCUMENTS and
            isinstance(bindings,list) and len(bindings)<=MAX_BINDINGS and
            isinstance(claims,list) and 1<=len(claims)<=32, "admitted source budget")
    claim_scopes={}
    claim_ids=set()
    for claim in claims:
        require(isinstance(claim,dict) and set(claim)=={"id","scope","value"} and
                match(ID,claim["id"]) and claim["id"] not in claim_ids and
                isinstance(claim["scope"],Scope), "invalid claim binding")
        s=claim["scope"]
        require((s.tenant,s.entity,s.revision)==(context["tenant"],context["entity"],context["revision"]),
                "foreign claim scope")
        claim_ids.add(claim["id"])
        claim_scopes.setdefault(s,[]).append(claim["id"])
    acquired={}
    for doc in documents:
        require(isinstance(doc,SourceDocument) and isinstance(doc.project_id,str) and doc.project_id in pins and
                doc.revision==pins[doc.project_id].revision and path_ok(doc.path,True) and
                doc.data_scope=="benign_product_metadata" and isinstance(doc.raw,bytes) and
                1<=len(doc.raw)<=MAX_JSON_BYTES and exact_digest(doc.blob_sha,(40,)) and
                exact_digest(doc.source_sha256), "foreign, stale or unsupported admitted document")
        k=key_for(doc.project_id,doc.revision,doc.path)
        require(k not in acquired and sha(doc.raw)==doc.source_sha256 and git_blob(doc.raw)==doc.blob_sha,
                "duplicate or changed source bytes")
        acquired[k]=doc
    scoped_documents, fields, used_sources, unresolved, gaps, seen = {}, [], {}, set(), [], set()
    for b in bindings:
        require(isinstance(b,SourceBinding) and isinstance(b.scope,Scope) and b.scope in claim_scopes and
                isinstance(b.project_id,str) and b.project_id in pins and path_ok(b.path,True) and
                isinstance(b.selector,tuple) and 1<=len(b.selector)<=24 and
                all(type(x) is int and 0<=x<32000 or type(x) is str and 1<=len(x)<=256 and
                    x.casefold() not in {"secret","token","password","credential","api_key","private_key"}
                    for x in b.selector), "foreign source binding")
        k=key_for(b.project_id,b.revision,b.path)
        identity=(b.scope,k,b.selector)
        require(identity not in seen,"duplicate source binding")
        seen.add(identity)
        # Missing or stale required sources retire this whole exact claim scope,
        # even if a different source would otherwise yield a supporting value.
        if b.revision!=pins[b.project_id].revision:
            reason="stale_source_revision"
        elif k not in refs:
            reason="navigation_reference_missing"
        elif k not in acquired:
            reason="source_bytes_missing"
        else:
            doc=acquired[k]
            reference=refs[k]
            require(reference["blobSha"] is None or reference["blobSha"]==doc.blob_sha,
                    "navigation blob mismatch")
            previous=used_sources.get(doc.source_sha256)
            require(previous is None or previous[0]==k,"ambiguous equal-byte source identities")
            used_sources[doc.source_sha256]=(k,{**reference,"blobSha":doc.blob_sha,
                  "sourceSha256":doc.source_sha256,"dataScope":doc.data_scope,
                  "currentPinMatched":True,"truthVerified":False})
            scoped_documents[(context["tenant"],doc.source_sha256)]=doc.raw
            fields.append(FieldBinding(b.scope,doc.source_sha256,b.selector))
            continue
        unresolved.add(b.scope)
        for cid in claim_scopes[b.scope]:
            gaps.append({"claimId":cid,"projectId":b.project_id,"sourceRevision":b.revision,
                         "reason":reason})
    evidence=StructuredEvidence(scoped_documents,fields,unresolved_scopes=unresolved)
    encoder={"status":"not_requested","role":"ordering_only","rankerInvocations":0,
             "failedInvocations":0,"inputs":[],"productionEligible":False}
    ranker=None
    require((model_path is None)==(model_sha256 is None),"explicit model path and digest required")
    if model_path is not None:
        require(exact_digest(model_sha256),"invalid model pin")
        question=(f"For repository {task['repository']} during work phase {context['phase']}, "
                  "which admitted exact source span records this reviewed work metadata?")
        encoder.update(status="requested",modelSha256=model_sha256,questionSha256=sha(question.encode()))
        original=None
        def ranker(claimed,spans):
            nonlocal original
            try:
                # Load once, only if the exact evidence gate actually invokes
                # the ranker; stale/unknown/conflicting spans never load it.
                if original is None:
                    original=encoder_span_ranker(question,model_path,model_sha256)
                scores=list(original(claimed,spans))
                require(len(scores)==len(spans) and all(type(x) in (int,float) and math.isfinite(x) for x in scores),
                        "invalid encoder score")
                encoder["rankerInvocations"]+=1
                encoder["inputs"].append({"claimedValueSha256":sha(claimed.encode()),
                    "spanCount":len(spans),"spanSequenceSha256":sha(encoded([sha(t.encode()) for t in spans])),
                    "scoreSha256":sha(encoded(scores))})
                return scores
            except Exception:
                encoder["failedInvocations"]+=1
                raise
    result=advise(context,evidence,claims,ranker=ranker)
    if model_path is not None:
        encoder["status"]=("partial_ranker_failures" if encoder["rankerInvocations"] and encoder["failedInvocations"] else
                           "scored_verified_spans" if encoder["rankerInvocations"] else
                           "invalid_ranker" if encoder["failedInvocations"] else
                           "not_invoked_no_eligible_spans")
    explicit_gap_ids={g["claimId"] for g in gaps}
    for entry in result["claims"]:
        if entry["reason"]=="incomplete_bound_scope" and entry["id"] not in explicit_gap_ids:
            gaps.append({"claimId":entry["id"],"reason":"missing_or_non_scalar_bound_field"})
        elif entry["reason"]=="no_exact_scope":
            gaps.append({"claimId":entry["id"],"reason":"no_admitted_binding"})
    result["retrievalProvenance"]={**retrieval,"admittedSources":len(used_sources),
                                  "bindingGaps":gaps,"sourceVerificationRequired":True}
    result["encoderProvenance"]=encoder
    result["sourceProvenance"]=[row[1] for _,row in sorted(used_sources.items())]
    # Preserve existing verdict and advisory-only authority fields; attach
    # provenance to verified source digests, never raw document contents.
    for claim in result["claims"]:
        claim["citationProvenance"]=[
            {"sourceSha256":citation[0],"sourceRef":used_sources[citation[0]][1]["sourceRef"],
             "startByte":citation[1],"endByte":citation[2],"spanSha256":citation[3]}
            for citation in claim["citations"]
        ]
    # A ranking score is not a calibrated decision probability. Only explicit
    # independently pinned model proposals may enter the recipient verifier.
    # Preserve unresolved required bindings when reconstructing evidence.
    if shadow_model_path is not None:
        from portfolio_local_shadow import local_proposals
        from portfolio_decision_verifier import verify_work
        proposals, result["localDecisionShadow"] = local_proposals(
            context, claims, result, scoped_documents, shadow_model_path, shadow_model_sha256)
        result["decisionVerification"] = verify_work(
            context, scoped_documents, fields, claims, proposals,
            model_sha=shadow_model_sha256, reviewed_calibration=None,
            unresolved_scopes=unresolved)
    elif decision_proposals is not None or decision_model_sha256 is not None or reviewed_calibration is not None:
        require(decision_proposals is not None and exact_digest(decision_model_sha256),
                "explicit decision proposal list and model digest required")
        from portfolio_decision_verifier import verify_work
        result["decisionVerification"] = verify_work(
            context, scoped_documents, fields, claims, decision_proposals,
            model_sha=decision_model_sha256, reviewed_calibration=reviewed_calibration,
            unresolved_scopes=unresolved)
    return result
