"""Differential and provenance checks; all fixtures are synthetic and effect-free."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
spec = importlib.util.spec_from_file_location("candidate", HERE / "reconstruct.py")
candidate = importlib.util.module_from_spec(spec); spec.loader.exec_module(candidate)


def python_source(path, name):
    found = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(found); found.loader.exec_module(module)
    return module


class ReconstructionTests(unittest.TestCase):
    def test_registry_pins_every_declared_source_blob(self):
        registry = json.loads((HERE / "registry.json").read_text())
        self.assertEqual(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(), registry["sourceCommit"])
        self.assertEqual(13, len(registry["units"]))
        for unit in registry["units"]:
            self.assertTrue(unit["behaviors"] and unit["sourceFiles"])
            self.assertEqual(subprocess.check_output(["git", "rev-parse", f'HEAD:{unit["sourceRoot"]}'], cwd=ROOT, text=True).strip(), unit["sourceTree"])
            for source in unit["sourceFiles"]:
                self.assertEqual(subprocess.check_output(["git", "rev-parse", f'HEAD:{source["path"]}'], cwd=ROOT, text=True).strip(), source["gitBlob"])

    def test_catalog_selection_differential(self):
        fixtures = ["", "?pet=junction-meta", "?pet=bad", "?pet=junction-meta&pet=junction-exa", "?pet="]
        script = "import {readSelection} from './apps/catalog/src/selection.mjs'; console.log(JSON.stringify(JSON.parse(process.argv[1]).map(readSelection)))"
        original = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script, json.dumps(fixtures)], cwd=ROOT, text=True))
        self.assertEqual(original, [candidate.read_selection(x) for x in fixtures])

    def test_hf_normalization_differential(self):
        original = python_source("experiments/hf-intents/train.py", "original_hf")
        fixtures = ["  Hei  MAAILMA ", "Straße", "ＡＢＣ\tdef", "İ"]
        self.assertEqual([original.normalized_text(x) for x in fixtures], [candidate.normalized_text(x) for x in fixtures])

    def test_rokoko_lockbox_differential(self):
        original = python_source("experiments/rokoko-headtohead/tournament.py", "original_tournament")
        fixtures = [("dev", 3, False), ("cal", None, False), ("locked_test", 500, True)]
        for name, count, confirm in fixtures:
            self.assertEqual(list(original.sample_definition(name, count, confirm)), candidate.tournament_sample(name, count, confirm))
        for function in (original.sample_definition, candidate.tournament_sample):
            with self.assertRaises(ValueError): function("locked_test", 2, False)

    def test_rml1_receipt_differential(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "rows.jsonl"
            subprocess.check_call(["cargo", "run", "--quiet", "--manifest-path", "tools/rml1-sim/Cargo.toml", "--", "--seeds", "64", "--workers", "3", "--output", str(output)], cwd=ROOT)
            rows = [json.loads(line) for line in output.read_text().splitlines()][:-1]
        self.assertEqual(rows, [candidate.rml_receipt(seed) for seed in range(64)])

    def test_lib_canonical_json_differential(self):
        fixtures = [{"z": 1, "a": [True, None, {"q": "å"}]}, [3, {"b": 2, "a": 1}], "text"]
        script = "import {canonicalJson} from './lib/artifact.mjs'; console.log(JSON.stringify(JSON.parse(process.argv[1]).map(canonicalJson)))"
        original = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script, json.dumps(fixtures)], cwd=ROOT, text=True))
        self.assertEqual(original, [candidate.canonical(x) for x in fixtures])

    def test_contract_boundaries_are_explicit(self):
        registry = json.loads((HERE / "registry.json").read_text())
        self.assertFalse(registry["sourceVerification"]["factoryPr203IrAvailable"])
        self.assertTrue(all(x["contractStatus"] == "intermediate-new-not-factory-derived" for x in registry["units"]))
        joined = " ".join(x["runtimeClass"] + " " + x["knownGap"] for x in registry["units"])
        for boundary in ("browser", "host", "provider", "Apple", "external"):
            self.assertIn(boundary.lower(), joined.lower())


if __name__ == "__main__": unittest.main()
