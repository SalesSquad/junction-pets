"""Offline regression controls for the existing SAM 3.1 caller."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import time
import types
import unittest
from unittest.mock import patch, Mock

spec = importlib.util.spec_from_file_location("driver", Path(__file__).with_name("sam31-driver.py"))
driver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(driver)


class DriverTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        f = Path(tmp.name) / "reservations.json"
        self.f = f
        self.addCleanup(patch.stopall)
        patch.object(driver, "REGISTRY_F", f).start()
        patch.object(driver, "REGISTRY_LOCK", f.with_suffix(".lock")).start()
        patch.object(driver.time, "sleep").start()

    def write(self, records):
        self.f.write_text(json.dumps({"version": 1, "reservations": records}))

    def test_missing_corrupt_invalid_registry(self):
        for raw in (None, "{", "[]", '{"version":2,"reservations":[]}',
                    '{"version":1,"reservations":[{}]}'):
            if raw is not None:
                self.f.write_text(raw)
            with self.assertRaises(driver.BookingStateUnknown):
                driver.acquire_booking("sam31-caller", "test")
            if raw is None:
                self.assertFalse(self.f.exists())
            else:
                self.assertEqual(self.f.read_text(), raw)

    def test_booking_and_prior_hold(self):
        self.write([])
        mode, rec = driver.acquire_booking("sam31-caller", "test")
        self.assertEqual(mode, "acquired")
        with self.assertRaises(driver.BookingBlocked):
            driver.acquire_booking("sam31-caller", "test")
        driver.release_booking("sam31-caller", rec["id"])
        self.assertEqual(json.loads(self.f.read_text())["reservations"][0]["status"], "released")

    def test_release_missing_exact_owner_id_refuses(self):
        self.write([])
        _, rec = driver.acquire_booking("sam31-caller", "test")
        before = self.f.read_text()
        with self.assertRaises(driver.BookingStateUnknown):
            driver.release_booking("foreign", rec["id"])
        self.assertEqual(self.f.read_text(), before)
        with self.assertRaises(driver.BookingStateUnknown):
            driver.release_booking("sam31-caller", "missing")
        self.assertEqual(self.f.read_text(), before)
        driver.release_booking("sam31-caller", rec["id"])
        with self.assertRaises(driver.BookingStateUnknown):
            driver.release_booking("sam31-caller", rec["id"])

    def test_release_readback_failure_refuses(self):
        self.write([])
        _, rec = driver.acquire_booking("sam31-caller", "test")
        before = self.f.read_text()
        with patch.object(driver, "_registry_save"):
            with self.assertRaises(driver.BookingStateUnknown):
                driver.release_booking("sam31-caller", rec["id"])
        self.assertEqual(self.f.read_text(), before)

    def test_partial_parent_is_not_covering_booking(self):
        self.write([dict(id="parent", owner=driver.PARENT_OWNER, status="active",
                         expires_at=time.time()+300, resources=driver.BOOKING_RESOURCES[:1])])
        with self.assertRaises(driver.BookingBlocked):
            driver.acquire_booking("sam31-caller", "test")

    def test_full_parent_booking_remains_unchanged(self):
        self.write([dict(id="parent", owner=driver.PARENT_OWNER, status="active",
                         expires_at=time.time()+300, resources=driver.BOOKING_RESOURCES)])
        before = self.f.read_text()
        self.assertEqual(driver.acquire_booking("sam31-caller", "test")[0], "parent")
        self.assertEqual(before, self.f.read_text())

    def client(self, named):
        client = Mock()
        client.view_api.return_value = {"named_endpoints": named}
        client.submit.return_value.result.return_value = '{"ok":true}'
        patch.dict("sys.modules", {"gradio_client": types.SimpleNamespace(Client=Mock(return_value=client))}).start()
        return client

    def test_exact_named_endpoint(self):
        c = self.client({"/ping": {}, "/run_worker": {}, "/embed_batch": {}, "/diag": {}})
        meta = {}
        self.assertEqual(driver.call_gradio("fake", meta), {"ok": True})
        c.submit.assert_called_once_with(api_name="/run_worker")
        self.assertEqual(meta["apiName"], "/run_worker")

    def test_absent_endpoint_refuses(self):
        c = self.client({"/ping": {}})
        with self.assertRaises(RuntimeError):
            driver.call_gradio("fake", {})
        c.submit.assert_not_called()

    def test_metadata_failure_refuses(self):
        c = self.client({})
        c.view_api.side_effect = OSError("fake")
        with self.assertRaises(OSError):
            driver.call_gradio("fake", {})
        c.submit.assert_not_called()

    def test_uncertain_submit_does_not_replay(self):
        c = self.client({"/run_worker": {}})
        c.submit.side_effect = TimeoutError()
        with self.assertRaises(driver.SubmissionUnknown):
            driver.call_gradio("fake", {})
        c.submit.assert_called_once_with(api_name="/run_worker")

    def test_interrupted_result_does_not_replay(self):
        c = self.client({"/run_worker": {}})
        c.submit.return_value.result.side_effect = KeyboardInterrupt()
        with self.assertRaises(driver.SubmissionUnknown):
            driver.call_gradio("fake", {})
        c.submit.assert_called_once_with(api_name="/run_worker")

    def test_uncertain_result_does_not_replay(self):
        c = self.client({"/run_worker": {}})
        c.submit.return_value.result.side_effect = TimeoutError()
        with self.assertRaises(driver.SubmissionUnknown):
            driver.call_gradio("fake", {})
        c.submit.assert_called_once_with(api_name="/run_worker")

    def main_fixture(self, probe, donor, failure=None, submit_error=False):
        self.write([])
        states = {driver.SPACE: probe, driver.DONOR: donor}
        calls = []
        def request(repo, hw):
            calls.append((repo, hw))
            if failure == len(calls):
                raise TimeoutError()
            states[repo] = hw
        api = Mock()
        api.get_space_runtime.side_effect = lambda repo: types.SimpleNamespace(
            requested_hardware=states[repo], hardware=None, stage="RUNNING")
        api.request_space_hardware.side_effect = request
        patch.dict("sys.modules", {"huggingface_hub": types.SimpleNamespace(
            HfApi=Mock(return_value=api), get_token=Mock(return_value="fake"))}).start()
        c = self.client({"/run_worker": {}, "/ping": {}})
        if submit_error:
            c.submit.return_value.result.side_effect = TimeoutError()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            rc = driver.main()
        return rc, calls, states, c, out.getvalue()

    def test_both_parked_no_hardware_requests(self):
        rc, calls, states, c, _ = self.main_fixture(driver.PARK_HW, driver.PARK_HW)
        self.assertNotEqual(rc, 0)
        self.assertEqual(calls, [])
        c.submit.assert_not_called()

    def test_unknown_requested_state_no_hardware_requests(self):
        rc, calls, _, c, _ = self.main_fixture(driver.PARK_HW, None)
        self.assertNotEqual(rc, 0)
        self.assertEqual(calls, [])
        c.submit.assert_not_called()

    def test_original_requested_states_restored(self):
        rc, calls, states, c, raw = self.main_fixture(driver.PARK_HW, driver.ZERO_HW)
        self.assertEqual(rc, 0)
        self.assertEqual(states, {driver.SPACE: driver.PARK_HW, driver.DONOR: driver.ZERO_HW})
        self.assertEqual(len(calls), 4)
        self.assertEqual(json.loads(raw)["driver"]["donorHardwareBefore"], driver.ZERO_HW)
        c.submit.assert_called_once()

    def test_uncertain_request_holds_booking(self):
        rc, calls, _, c, raw = self.main_fixture(driver.PARK_HW, driver.ZERO_HW, failure=2)
        self.assertEqual(rc, 5)
        self.assertEqual(len(calls), 2)
        c.submit.assert_not_called()
        self.assertEqual(json.loads(raw)["error"], "reconciliation_required")
        self.assertEqual(json.loads(self.f.read_text())["reservations"][0]["status"], "active")

    def test_uncertain_result_holds_booking(self):
        rc, calls, _, c, raw = self.main_fixture(driver.PARK_HW, driver.ZERO_HW, submit_error=True)
        self.assertEqual(rc, 5)
        self.assertEqual(len(calls), 2)
        c.submit.assert_called_once()
        self.assertEqual(json.loads(raw)["error"], "reconciliation_required")
        self.assertEqual(json.loads(self.f.read_text())["reservations"][0]["status"], "active")

    def test_failed_restore_not_success(self):
        rc, calls, _, _, raw = self.main_fixture(driver.PARK_HW, driver.ZERO_HW, failure=3)
        self.assertEqual(rc, 5)
        self.assertEqual(len(calls), 3)
        self.assertEqual(json.loads(raw)["error"], "reconciliation_required")
        self.assertEqual(json.loads(self.f.read_text())["reservations"][0]["status"], "active")


if __name__ == "__main__":
    unittest.main()
