"""Provenance and prospective 90% research diagnostic for the existing V4 eval.
No label inference, source transfer, training, authorization, or production gate.
A pinned reviewer declaration binds bytes, not the reviewer's identity or truth.
"""
from collections import Counter, defaultdict
from datetime import datetime, timezone
from portfolio_cohorts import require, keys
from portfolio_qualification import sha, SPLITS, GOLD
from decision_qualification import digest

SCHEMA = "butler.portfolio-eval-admission/v1"
SOURCE_KINDS = {"independent_review", "synthetic_fixture", "operational_receipt"}
RIGHTS = {"licensed_public", "owner_approved", "synthetic_owned"}
LABEL_KINDS = {"independent_adjudication", "fixture", "operational_status"}


def instant(value):
    require(isinstance(value, str) and len(value) == 20 and value.endswith("Z"),
            "UTC timestamp required")
    return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def admitted(manifest, provenance, prediction_files, candidate_predictions, diagnostics):
    """Strict split/case overlay. Report declarations, never authenticate them."""
    require(keys(provenance, {"schema", "datasetSha256", "frozenAt", "sources", "reviews",
                              "predictionRuns"}) and provenance["schema"] == SCHEMA and
            provenance["datasetSha256"] == sha(manifest), "invalid provenance binding")
    frozen = instant(provenance["frozenAt"])
    require(isinstance(provenance["sources"], list) and isinstance(provenance["reviews"], list)
            and isinstance(provenance["predictionRuns"], dict), "invalid overlay")
    expected = {x["sourceSha256"]: (split, x["family"]) for split in SPLITS
                for x in manifest["splits"][split]}
    require(len(provenance["sources"]) == len(expected), "source provenance incomplete")
    sources, owners, group_owners, periods = {}, {}, {}, {}
    for row in provenance["sources"]:
        require(keys(row, {"sourceSha256", "projectSha256", "family", "templateGroupSha256",
                           "sourceKind", "rights", "rightsEvidenceSha256", "observedAt"}),
                "invalid source record")
        s = row["sourceSha256"]
        require(isinstance(s, str) and s in expected and s not in sources, "unknown or duplicate source")
        split, family = expected[s]
        require(row["family"] == family and all(digest(row[k]) for k in
                ("projectSha256", "templateGroupSha256", "rightsEvidenceSha256")),
                "invalid source project, group or rights pin")
        require(row["sourceKind"] in SOURCE_KINDS and row["rights"] in RIGHTS and
                (row["sourceKind"] == "synthetic_fixture") == (row["rights"] == "synthetic_owned"),
                "unadmitted source rights or class")
        require(owners.setdefault(row["projectSha256"], split) == split and
                group_owners.setdefault(row["templateGroupSha256"], (split, family)) == (split, family),
                "project or template split leakage")
        observed = instant(row["observedAt"])
        require(observed <= frozen, "source postdates frozen set")
        periods.setdefault(split, []).append(observed)
        sources[s] = row
    for prior, later in zip(SPLITS, SPLITS[1:]):
        require(max(periods[prior]) < min(periods[later]), "nonprospective split or time leakage")
    cases = {x["id"]: x for x in manifest["cases"]}
    require(len(provenance["reviews"]) == len(cases), "all test cases need provenance")
    reviews, decisions, reviewers, question_groups = {}, set(), set(), {}
    for row in provenance["reviews"]:
        require(keys(row, {"id", "caseSha256", "reviewerSha256", "producerSha256",
                           "reviewReceiptSha256", "outcomeEvidenceSha256", "reviewedAt",
                           "labelKind", "questionGroupSha256"}), "invalid review")
        cid = row["id"]
        require(isinstance(cid, str) and cid in cases and cid not in reviews, "unknown or duplicate review")
        case = cases[cid]
        require(all(digest(row[k]) for k in ("caseSha256", "reviewerSha256", "producerSha256",
                    "reviewReceiptSha256", "outcomeEvidenceSha256", "questionGroupSha256")) and
                row["caseSha256"] == sha(case), "invalid review pins")
        require(row["reviewerSha256"] != row["producerSha256"] and
                row["reviewReceiptSha256"] not in decisions,
                "self-review or repeated review receipt")
        require(row["labelKind"] in LABEL_KINDS, "invalid label kind")
        source = sources[case["sourceSha256"]]
        require(instant(source["observedAt"]) <= instant(row["reviewedAt"]) <= frozen,
                "review must follow source and precede freeze")
        require(question_groups.setdefault(row["questionGroupSha256"], case["family"]) == case["family"],
                "repeated question group across test families")
        decisions.add(row["reviewReceiptSha256"]); reviewers.add(row["reviewerSha256"])
        reviews[cid] = row
    require(set(provenance["predictionRuns"]) == {"incumbent", "candidate"},
            "matched prediction run declarations required")
    for name, run in provenance["predictionRuns"].items():
        require(keys(run, {"predictionFileSha256", "startedAt", "providerRevisionSha256",
                           "sourceAccessSha256", "calibrationReceiptSha256"}) and run["predictionFileSha256"] == prediction_files[name] and
                all(digest(run[k]) for k in ("predictionFileSha256", "providerRevisionSha256", "sourceAccessSha256", "calibrationReceiptSha256"))
                and instant(run["startedAt"]) > frozen, "prediction run must be pinned and after freeze")
    require(provenance["predictionRuns"]["incumbent"]["sourceAccessSha256"] ==
            provenance["predictionRuns"]["candidate"]["sourceAccessSha256"], "unmatched source access")
    counts = Counter(row["labelKind"] for row in reviews.values())
    independent = sum(row["labelKind"] == "independent_adjudication" and
                      sources[cases[cid]["sourceSha256"]]["sourceKind"] == "independent_review"
                      for cid, row in reviews.items())
    m = diagnostics["candidate"]
    non_support = {cid for cid, case in cases.items() if case["gold"] != "supported"}
    false_support = sum(x["id"] in non_support and x["verdict"] == "supported"
                        for x in candidate_predictions["predictions"])
    false_support_rate = false_support / len(non_support) if non_support else 1.0
    project_cases = defaultdict(list)
    for pred in candidate_predictions["predictions"]:
        case = cases[pred["id"]]
        project_cases[sources[case["sourceSha256"]]["projectSha256"]].append(
            pred["verdict"] == case["gold"] and set(pred["citations"]) <= set(case["allowedCitations"])
            and (pred["verdict"] not in {"supported", "contradicted"} or bool(pred["citations"])))
    project_scores = [sum(hits)/len(hits) for hits in project_cases.values()]
    flags = []
    if independent != len(cases): flags.append("not_all_independently_reviewed")
    if len(cases) < 100 or m["families"] < 50 or len(reviewers) < 2 or len(project_scores) < 5: flags.append("sample_or_reviewer_floor")
    if m["accuracy"] < .90 or m["familyMacroAccuracy"] < .90 or m["familyAccuracyLower95"] < .80:
        flags.append("accuracy_floor")
    if min(project_scores) < .85 or sum(project_scores)/len(project_scores) < .90:
        flags.append("project_floor")
    if m["decisionCoverage"] < .90 or m["knownCoverage"] < .90: flags.append("coverage_floor")
    if m["knownPrecision"] < .98 or m["unknownRecall"] < .95 or m["falseUnknown"] > .05:
        flags.append("wrong_known_or_unknown_floor")
    if set(m["classAccuracy"]) != GOLD or any(v < .85 for v in m["classAccuracy"].values()):
        flags.append("class_floor")
    if false_support_rate > .02: flags.append("false_support_floor")
    if m["citationGateFailures"]: flags.append("citation_failure")
    if diagnostics["flaggedCohorts"]: flags.append("cohort_regressions_or_gaps")
    return {"schema": "butler.portfolio-research-admission/v1", "provenanceSha256": sha(provenance),
            "independentReviewDeclarations": independent, "labelKinds": dict(counts),
            "distinctReviewerDeclarations": len(reviewers), "testProjects": len(project_scores),
            "projectMacroAccuracy": sum(project_scores)/len(project_scores), "minimumProjectAccuracy": min(project_scores), "falseSupport": false_support,
            "falseSupportRate": false_support_rate, "researchTargetFlags": flags,
            "sourceAuthenticityVerified": False, "reviewerIdentityVerified": False,
            "trainingAdmitted": False, "productionEligible": False, "activation": False}
