import importlib.util,json,pathlib,subprocess,unittest
ROOT=pathlib.Path(__file__).parents[1]
spec=importlib.util.spec_from_file_location("candidate",ROOT/"reconstructed.py"); candidate=importlib.util.module_from_spec(spec);spec.loader.exec_module(candidate)

class ReconstructionTest(unittest.TestCase):
    def test_frozen_original_differential(self):
        frozen=json.loads((ROOT/"fixtures/original-baseline.v1.json").read_text())
        for case in frozen["results"]:
            self.assertEqual(candidate.make_plan(case["options"]),case["plan"])
            self.assertEqual(candidate.baseline(case["options"]),case["baseline"])
            self.assertEqual(candidate.flight_recorder(case["options"]),case["recorder"])
    def test_invalid_schedules_fail_closed(self):
        for options in ({"actions":0},{"duplicateEvery":1},{"crashAt":0},{"crashAt":200}):
            with self.assertRaises(ValueError): candidate.make_plan(options)
    def test_counterexample_partition_count_changes_control_flow_not_outcome(self):
        for count in (1,2,5):
            result=candidate.flight_recorder({"actions":31,"tenants":5,"duplicateEvery":6,"crashAt":14},count)
            self.assertEqual((result["duplicates"],result["lost"],result["redeliveredAfterCrash"]),(0,0,1))
            self.assertTrue(result["auditOrderPerTenant"])
if __name__ == "__main__": unittest.main()
