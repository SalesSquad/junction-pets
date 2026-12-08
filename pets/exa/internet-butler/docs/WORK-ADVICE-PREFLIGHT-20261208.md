# Butler work-advice batch preflight — 2026-12-08

Scope: existing `gpu/portfolio_work_advice.py` adapter, not a new inference,
Work, registry, release or authority route. Base
`e3ff3edb619dbec78e367a9bb8cd3e7ae291c08e`. Active Butler #418, #422 and
#426 changed-path checks had no overlap with the adapter. Keep those works intact.

The incumbent evaluates each claim before validating subsequent rows. An invalid
later tenant, entity, revision, duplicate ID or malformed row can therefore invoke
an optional ranker before the eventual refusal. A callback can also mutate the
submitted list or replace later dictionaries. Validate the whole bounded batch,
capture its claim tuples, then evaluate the captured rows in input order.
Malformed phase values now produce ValueError instead of an unhashable TypeError.
Keep unsupported scalar claims as abstentions, all existing verdicts, and all
advisory-only/no-authority fields unchanged.

## Exact isolated Linux evidence

Python 3.13.5, 4 CPU effective quota, 4 GiB memory ceiling. Original adapter
`fd41674d045ee6fded07ffd4380653d8ac30248b`; exact restored dependencies
`portfolio_grounding.py` blob `7d92acaa51f51bbe7045e6b6d88c3c9a6199b5b6`,
`portfolio_json_evidence.py` blob `54ceca670a0c59cdd07f2a5d62ae76058ac03a0d`.
Original test blob `3fdda0f4e96f220942582ad9b7245ba8ea4cabfa`.

Candidate adapter blob `6e4f131b977fe26305e390ee299a2bd50f626a81`,
SHA-256 `9a100280cb5d6ecbac30e387d1af4fff1ac6136f2ccd4a587c8c84c67d49dbc5`.
New test blob `2cba117877d28e208eee2579cea40c5db289eefe`,
SHA-256 `51a711995a28fe41e766ba5eaacfa0ed68e3241526530868038a1eaf9765cb29`.
Both match GitHub readback. Test the original and candidate in separate scratch
directories against the same dependency bytes.

```sh
cd pets/exa/internet-butler/gpu
python3 -m unittest -v test_portfolio_work_advice_batch
python3 -O -m unittest -q test_portfolio_work_advice_batch
python3 test_portfolio_work_advice.py
```

Baseline new suite: 5 test methods, 10 subtest/assertion failures and 2 errors.
Candidate: 5/5 normal, 5/5 optimized; original work advice test passed normally.

Additional actual isolated differential run: four separate OS processes, seeds
2026120800–2026120803, 1024 synthetic cases per process. Each case constructs
2–32 otherwise valid claims; a random non-first claim is changed to a duplicate
ID, foreign tenant, stale revision, or extra field. Both versions refuse all
4096 invalid batches with ValueError; zero unexpected acceptance/exception.
The original makes 35652 in-process instrumented ranker callback invocations
across 4096 invalid batches; the candidate makes 0. No encoder or model called,
no external request, no live Work or observed provider savings. 0.268 seconds
combined wall time is an observation, not a performance qualification.

The root monorepo install/validate/test acceptance suite is not run; the full
exact checkout and locked dependencies have not been restored. Do not mark
the source main-landed or a hosted/runtime adoption as verified. No personal
Mac, provider credentials, new spend, worker admission or deployment.
