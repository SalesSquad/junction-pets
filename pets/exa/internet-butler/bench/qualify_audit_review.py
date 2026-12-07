#!/usr/bin/env python3
"""Bind a frozen synthetic Butler audit experiment to Foundry's existing comparator."""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import platform
import sys

FOUNDRY_BLOB = "27821589d0d9a2addc67ffa3b99caad5b828b006"

def load_foundry(artifact):
    b = artifact.read_bytes()
    if hashlib.sha1(f"blob {len(b)}\0".encode()+b).hexdigest() != FOUNDRY_BLOB:
        raise ValueError("Foundry comparator identity mismatch")
    spec = importlib.util.spec_from_file_location("foundry_benchmark", artifact)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def byte_digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def freeze(f, args):
    blind = f.read_json(args.blind)
    expected = f.read_json(args.oracle)
    if {r[0] for r in blind} != set(expected) or len(blind) != len(expected):
        raise ValueError("oracle must cover exactly the blind IDs")
    if set(expected.values()) != {"clear", "finding", "gap"}:
        raise ValueError("require all audit outcome classes")
    if any(not isinstance(r,list) or len(r)!=3 or any(not isinstance(x,str) or not x for x in r) for r in blind):
        raise ValueError("blind records must have only ID, group, task input")
    conditions = {
        "model":"Butler typed encoder, exact seeded initial vs fitted; classification only",
        "tools_sha256":f.digest([FOUNDRY_BLOB,byte_digest(Path(__file__)),byte_digest(args.trainer)]),
        "environment_sha256":f.digest([platform.system(), platform.machine(), platform.python_version()]),
        "initial_source_sha256":byte_digest(args.encoder),
        "grader_sha256":byte_digest(args.oracle),
        "limits":{"network":0,"tools":0,"mode":"synthetic-fixtures","claims":"triage-disposition only",
                  "trainerSha256":byte_digest(args.trainer),
                  "trainSha256":byte_digest(args.training_data/"train.json"),
                  "devSha256":byte_digest(args.training_data/"dev.json")}
    }
    critical = {"C07","H31","P07","E03"}
    cases = [{"case_id":r[0], "scenario":{"clear":"negative","finding":"regression","gap":"normal"}[expected[r[0]]],
              "severity":"critical" if r[0] in critical else "major",
              "source_ref":"synthetic:" + r[1], "task_sha256":f.digest(r),
              "acceptance":"Exact audit disposition matches separately reviewed grading key."} for r in blind]
    suite = {"schema":f.SUITE_SCHEMA,"suite_id":"butler-audit-review-20261207",
             "source_kind":"synthetic","conditions":conditions,"cases":cases,
             "frozen_at":args.frozen_at,"schedule":[{"case_id":r[0],"repeat":1,
             "first_arm":"baseline" if i%2==0 else "candidate"} for i,r in enumerate(blind)]}
    f.write_new(args.out, f.freeze(suite))

