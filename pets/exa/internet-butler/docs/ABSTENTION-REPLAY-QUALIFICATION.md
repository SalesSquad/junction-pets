# Fixed-denominator historical answer-lane replay

This is an offline measurement correction to the original `bench/eval_abstention.mjs`, not a new product or provider evaluation. The incumbent quantity extraction and match definition are unchanged: a matching quantity in a premise is not a verified legal answer, applicability, citation or action.

Exact source prior to this change: `cf277a431d8663ac94ca091add6cab5a6567bcc0`; incumbent extraction blob `427bd02414165324ba04f33d85d3d91988637620`. The registered cohort and historical run are unchanged. Fixes: explicit byte pins, no implicit latest-run selection, exactly one question observation per registered ID, no foreign/duplicate observation, every registered ID gets an outcome (including missing, transport failure, invalid response, extractor error and no numeric reference). Numeric-reference eligibility is computed before observation status. Empty accuracy denominator is unknown, not perfect accuracy.

```sh
node --test test/abstention-replay.test.mjs
node bench/eval_abstention.mjs \
  bench/errands.json bench/results/run2-2026-11-14T06-10-31-712Z.json \
  6e73c1a713d5d41f7c6f92388749f4fc94f7fccc626510f243fe9db8c05eff8d \
  a0634588ae0f5784c9ee7d2f1e50ecab7ff6018f5c17bcda84846590f9f024a9
```

The input Git blobs are 5b33fe5b5fffc20c3dc02e6aa7406341386bb4a1 and a762b746535b17fff9453f9f3b23c67d17d90392. Verify the source checkout and both exact byte pins independently. New receipt contains per-case outcomes, fixed counts, Wilson intervals and digest of the emitted body (receiptSha256 excluded; SHA-256 over JSON.stringify with source-owned key order). No provider calls; no external actions; promotionEligible is false.

Five local parser/regression controls passed. Exact retained question rows replayed in ten three-item native Node batches against the actual incumbent extractor:

| Metric | Old evaluator | Fixed |
|---|---:|---:|
| Registered cohort | Not reported | 30 |
| Numeric-reference eligibility | 18 surviving rows only | 28 |
| Matched / eligible | 16/18 (88.9%) | 16/28 (57.1%) |
| Matched / answered | 16/16 | 16/16 |
| Match yield / registered | Not reported | 16/30 (53.3%) |
| Eligible transport failures | Dropped | 10 |
| Eligible abstentions | 2 | 2 |
| No numeric reference | Dropped | 2 |

The 30 registered question observations contain 11 transport errors in total (one on a nonnumeric-reference errand). This distinguishes conditional match accuracy from actual delivered yield and avoids a misleading improvement when a provider fails. This historical cohort was used in development, no new model or held-out result. Independent full-checkout CLI replay still required.

The 120-case Change Desk protocol remains separate. Its synthetic cohort is not pooled here. The documented 1,168-case TimeLaw independent corpus is not checked into Git (historical aggregate only); no fresh model or comparator result is asserted. TinyFish live use requires separately admitted provider, authorized capped cost, and matched independent evaluator. No provider request was made.

Current-base confirmation: main ee2b7d4bf59b92f25f0fe0e9acde8eaf8f8a2bb3 differs only in the four unrelated Rokoko settled-placement files. The exact original inputs were replayed in one native Node process and independently SHA-256 verified before parsing. Full unpartitioned offline receipt `f2fc4afe878e940534663ce122f4a2376de8c7dd91a370162233ba0b27d85a70`, exit 0. This verifies full retained data replay, not the owner-wide CI gate; no production authorization.
