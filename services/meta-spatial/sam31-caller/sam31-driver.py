#!/usr/bin/env python3
"""SAM 3.1 production-caller driver — runs ON the MBP.

The SAM 3.1 route lives in the private HF ZeroGPU Space
`aighz1991/portfolio-gpu-probe` (the fixed multiplex worker from
SalesSquad/agents PR #2065, app installed by the 2026-12-19 MBP
cascade). The Space is private and the gated weights need the
account's HF session; the MBP is the only host holding that session
(`hf auth whoami` -> aighz1991). This driver is the invocation half
of the caller — scoring and the receipt live in sam31-caller.mjs.

What it does, mirroring the cascade run's documented procedure:
  0. Books the shared Spaces in the reservation registry
     (~/zg-batch/reservations.json on this host; practice:
     compute-vayla/RESERVATIONS.md) BEFORE touching any hardware.
     The probe Space is a single-app shared resource and the donor's
     slot is swapped by every probe run, so the reservation covers
     both. If another lane holds an unexpired reservation, the run
     aborts with exit 6 and a booking_blocked JSON on stdout — no
     hardware request is made. If the compute väylä pre-booked as
     owner `compute-vayla` (it dispatches this caller as its
     sam31-infer payload), the driver defers to that parent booking
     and does not release it. A booking the driver takes itself is
     released only after known completion and restoration.
  1. Reads the saved HF token (never prints it).
  2. If the probe Space is parked on cpu-basic, performs the
     reversible ZeroGPU swap: the donor Space
     `aighz1991/r-ml-specialist-zerogpu` moves to cpu-basic, the
     probe moves to zero-a10g. Only known prior requested states are restored. An uncertain
     request or submission retains the booking for reconciliation.
  3. Waits for the probe Space to reach RUNNING, joins the Gradio
     queue of the Space's exact named function (run_worker) and waits for
     process_completed (SSE), then parses the returned JSON.
  4. Prints exactly one JSON object to stdout: the app's result plus
     a `driver` metadata block (host, swap performed, hardware
     before/after). Diagnostics go to stderr.

ZeroGPU accounting: the app's `wallSeconds` is the @spaces.GPU
function's wall time — that is what the daily quota bills. The
caller's receipt records it as zerogpuSeconds.

Exit codes: 0 = run completed and result printed (pass/fail scoring
is the .mjs caller's job); 3 = no HF token / transport failure;
4 = Space did not reach RUNNING; 5 = Gradio run failed or timed out;
6 = blocked by another lane's unexpired reservation (registry).
"""

import json
import math
import os
import sys
import time
from pathlib import Path

SPACE = "aighz1991/portfolio-gpu-probe"
SPACE_URL = "https://aighz1991-portfolio-gpu-probe.hf.space"
DONOR = "aighz1991/r-ml-specialist-zerogpu"
ZERO_HW = "zero-a10g"
PARK_HW = "cpu-basic"
RUNNING_TIMEOUT_S = 1200
RUN_TIMEOUT_S = 1500

# --- shared-resource reservation (registry on this host) ---
# Format contract: compute-vayla/RESERVATIONS.md; the registry tool
# is compute-vayla/zerogpu_guard.py (reservations.sh on the VM).
REGISTRY_F = Path.home() / "zg-batch" / "reservations.json"
REGISTRY_LOCK = Path.home() / "zg-batch" / "reservations.lock"
BOOKING_RESOURCES = ["hf-space:portfolio-gpu-probe",
                     "hf-space:r-ml-specialist-zerogpu"]
BOOKING_TTL_S = 90 * 60
PARENT_OWNER = "compute-vayla"


class BookingBlocked(Exception):
    def __init__(self, reservation):
        super().__init__("booking blocked")
        self.reservation = reservation


class BookingStateUnknown(Exception):
    """Existing reservation state cannot authorize a hardware request."""


class SubmissionUnknown(Exception):
    """An invocation may still be running; do not replay or release its booking."""


def _registry_load():
    try:
        reg = json.loads(REGISTRY_F.read_text())
        if not isinstance(reg, dict) or type(reg.get("version")) is not int or reg["version"] != 1:
            raise ValueError("registry version")
        if not isinstance(reg.get("reservations"), list):
            raise ValueError("reservations")
        ids = set()
        for r in reg["reservations"]:
            if not isinstance(r, dict):
                raise ValueError("record")
            if not isinstance(r.get("id"), str) or not r["id"] or r["id"] in ids:
                raise ValueError("record id")
            ids.add(r["id"])
            if r.get("status") not in ("active", "released", "expired"):
                raise ValueError("status")
            if not isinstance(r.get("owner"), str) or not r["owner"]:
                raise ValueError("owner")
            resources = r.get("resources")
            if not isinstance(resources, list) or not resources or any(
                    not isinstance(x, str) or not x for x in resources):
                raise ValueError("resources")
            expires = r.get("expires_at")
            if type(expires) not in (int, float) or not math.isfinite(expires):
                raise ValueError("expires_at")
        return reg
    except (OSError, ValueError, TypeError, OverflowError) as exc:
        raise BookingStateUnknown("reservation registry unavailable or invalid") from exc