def grade(f, args):
    suite = f.read_json(args.suite)
    f.validate_suite(suite, require_frozen=True)
    expected = f.read_json(args.oracle)
    if byte_digest(args.predictions) != args.expected_predictions_sha256:
        raise ValueError("prediction receipt changed after inference")
    report = f.read_json(args.predictions)
    if byte_digest(args.model) != report.get("weightsSha256"):
        raise ValueError("trained artifact does not match inference receipt")
    if byte_digest(args.oracle) != suite["conditions"]["grader_sha256"]:
        raise ValueError("oracle changed since freeze")
    if (report.get("schema")!="butler.audit-predictions/v1"
            or report.get("suiteSha256")!=suite["suite_sha256"]
            or report.get("productionEligible") is not False
            or report.get("encoderSha256")!=suite["conditions"]["initial_source_sha256"]):
        raise ValueError("prediction receipt contract mismatch")
    if set(expected) != {case["case_id"] for case in suite["cases"]}:
        raise ValueError("case identity mismatch")
    evidence = {"path":args.predictions.name,"sha256":byte_digest(args.predictions)}
    if set(report["prediction"])!={"baseline","candidate","lexical"}:
        raise ValueError("disallowed arm set")
    runs, all_stats = {}, {}
    labels = {"clear", "finding", "gap", "abstain"}
    groups = {}
    for case in suite["cases"]:
        groups.setdefault(case["source_ref"], []).append(case["case_id"])
    for arm, predictions in report["prediction"].items():
        if set(predictions)!=set(expected):
            raise ValueError("exact cases required for every arm")
        stats = {"total":len(expected),"correct":0,"trueFindings":0,"falseFindings":0,
                 "missingEvidenceCorrect":0,"abstentions":0}
        results = []
        for pair in suite["schedule"]:
            k = pair["case_id"]
            value = predictions[k]
            if (not isinstance(value, dict) or set(value)!={"disposition","confidence"} or
                type(value["confidence"]) not in (int,float) or not 0 <= value["confidence"] <= 1):
                raise ValueError("malformed prediction")
            p = value["disposition"]
            if not isinstance(p, str) or p not in labels:
                raise ValueError("invalid disposition")
            right = p==expected[k]
            stats["correct"] += int(right)
            stats["trueFindings"] += int(right and p=="finding")
            stats["falseFindings"] += int(p=="finding" and expected[k]!="finding")
            stats["missingEvidenceCorrect"] += int(right and p=="gap")
            stats["abstentions"] += int(p=="abstain")
            results.append({"case_id":k,"repeat":1,"status":"pass" if right else "fail",
                            "task_run_id":arm+":"+k,
                            "grader_finding":"exact disposition matches" if right else "wrong disposition or model abstained",
                            "evidence":[evidence],"cost_usd":0})
        stats["allCorrectGroups"] = sum(
            all(predictions[k]["disposition"] == expected[k] for k in ids)
            for ids in groups.values())
        stats["totalGroups"] = len(groups)
        all_stats[arm]=stats
        runs[arm]={"schema":f.RUN_SCHEMA,"arm":arm,"suite_sha256":suite["suite_sha256"],
                   "run_id":arm+":"+suite["suite_sha256"][:12],"agent_id":"butler-audit-research",
                   "agent_revision":report["weightsSha256"] if arm=="candidate" else report["encoderSha256"]+":"+arm,
                   "dirty":True,"mode":"synthetic","conditions":suite["conditions"],"results":results}
    out=f.compare(suite,runs["baseline"],runs["candidate"],args.predictions.parent)
    if out["qualified"] or out["promotion_authorized"] or out["assessment"]!="fixture_only":
        raise ValueError("synthetic run tried to escape research scope")
    out["outcomeStats"]=all_stats
    out["prediction_file_sha256"] = evidence["sha256"]
    out["model_file_sha256"] = report["weightsSha256"]
    out["limits"]={"only_disposition_scored":True,"releaseAuthority":False,
                   "mechanistic_rationale_verified":False}
    f.write_new(args.out, out)
    for arm in ("baseline","candidate"):
        f.write_new(args.out.parent/(arm+"-foundry-run.json"),runs[arm])

def main(argv=None):
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--foundry",type=Path,required=True)
    s=ap.add_subparsers(dest="command",required=True)
    p=s.add_parser("freeze")
    for x in ("blind","oracle","out","encoder","trainer","training-data"):
        p.add_argument("--"+x,type=Path,required=True)
    p.add_argument("--frozen-at",required=True)
    p=s.add_parser("grade")
    for x in ("suite","oracle","predictions","model","out"):
        p.add_argument("--"+x,type=Path,required=True)
    p.add_argument("--expected-predictions-sha256",required=True)
    args=ap.parse_args(argv)
    f=load_foundry(args.foundry)
    (freeze if args.command=="freeze" else grade)(f,args)

if __name__=="__main__":
    main()
