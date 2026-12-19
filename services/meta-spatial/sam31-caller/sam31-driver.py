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
  1. Reads the saved HF token (never prints it).
  2. If the probe Space is parked on cpu-basic, performs the
     reversible ZeroGPU swap: the donor Space
     `aighz1991/r-ml-specialist-zerogpu` moves to cpu-basic, the
     probe moves to zero-a10g. Both are restored in a finally block,
     whatever the run's outcome.
  3. Waits for the probe Space to reach RUNNING, joins the Gradio
     queue of the Space's single function (run_worker) and waits for
     process_completed (SSE), then parses the returned JSON.
  4. Prints exactly one JSON object to stdout: the app's result plus
     a `driver` metadata block (host, swap performed, hardware
     before/after). Diagnostics go to stderr.

ZeroGPU accounting: the app's `wallSeconds` is the @spaces.GPU
function's wall time — that is what the daily quota bills. The
caller's receipt records it as zerogpuSeconds.

Exit codes: 0 = run completed and result printed (pass/fail scoring
is the .mjs caller's job); 3 = no HF token / transport failure;
4 = Space did not reach RUNNING; 5 = Gradio run failed or timed out.
"""

import json
import sys
import time
import urllib.error
import urllib.request

SPACE = "aighz1991/portfolio-gpu-probe"
SPACE_URL = "https://aighz1991-portfolio-gpu-probe.hf.space"
DONOR = "aighz1991/r-ml-specialist-zerogpu"
ZERO_HW = "zero-a10g"
PARK_HW = "cpu-basic"
RUNNING_TIMEOUT_S = 1200
RUN_TIMEOUT_S = 1500


def log(*args):
    print("[sam31-driver]", *args, file=sys.stderr, flush=True)


def hardware_of(api, repo):
    return str(api.get_space_runtime(repo).hardware)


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


def call_gradio(token):
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    join = urllib.request.Request(
        SPACE_URL + "/gradio_api/queue/join",
        data=json.dumps({"data": []}).encode(),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(join, timeout=60) as resp:
        event_id = json.load(resp)["event_id"]
    log("gradio event:", event_id)
    deadline = time.time() + RUN_TIMEOUT_S
    while time.time() < deadline:
        poll = urllib.request.Request(
            SPACE_URL + f"/gradio_api/queue/data?event_id={event_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
        try:
            with urllib.request.urlopen(poll, timeout=180) as resp:
                for raw in resp:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:"):
                        continue
                    msg = json.loads(line[5:].strip())
                    kind = msg.get("msg")
                    if kind == "process_completed":
                        data = msg["output"]["data"][0]
                        return json.loads(data) if isinstance(data, str) else data
                    if kind == "process_failed":
                        raise RuntimeError(f"gradio process_failed: {msg}")
                    if kind == "process_starts":
                        log("gradio process started")
        except (urllib.error.URLError, ConnectionError) as exc:
            log("gradio poll retry after:", exc)
            time.sleep(5)
    raise TimeoutError("gradio run did not complete in time")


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

    meta = {"host": "mbp", "swapped": False}
    swapped = []
    try:
        before = hardware_of(api, SPACE)
        meta["hardwareBefore"] = before
        log(SPACE, "hardware:", before)
        if before != ZERO_HW:
            # The ZeroGPU limit counts *configured* spaces, and a
            # sleeping donor reports hardware=None while still holding
            # its slot (first live run, 2026-12-19: probe request was
            # rejected with "already 10 Spaces running on ZeroGPU").
            # Park the donor unconditionally — its documented resting
            # state is zero-a10g, which the finally block restores.
            api.request_space_hardware(DONOR, PARK_HW)
            swapped.append((DONOR, ZERO_HW))
            log(DONOR, "-> cpu-basic (donor swap)")
            time.sleep(5)
            api.request_space_hardware(SPACE, ZERO_HW)
            swapped.append((SPACE, PARK_HW))
            meta["swapped"] = True
            log(SPACE, "-> zero-a10g")
        if not wait_running(api, SPACE):
            log(SPACE, "did not reach RUNNING")
            return 4
        started = time.time()
        result = call_gradio(token)
        result["driver"] = {**meta, "callWallSeconds": round(time.time() - started, 2)}
        print(json.dumps(result))
        return 0
    except Exception as exc:  # noqa: BLE001 — restore must still run
        log("run failed:", repr(exc))
        return 5
    finally:
        for repo, hw in reversed(swapped):
            try:
                api.request_space_hardware(repo, hw)
                log(repo, "restored ->", hw)
            except Exception as exc:  # noqa: BLE001
                log("RESTORE FAILED for", repo, repr(exc))


if __name__ == "__main__":
    sys.exit(main())