def _registry_save(reg):
    REGISTRY_F.parent.mkdir(parents=True, exist_ok=True)
    tmp = REGISTRY_F.with_suffix(".tmp")
    tmp.write_text(json.dumps(reg, indent=1))
    tmp.replace(REGISTRY_F)


def acquire_booking(owner, task):
    """Take this run's reservation. Returns (mode, record): mode is
    "acquired" (we hold it; release after known completion), or
    "parent" (the compute väylä pre-booked and owns the lifecycle).
    Any other overlapping hold, including a previous same-owner run,
    blocks this invocation."""
    import fcntl

    REGISTRY_LOCK.parent.mkdir(parents=True, exist_ok=True)
    with open(REGISTRY_LOCK, "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        reg = _registry_load()
        now = time.time()
        overlaps = [r for r in reg["reservations"]
                    if r["status"] == "active" and r["expires_at"] > now
                    and set(BOOKING_RESOURCES).intersection(r["resources"])]
        if overlaps:
            r = overlaps[0]
            if (len(overlaps) != 1 or
                    not set(BOOKING_RESOURCES).issubset(r["resources"])):
                raise BookingBlocked(r)
            if r["owner"] == owner:
                raise BookingBlocked(r)
            if r["owner"] == PARENT_OWNER:
                return "parent", r
            raise BookingBlocked(r)
        booking_id = f"res-{int(now)}-{owner}"
        if any(r["id"] == booking_id for r in reg["reservations"]):
            raise BookingStateUnknown("reservation id already exists")
        rec = {"id": booking_id,
               "resources": list(BOOKING_RESOURCES),
               "owner": owner, "task": task,
               "acquired_at": now, "expires_at": now + BOOKING_TTL_S,
               "released_at": None, "status": "active"}
        reg["reservations"].append(rec)
        _registry_save(reg)
        return "acquired", rec


def release_booking(owner, booking_id):
    import fcntl

    with open(REGISTRY_LOCK, "w") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        reg = _registry_load()
        matches = [r for r in reg["reservations"]
                   if r["id"] == booking_id and r["owner"] == owner
                   and r["status"] == "active"]
        if len(matches) != 1:
            raise BookingStateUnknown("original active booking missing")
        rec = matches[0]
        rec["status"] = "released"
        rec["released_at"] = time.time()
        _registry_save(reg)
        if _registry_load() != reg:
            raise BookingStateUnknown("booking release readback mismatch")


def log(*args):
    print("[sam31-driver]", *args, file=sys.stderr, flush=True)


def hardware_of(api, repo):
    # A sleeping Space's active hardware is not its configured hardware.
    # Only the two supported pre-existing requested states are admissible.
    runtime = api.get_space_runtime(repo)
    requested = str(getattr(runtime, "requested_hardware", None))
    if requested not in (PARK_HW, ZERO_HW):
        raise BookingStateUnknown("requested hardware unknown")
    return requested


def wait_running(api, repo, timeout=RUNNING_TIMEOUT_S):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        stage = str(api.get_space_runtime(repo).stage)
        if stage != last:
            log(repo, "stage:", stage)
            last = stage
        if stage == "RUNNING":
            return True
        time.sleep(10)
    return False


def call_gradio(token, meta):
    """Invoke the Space's single function with gradio_client.

    Two raw-HTTP attempts failed live (2026-12-19): queue/join ->
    400 "Session hash not found"; /gradio_api/call/predict -> 500
    (receipts sam31-caller-20261219T153537Z / ...T154413Z). The
    session/queue protocol for this @spaces.GPU app is handled by
    gradio_client. Require the exact advertised /run_worker endpoint
    even when other functions are present. No default endpoint or
    retry after a possibly submitted job.
    """
    from gradio_client import Client

    try:
        import importlib.metadata

        meta["gradioClientVersion"] = importlib.metadata.version("gradio_client")
    except Exception:  # noqa: BLE001
        pass

    def make_client():
        # gradio_client 2.x renamed hf_token -> token; accept both so
        # the caller does not break on the venv's resolved version
        # (fourth live attempt, receipt sam31-caller-20261219T160529Z,
        # died on exactly this TypeError). verbose=False is
        # load-bearing for the same reason as print_info=False
        # above: with the default verbose=True the Client prints a
        # "Loaded as API: ..." line to stdout on load, and stdout is
        # the driver's result channel (run 2026-12-19T164414Z was
        # rejected by the scorer for exactly that one line).
        try:
            return Client(SPACE_URL, token=token, verbose=False)
        except TypeError:
            return Client(SPACE_URL, hf_token=token, verbose=False)

    client = make_client()
    info = client.view_api(print_info=False, return_format="dict")
    named = info.get("named_endpoints") if isinstance(info, dict) else None
    if not isinstance(named, dict) or "/run_worker" not in named:
        raise RuntimeError("required /run_worker endpoint not advertised")
    meta["apiName"] = "/run_worker"
    meta["gradioAttempts"] = 1
    try:
        job = client.submit(api_name="/run_worker")
        data = job.result(timeout=RUN_TIMEOUT_S)
    except (Exception, KeyboardInterrupt) as exc:
        raise SubmissionUnknown("submission outcome unknown; do not replay") from exc
    if isinstance(data, (list, tuple)):
        data = data[0]
    return json.loads(data) if isinstance(data, str) else data


def main():
    try:
        from huggingface_hub import HfApi, get_token
    except ImportError:
        log("huggingface_hub not importable in this interpreter")
        return 3

    token = get_token()
    if not token:
        log("no saved HF token on this host")
        return 3
    api = HfApi(token=token)

    # Book the shared Spaces before any hardware request (step 0).
    owner = os.environ.get("SAM31_BOOKING_OWNER", "sam31-caller")
    try:
        booking_mode, booking = acquire_booking(owner, "sam31-caller run")
    except (BookingStateUnknown, OSError):
        print(json.dumps({"error": "booking_state_unknown"}))
        return 6
    except BookingBlocked as blocked:
        r = blocked.reservation
        print(json.dumps({"error": "booking_blocked",
                          "held_by": r.get("owner"),
                          "task": r.get("task"),
                          "reservation": r.get("id"),
                          "expires_at": r.get("expires_at")}))
        return 6
    log("booking:", booking_mode, booking.get("id"),
        "owner:", booking.get("owner"))

    meta = {"host": "mbp", "swapped": False,
            "booking": {"mode": booking_mode, "id": booking.get("id"),
                        "owner": booking.get("owner")}}
    swapped = []
    uncertain = False
    result = None
    code = 5
    try:
        before = hardware_of(api, SPACE)
        donor_before = hardware_of(api, DONOR)
        meta["hardwareBefore"] = before
        meta["donorHardwareBefore"] = donor_before
        log(SPACE, "requested hardware:", before)
        if before != ZERO_HW:
            # Do not silently request a new slot when both Spaces are parked.
            if donor_before != ZERO_HW:
                raise BookingStateUnknown("no observed donor ZeroGPU slot")
            for repo, hw, prior in ((DONOR, PARK_HW, donor_before),
                                    (SPACE, ZERO_HW, before)):
                # A failed request may nevertheless have been accepted.
                uncertain = True
                api.request_space_hardware(repo, hw)
                swapped.append((repo, prior))
                uncertain = False
                if repo == DONOR:
                    time.sleep(5)
            meta["swapped"] = True
        if not wait_running(api, SPACE):
            log(SPACE, "did not reach RUNNING")
            code = 4
        else:
            started = time.time()
            result = call_gradio(token, meta)
            if not isinstance(result, dict):
                raise ValueError("worker result must be an object")
            meta["callWallSeconds"] = round(time.time() - started, 2)
            code = 0
    except SubmissionUnknown:
        uncertain = True
        log("submission outcome unknown; retain booking for reconciliation")
    except Exception as exc:
        log("run failed:", type(exc).__name__)
    finally:
        if not uncertain:
            for repo, hw in reversed(swapped):
                try:
                    api.request_space_hardware(repo, hw)
                    if hardware_of(api, repo) != hw:
                        raise BookingStateUnknown("restore readback mismatch")
                    log(repo, "requested hardware restored ->", hw)
                except Exception:
                    uncertain = True
                    log("RESTORE UNKNOWN for", repo)
                    break
        if not uncertain and booking_mode == "acquired":
            try:
                release_booking(owner, booking.get("id"))
                log("booking released:", booking.get("id"))
            except Exception:
                uncertain = True
                log("BOOKING RELEASE UNKNOWN")
        if uncertain:
            print(json.dumps({"error": "reconciliation_required",
                              "booking": meta["booking"]}))
            code = 5
        elif code == 0:
            result["driver"] = meta
            print(json.dumps(result))
    return code


if __name__ == "__main__":
    sys.exit(main())
