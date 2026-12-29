# Internet Butler vs TinyFish: research, evidence and delivery

Primary documentation inspected 2026-12-29. Three independent research lanes: managed
browser APIs, SDK/workflow competitors, and execution-based evaluation. This is a
documented capability comparison, not live competitor qualification or a parity score.

| Reference | What it documents | What Butler should reuse or measure |
| --- | --- | --- |
| [TinyFish TinyAgent API](https://docs.tinyfish.ai/tinyagent/api/agent) / [recovery](https://docs.tinyfish.ai/tinyagent/how-to/recover-stuck-runs) | Sync, async, SSE and up to 100 independent batch runs; re-read by original run ID. A budget cutoff can return terminal completion with partial output. Some capture/strict modes have access constraints. | Make termination, typed output, explicit evidence coverage and receiver verification separate results. Never infer absence or completion from a partial response. |
| [TinyFish structured output](https://docs.tinyfish.ai/tinyagent/how-to/structured-output) / [webhooks](https://docs.tinyfish.ai/webhooks) | Constrained output and callbacks; incompatible items may be dropped and callbacks can repeat. | Freeze the requested cells and qualifying source URLs before acquisition; carry missing/conflict status in the immutable output rather than filling gaps or dropping rows. |
| [Browserbase + Stagehand](https://docs.browserbase.com/welcome/what-is-browserbase) / [Stagehand observe](https://docs.stagehand.dev/v4/basics/observe) / [replay](https://docs.browserbase.com/platform/browser/observability/session-replay) | Browser sessions plus observe/act/extract, reusable typed actions and managed replay. | Prefer an incumbent native read or strict admitted recipe where it works. Browser replay is diagnosis, not evidence that a business effect was received. |
| [Browser Use Cloud](https://docs.browser-use.com/cloud/legacy/migrate-v2-to-v4) / [open-source output](https://docs.browser-use.com/open-source/output) | Separate sessions and runs, events and typed output. Its own output guide recommends independent external verification for important effects. | Companion verification must be separate from agent-reported success. Runtime and Work ownership stay with existing owners. |
| [Firecrawl](https://docs.firecrawl.dev/features/scrape) | Source extraction and stateful interaction; structured output and action results with retention controls. | Use fixed source selection and evidence witnesses before a browser fallback; measure eligible source recall and residual missingness. |
| [BrowserAct](https://docs.browseract.com/integrations/mcp) | Reusable workflows and explicit original-task reconciliation advice. | Keep an original attempt ID when available; on unknown admission, no blind resubmission. |
| [Microsoft Playwright MCP](https://github.com/microsoft/playwright-mcp/blob/main/README.md) / [Airtop](https://docs.airtop.ai/guides/how-to/recording-a-session) | Trace/session recording and isolated or persistent state profiles. | Persist bounded change/outcome proof, not raw authenticated traces by default. |
| [OpenAI CUA](https://developers.openai.com/api/docs/guides/tools-computer-use) / [Anthropic browser use](https://platform.claude.com/docs/en/agents-and-tools/tool-use/browser-use-tool) | Client-executed computer/browser loops, with environment and approval responsibilities. | If an owner later admits a fallback, carry typed scope and independent verification; don’t add general browsing or external action authority here. |
| [WebArena](https://github.com/web-arena-x/webarena) / [VisualWebArena](https://github.com/web-arena-x/visualwebarena) | Reproducible, execution-based evaluations on task environments. | Score actual result against separate evaluator, not prose or tool status. |

## Chosen wedge: declared literal coverage

The incumbent Butler already offers owned public snapshots, reviewed excerpts, explicit
typed fields with witnesses, and JSON/CSV exports. [#490](https://github.com/SalesSquad/junction-pets/pull/490)
shipped that one-call research brief in source; it is not evidence that a hosted Butler
uses the path. Do not copy competitor browser hosting, build another registry, or claim
that any vendor lacks internal evidence tooling.

The existing pinned read-only MCP tool `butler_owned_public_dataset` accepts an optional
`requiredEvidence` list of `{row, column, urls}`. Pin the corpus and exact brief as before.
Require at most 120 declared cells, at most three exact public URLs per cell. The
existing literal/offset/digest checker must establish a witness before a requirement can
be met. Distinguish conflict, selected source with no witness, and source not selected.
A typed result with a conflict cannot become green because one preferred URL appears.
Canonical dataset JSON holds the receipt and capture digests. The bundle exposes a
summary status; legacy calls and CSV bytes are unchanged. Display the positive state as
**declared literal coverage met**, never “dataset verified.” The caller chose both the
scope and selections. This does not discover omitted contrary choices, assert source
independence, authenticate publisher bytes or establish real-world completeness.

## Qualification and scale plan

- Deterministically replay the same corpus, brief and source requirements; the same
  data with reordered declarations produces the exact same digest. The verification is
  read-only with no provider, model, or network fallback.
- Owner-controlled next benchmark: blinded public fixtures with all fields, withheld
  source, conflicting value, time-budget partial result, stale capture and disconnected
  run. Use the same cohort and independent answer key across providers. Measure false
  completion first, then verified coverage, abstention, p50/p95, and all-in cost per
  verified task. No competitor tests, budget claims, or hosted result from this slice.
- Portfolio reuse: use the **separation** between attempted, accepted, and read-back
  outcome, not the public excerpt service itself, in other owners' Work. Savi binds
  discovery to active visit generation; Predict binds the original create intent to the
  acknowledged table; Taimi binds the signed-in consumer to a single actual reservation
  receipt; Release/HQ binds actual current base/head/tree and independent receiver.
  Different owners, separate release gates: a Butler receipt must not grant action or
  validate a runtime outside its declared public capture.
