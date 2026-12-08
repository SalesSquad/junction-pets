"""Offline audit for authored business receipt questions, never a model test."""
import collections
import json
import unittest
from pathlib import Path

DATA = Path(__file__).parent / "datasets/portfolio-evidence-business-v1.jsonl"
EXPECTED = {
    "factory-company-fixture": (
        "SalesSquad/factory", "414de39cd14b4c820d94dc0b9c63f4e553b9aadb",
        "examples/delivery-receipt-surfaces/COMPANY_LIFECYCLE_REVIEW.md",
        "87258b1ad7255f60e721ce3feb9de1e1883cef3d",
        "synthetic_fixture_receipt", {"receipt-count", "draft-retry", "time-readback", "association"}),
    "bankmatch-adaptive-workbook-fixture": (
        "SalesSquad/BankMatch", "5a199e6d2d452bd4241c0043b8e4f1c66f490fbe",
        "docs/ADAPTIVE_SCENARIO_WORKBOOK_20261208.md",
        "833a3871eeb8ffb559f30f7df8f3f816d075855c",
        "synthetic_fixture_receipt", {"cell-count", "formula", "denominator", "snapshot"}),
    "design-local-editable-pptx-contract": (
        "SalesSquad/design-studio", "9b1ea0323129b063719f8fad804f1400ca9d07d5",
        "creative-operations/LOCAL_EDITABLE_PPTX.md",
        "2b39bde37551a09979e70bff26764240e52037ad",
        "synthetic_contract_question", {"canvas", "native-notes", "editability", "asset-bounds"}),
}
LABELS = {"supported", "contradicted", "unknown"}


class BusinessEvidenceAudit(unittest.TestCase):
    def setUp(self):
        self.rows = [json.loads(line) for line in DATA.read_text().splitlines()]

    def test_counts_and_unique_claims(self):
        self.assertEqual(len(self.rows), 36)
        for key in ("id", "claim"):
            self.assertEqual(len({r[key] for r in self.rows}), len(self.rows))
        self.assertEqual(collections.Counter(r["label"] for r in self.rows),
                         {label: 12 for label in LABELS})
        self.assertEqual(collections.Counter(r["sourceFamily"] for r in self.rows),
                         {family: 12 for family in EXPECTED})

    def test_grouped_counterfactuals_and_no_split_leakage(self):
        groups = collections.defaultdict(list)
        for row in self.rows:
            groups[row["pairGroup"]].append(row)
        self.assertEqual(len(groups), 12)
        for group, triplet in groups.items():
            family, name = group.split("/")
            self.assertIn(name, EXPECTED[family][-1])
            self.assertEqual(len(triplet), 3)
            self.assertEqual({r["sourceFamily"] for r in triplet}, {family})
            self.assertEqual({r["split"] for r in triplet}, {"heldout"})
            self.assertEqual({r["label"] for r in triplet}, LABELS)
            for r in triplet:
                self.assertEqual(r["id"], group + "/" + r["label"])
            self.assertEqual(len({r["reason"] for r in triplet}), 1)

    def test_pin_and_rights_allowlist(self):
        for row in self.rows:
            repo, ref, path, blob, kind, _ = EXPECTED[row["sourceFamily"]]
            self.assertEqual(row["source"], dict(repo=repo, ref=ref, path=path, blob=blob))
            self.assertEqual(row["evidenceKind"], kind)
            self.assertEqual(row["schema"], "butler.portfolio-evidence-business/v1")
            self.assertEqual(row["rights"], dict(scope="owner-private-derived-metadata", redistribution=False))
            self.assertIs(row["trainingEligible"], False)
            self.assertEqual(row["labelKind"], "source-derived")
            self.assertTrue(row["reason"])
            self.assertEqual(set(row), {"schema", "id", "sourceFamily", "pairGroup", "split", "claim",
                                       "label", "labelKind", "evidenceKind", "source", "rights",
                                       "trainingEligible", "reason"})

    def test_unknown_is_not_a_contradiction_label(self):
        # Independent hand-checked sentinels of materially different evidence scope.
        by_id = {r["id"]: r for r in self.rows}
        for group, claim in (
            ("factory-company-fixture/draft-retry", "The original invoice has been settled by a real bank."),
            ("bankmatch-adaptive-workbook-fixture/cell-count", "An independently recalculated native Excel workbook produced exactly those values."),
            ("design-local-editable-pptx-contract/editability", "An externally issued deck has passed independent editable rendering."),
        ):
            self.assertEqual(by_id[group + "/unknown"]["claim"], claim)
            self.assertEqual(by_id[group + "/unknown"]["label"], "unknown")


if __name__ == "__main__":
    unittest.main()
