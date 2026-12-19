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


def call_gradio(token, meta):
    """Invoke the Space's single function with gradio_client.

    Two raw-HTTP attempts failed live (2026-12-19): queue/join ->
    400 "Session hash not found"; /gradio_api/call/predict -> 500
    (receipts sam31-caller-20261219T153537Z / ...T154413Z). The
    session/queue protocol for this @spaces.GPU app is what the
    raw calls got wrong. gradio_client negotiates that protocol
    against the app's own /info + /config, which is why the caller
    uses it (run-via-mbp.sh provides the venv). The endpoint name
    is NOT hardcoded: the app exposes its single function under
    its own name (`/run_worker` per /gradio_api/info, verified live
    2026-12-19 after the SAM app was restored to the Space), and
    gradio_client 2.x does not resolve the legacy `/predict` alias
    (live attempt sam31-caller-20261219T163301Z died on exactly
    that ValueError) — the driver resolves the endpoint from the
    app's own API info instead. One retry after a 30 s pause: the
    Space's startup flapped through RUNTIME_ERROR cycles before
    RUNNING in earlier live attempts, and a first call can land
    while the app is still settling.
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

    def resolve_api_name(client):
        # Exactly one named endpoint -> use it; anything else ->
        # None, i.e. submit() defaults to the first endpoint. Any
        # failure reading the API info also falls back to None.
        # print_info=False is load-bearing: view_api otherwise
        # prints a usage banner to stdout, which is the driver's
        # result channel (first clean run 2026-12-19 polluted
        # result.json exactly that way; the run itself had passed
        # and its result was recovered and scored separately).
        try:
            info = client.view_api(print_info=False, return_format="dict") or {}
        except Exception:  # noqa: BLE001 — fall back to default endpoint
            return None
        named = list((info.get("named_endpoints") or {}).keys())
        return named[0] if len(named) == 1 else None

    last_exc = None
    for attempt in (1, 2):
        meta["gradioAttempts"] = attempt
        try:
            client = make_client()
            api_name = resolve_api_name(client)
            meta["apiName"] = api_name
            job = client.submit(api_name=api_name) if api_name else client.submit()
            data = job.result(timeout=RUN_TIMEOUT_S)
            if isinstance(data, (list, tuple)):
                data = data[0]
            return json.loads(data) if isinstance(data, str) else data
        except Exception as exc:  # noqa: BLE001 — one retry, then honest failure
            last_exc = exc
            log(f"gradio attempt {attempt} failed:", repr(exc)[:300])
            if attempt == 1:
                time.sleep(30)
    raise RuntimeError(f"gradio call failed twice: {last_exc!r}")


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
        result = call_gradio(token, meta)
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
