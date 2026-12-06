"""Synthetic declarations only; never real outcome qualification."""
import copy
import hashlib
import json
import tempfile
from pathlib import Path
import unittest
from portfolio_qualification import sha
from portfolio_cohorts import compare
from portfolio_eval_admission import admitted
from portfolio_eval_refresh import refresh


def h(v):
    return hashlib.sha256(v.encode()).hexdigest()


def fixture():
    splits, sources, cases, reviews, predictions = {}, [], [], [], []
    for month, split in enumerate(("train", "dev", "cal", "test"), 1):
        splits[split] = []
        for i in range(300 if split == "test" else 1):
            family = f"{split}-{i}"
            source = h(family)
            splits[split].append({"family": family, "sourceSha256": source})
            sources.append({"family": family, "sourceSha256": source,
                            "projectSha256": h("project-"+split+str(i%10)), "templateGroupSha256": h("group-"+family),
                            "sourceKind": "synthetic_fixture", "rights": "synthetic_owned",
                            "rightsEvidenceSha256": h("rights"), "observedAt":f"2026-{month:02}-01T00:00:00Z"})
            if split != "test":
                continue
            for gold in ("supported", "contradicted", "unknown"):
                cid = family + gold
                citations = [h(cid)] if gold != "unknown" else []
                case = {"id": cid, "family": family, "sourceSha256": source,
                        "questionSha256": h("q"+cid), "gold": gold, "allowedCitations": citations}
                cases.append(case)
                reviews.append({"id": cid, "caseSha256": sha(case), "reviewerSha256": h("r"+str(i%2)),
                                "producerSha256": h("producer"), "reviewReceiptSha256":h("review"+cid),
                                "outcomeEvidenceSha256":h("outcome"+cid), "reviewedAt":"2026-04-02T00:00:00Z",
                                "labelKind":"fixture", "questionGroupSha256":h("q-group"+cid)})
                predictions.append({"id":cid, "verdict":gold, "citations":citations})
    m = {"schema":"butler.portfolio-v4-eval/v1", "splits":splits, "cases":cases}
    c = {"schema":"butler.portfolio-cohorts/v1","datasetSha256":sha(m),
        "requiredCohorts":[{"domain":"quality","language":"en"}],
        "cohorts":[{"id":x["id"],"domain":"quality","language":"en"} for x in cases]}
    runs = [{"schema":"butler.portfolio-predictions/v1","modelSha256":h(name),
             "datasetSha256":sha(m),"predictions":copy.deepcopy(predictions)} for name in ("old","new")]
    pins = {n:sha(x) for n,x in zip(("incumbent","candidate"),runs)}
    p = {"schema":"butler.portfolio-eval-admission/v1","datasetSha256":sha(m),
         "frozenAt":"2026-04-03T00:00:00Z","sources":sources,"reviews":reviews,
         "predictionRuns":{n:{"predictionFileSha256":pin,"startedAt":"2026-04-04T00:00:00Z",
                            "providerRevisionSha256":h(n),"sourceAccessSha256":h("access"),
                            "calibrationReceiptSha256":h("calibration-"+n)} for n,pin in pins.items()}}
    return m,c,*runs,p,pins


class Admission(unittest.TestCase):
    def setUp(self):
        self.m,self.c,self.a,self.b,self.p,self.pins=fixture()

    def check(self):
        return admitted(self.m,self.p,self.pins,self.b,compare(self.m,self.c,self.a,self.b))

    def test_perfect_fixture_not_independent(self):
        r=self.check()
        self.assertEqual(r["researchTargetFlags"],["not_all_independently_reviewed"])
        self.assertEqual(r["independentReviewDeclarations"],0)
        self.assertFalse(r["productionEligible"])
        self.assertFalse(r["trainingAdmitted"])

    def test_declared_independent_never_authenticated(self):
        for x in self.p["sources"]:
            x.update(sourceKind="independent_review",rights="owner_approved")
        for x in self.p["reviews"]:
            x["labelKind"]="independent_adjudication"
        r=self.check()
        self.assertEqual(r["researchTargetFlags"],[])
        self.assertFalse(r["reviewerIdentityVerified"])
        self.assertFalse(r["sourceAuthenticityVerified"])
        self.assertFalse(r["activation"])

    def test_split_leak_and_bad_provenance(self):
        mutations = [
            lambda p:p["sources"][-1].update(projectSha256=p["sources"][0]["projectSha256"]),
            lambda p:p["sources"][-1].update(templateGroupSha256=p["sources"][0]["templateGroupSha256"]),
            lambda p:p["sources"][-1].update(observedAt="2026-01-01T00:00:00Z"),
            lambda p:p["sources"][-1].update(rights="owner_approved"),
            lambda p:p["reviews"][0].update(reviewerSha256=p["reviews"][0]["producerSha256"]),
            lambda p:p["reviews"][0].update(reviewedAt="2026-04-04T00:00:00Z"),
            lambda p:p["reviews"][0].update(caseSha256=h("different")),
            lambda p:p["reviews"].pop(),
            lambda p:p["reviews"][1].update(reviewReceiptSha256=p["reviews"][0]["reviewReceiptSha256"]),
            lambda p:p["predictionRuns"]["candidate"].update(sourceAccessSha256=h("unmatched")),
            lambda p:p["predictionRuns"]["candidate"].update(startedAt="2026-04-01T00:00:00Z"),
        ]
        for mutate in mutations:
            with self.subTest(mutation=mutate):
                p=copy.deepcopy(self.p); mutate(self.p)
                with self.assertRaises(ValueError): self.check()
                self.p=p

    def test_operational_status_not_label(self):
        self.p["reviews"][0]["labelKind"]="operational_status"
        self.assertIn("not_all_independently_reviewed",self.check()["researchTargetFlags"])

    def test_false_support_and_coverage(self):
        for r in self.b["predictions"]:
            if r["verdict"]=="unknown":
                r["verdict"]="supported"
            elif r["verdict"]=="supported":
                r.update(verdict="abstain",citations=[])
        report=self.check()
        self.assertEqual(report["falseSupport"],300)
        self.assertIn("false_support_floor",report["researchTargetFlags"])
        self.assertIn("coverage_floor",report["researchTargetFlags"])

    def test_actual_refresh_pinned_optional_overlay(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td); out=root/"receipts";out.mkdir()
            paths={};pins={}
            def put(name,obj):
                path=root/(name+".json");path.write_text(json.dumps(obj))
                paths[name]=path;pins[name]=hashlib.sha256(path.read_bytes()).hexdigest()
            for n,x in zip(("manifest","cohorts","incumbent","candidate"),(self.m,self.c,self.a,self.b)):
                put(n,x)
            for n in ("incumbent","candidate"):
                self.p["predictionRuns"][n]["predictionFileSha256"]=pins[n]
            old=refresh(paths,pins,out)
            put("provenance",self.p)
            new=refresh(paths,pins,out)
            self.assertNotEqual(old["fingerprint"],new["fingerprint"])
            self.assertEqual(refresh(paths,pins,out)["state"],"unchanged")
            receipt=json.loads((out/new["receipt"]).read_text())
            self.assertEqual(receipt["researchAdmission"]["independentReviewDeclarations"],0)
            self.assertFalse(receipt["activation"])
            pins["provenance"]="0"*64
            with self.assertRaises(ValueError):refresh(paths,pins,out)

if __name__=="__main__":
    unittest.main()
