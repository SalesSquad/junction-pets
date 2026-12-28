# Lens — SAM 3.1 production caller

Activation package 1/5 (2026-12-19): SAM 3.1 gets a named
production caller in the Perception pipeline family. Before this,
SAM 3.1 had been run only by hand — the 2026-12-18 ZeroGPU batch
qualification (driver-side monkeypatch) and the 2026-12-19 MBP
cascade run of the fixed worker (agents PR #2065; MODEL_COMPLETED,
IoU 0.9886 / 0.9935). The capability record said "qualified, no
production caller". This caller closes that gap, mirroring the
`perception-caller` (J8) pattern: defined synthetic input, real
run, scoring against ground truth, fail-closed machine receipt.

## What it does

1. `sam31-driver.py` runs **on the MBP** — the only host holding
   the HF account session the private Space and the gated weights
   require (the same shape as the L0 caller's weights living only
   on CI03). It performs the reversible ZeroGPU hardware swap the
   cascade documented (donor Space parks on cpu-basic, the probe
   Space takes zero-a10g, known prior requested states restored afterwards),
   but only when the donor is observed to already request ZeroGPU. If both
   are parked or either requested state is unknown, stop without requesting
   hardware. Waits for the Space to run and invokes its exact named Gradio function
   (`run_worker`: pinned sam3 source + pinned checkpoint + the
   fixed multiplex worker on 3 synthetic frames, prompts
   "red circle" / "blue rectangle").
2. `sam31-caller.mjs` scores the result: worker exit 0, execution
   COMPLETED, evidenceMode MODEL (a contract double can never
   pass), no "unexpected keyword argument" anywhere, the PR #2065
   adapter demonstrably engaged (`offload_state_to_cpu` in
   `droppedInitStateKwargs`), and per-prompt mask IoU ≥ 0.80
   against the drawn ground truth.
3. Emits the receipt (`lens-sam31-caller-receipt/v1`,
   `syntheticOnly:true`, `childData:false`) and exits non-zero on
   any failure — fail closed, like the route itself. The receipt
   records the billed ZeroGPU time (`zerogpuSeconds` = the GPU
   function's wallSeconds).

## Shared-Space reservation (required)

The probe Space is a single-app shared resource, and the donor
Space's ZeroGPU slot is swapped by every probe run. On 2026-12-19
two lanes collided on it in one evening (ZeroGPU cadence batch #1
and this caller's own run) because nothing booked the resource.
The driver therefore books **both** Spaces in the shared
reservation registry (`~/zg-batch/reservations.json` on the MBP;
practice: `compute-vayla/RESERVATIONS.md`, tool:
`reservations.sh`) before any hardware request:

- Another lane's unexpired reservation → the run aborts with
  exit 6 and a `booking_blocked` JSON naming the holder — no
  hardware is touched.
- The compute väylä pre-books as owner `compute-vayla` when it
  dispatches this caller as its `sam31-infer` payload; the driver
  defers to that parent booking and does not release it.
- A booking the driver takes itself (owner `sam31-caller`, or
  `$SAM31_BOOKING_OWNER`) is released in the driver's finally
  block only after known completion/failure, confirmed requested-state
  restoration and exact owned-record release readback. Missing or invalid registry, partial or conflicting bookings,
  and a prior same-owner active booking fail closed. An uncertain submission
  or hardware request stops, emits `reconciliation_required` and does not
  replay, restore blindly, or release its booking. A parent booking remains
  parent-owned. The existing reservation TTL still applies; reconcile the
  actual provider and parent booking before another run. A local hold is not
  a provider-side cancellation. The doctor check `resource-reservations`
  watches for reservations that expire unreleased.
- API metadata must explicitly advertise `/run_worker`; no default
  endpoint fallback or retry after uncertainty.

## Run it

Unit/contract checks (no Space, no token, fake results only):

```sh
node --test services/meta-spatial/sam31-caller/sam31-caller.test.mjs
python3 -B services/meta-spatial/sam31-caller/test_sam31_driver.py
```

Real run (from the Muse VM / conductor, at an exact merged SHA):

```sh
~/workspace/upcloud/mac-dispatch.sh --task sam31-caller \
  --repo SalesSquad/junction-pets --sha <merged-main-sha> \
  --host mbp --class test --timeout 2400 \
  --cmd 'sh services/meta-spatial/sam31-caller/run-via-mbp.sh --inner'
```

The receipt lands in `/tmp/sam31-caller/receipt.json` on the MBP;
fetch it with a Commander exec (`cat`) for the evidence pipeline.

Scoring only, from a saved driver result:

```sh
node services/meta-spatial/sam31-caller/sam31-caller.mjs \
  --result result.json --receipt receipt.json
```

## Honest boundaries

- Synthetic qualification only. Child data never enters this
  pipeline; L1/L2 and any wearable path are separate, still open
  steps (owner decision for L2 feeds).
- This is SAM 3.1 (multiplex worker, ZeroGPU), **not** the SAM 3 +
  DINOv3 L0 route that `perception-caller` checks — identities are
  never relabelled, and the two callers' receipts are distinct
  kinds.
- The caller depends on the MBP being awake with a valid HF
  session, exactly as the L0 caller depends on CI03's weights. If
  the MBP is asleep, the run cannot happen — the fleet wake
  competence (agents.fleet-wake) is the remedy, not a workaround
  here.
- **Live activation remains held** pending independently bound same-owner
  current quota/no-overage admission, including the declared 420-second
  request plus the existing reserve, recheck before submission and actual
  recipient proof. The defensive source changes do not install or activate
  a provider route. No automatic replay.
- ZeroGPU quota is finite (2 400 s/day): every real run is a
  deliberate act with its cost in the receipt, not a cron. Any
  future cadence belongs to the ZeroGPU batch-cadence decision
  (Signal path), not to this caller.
