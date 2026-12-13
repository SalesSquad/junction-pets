# Junction Company Companions

**34 independently authored, versioned company companions for Junction, with one auditable monorepo and a separate Chibi runtime.** This is the public source repository [`SalesSquad/junction-pets`](https://github.com/SalesSquad/junction-pets). A companion can explain public technical documentation, inspect material supplied by its user and suggest a bounded next step. It is **not** an official company representative, endorsement, published ChatGPT agent or automatically functioning Chibi account.


## Reusable techniques after the event

[Evidence Kit](services/evidence-kit/README.md) is a standalone Node/browser reuse pilot extracted
from Stoa: canonical source evidence, method claims, reversible review, replayable packets,
DXF/CSV adapters and frozen synthetic cases. Start with its
[capability inventory](services/evidence-kit/capabilities.json) and
[adoption guide](services/evidence-kit/docs/ADOPTION.md). This does not restart Stoa or qualify
real-data performance, physical identity or production use.

## Junction 2026 submission

**This repository is our Junction 2026 submission.** It is built in three layers:

1. **One agent ("pet") per company.** Each of the 34 Junction companies and challenges has its own independently authored companion in `pets/<company>/`: a character, instructions, source-bound challenge research, starter prompts and evaluation cases. The same package is exported as a skills plugin in `plugins/junction-<company>/`.
2. **Skills and special capabilities per agent.** Every pet has its basic capabilities in `pets/<company>/pet.json`. Some pets also have extra abilities, such as speaking with a voice, observing an image (NVIDIA, Stoa), finding and verifying objects (Meta), or database workflows (Aiven, MariaDB). Service-backed ones are declared in [`config/special-capabilities.json`](config/special-capabilities.json) and implemented in `services/`. Some pets also carry smaller company-specific skills in their own folder, for example recipe scaling for Valio Aimo (`pets/valio-aimo/recipe-scale.mjs`) and SMS guidance for S-Pankki (`pets/s-pankki/sms-guidance.mjs`).
3. **Product pages built on top of the agents.** Some companies also have a full demo product in `solutions/<product>/` that reuses one or more pets. Examples: [Trusted Trade](solutions/valio-trusted-trade/README.md) for Valio Aimo (procurement agents with a Mission Control web page), and the S-Pankki products [Lumo](solutions/s-pankki-economic-trainer/README.md) and [Rahasää](solutions/s-pankki-rahasaa-coach/README.md). Other products are in [`solutions/`](solutions/README.md).

Where to look: [`pets/`](pets) for the agents, [`plugins/`](plugins) for their skills, [`services/`](services) for special capabilities, [`solutions/`](solutions) for the product pages and [`apps/catalog`](apps/catalog) for the browsable catalog of all pets.

Everything here is an independent hackathon prototype. Company data, accounts, prices and orders in demos are synthetic, and nothing is an official company product or endorsement. What is and is not verified is listed under [Source-bound status](#source-bound-status).

Start with [ARCHITECTURE.md](ARCHITECTURE.md) for boundaries, [AGENTS.md](AGENTS.md) for contributor rules, and the [cloud developer playbook](docs/CLOUD_DEVELOPER_PLAYBOOK.md) for assigning and continuing independent company work. Finnish overview: *34 yrityskohtaista, itsenäisesti laadittua kumppania; yritys- tai Chibi-julkaisua ei pidä päätellä valmiista lähdekoodista.*

## Find every pet and app

[Repository map](docs/REPOSITORY_MAP.md) links every pet, plugin, solution and browser app to its canonical source. The catalog pet pages now link their bundled browser apps. Regenerate the map with `node scripts/repo-map.mjs --write`; check source associations with `npm run validate`. Companion metadata, full solutions, shared services and generated exports stay in their existing directories.

## Challenge research —13 November2026

[19 source-bound recordings,19 fresh main briefs,19 technical briefs, Fable critique and Discord refresh](docs/challenge-research/README.md) are indexed per [all 34 company developers](ops/challenge-source-routing-20261113.json). Recordings cover16 main briefs; Arduino, Ignite Next×Intel and Aalto Beyond the Clinic have source text without a supplied recording. Each company has `CHALLENGE_RESEARCH.md`; this is research attachment, not34 live challenge products.

## Current composition knowledge —13 November 2026

[The composition contract](docs/AGENT_COMPOSITION.md) and [34-agent graph](ops/agent-composition-20261113.json) now bind current challenge summaries to actual runtime instruction packages and generated skills. Stoa can propose a bounded NVIDIA drawing-observation handoff through the fixed developer recipe. Run npm run agents:check and npm run demo:stoa-nvidia; the default is offline. New package guidance does not inherit earlier model scores or imply active Chibi/provider connections.

## Meta scanning source-only kernel

The original Meta scanning PR #60 (https://github.com/SalesSquad/junction-pets/pull/60) adds a bounded, host-injected synthetic Chibi Lens kernel in services/meta-spatial/. This integration branch contains the tested source; main availability must be verified at handoff. Real Meta DAT/ARKit, Chibi identity and memory, source rights, live provider inference and device scans are NOT qualified. Start at docs/META_START_HERE.md and use only the authorized HostPolicy for real calls.

## Build a solution

This repo also supports complete challenge products, beyond an agent package. [Junction Product Factory — 19 products + 19 technology integrations](https://github.com/SalesSquad/junction-pets/issues/80) is the canonical development backlog. Start with [solution workspaces](docs/SOLUTION_WORKSPACES.md): scaffold a bounded product directory, hand it to any authorized developer executor, and reuse existing agent/service contracts. `node scripts/solution-workspace.mjs list` discovers the current product workspaces.

## Pets and special capabilities

Every company has one pet with its basic capabilities in `pets/<company>/pet.json`. Some pets also have **special capabilities**: extra abilities backed by a service in `services/`. They are declared once in [`config/special-capabilities.json`](config/special-capabilities.json) with the pets that have them (`"all"` or a list of company slugs). `npm run validate` checks the registry against the 34-company roster and the service directories, and `npm run build` adds each pet's `specialCapabilities` to the catalog. An entry describes source, not a live provider or Chibi connection.

## Start a new agent

Read [START_HERE.md](START_HERE.md) for the common onboarding path, all 34 agent research packets, current source boundaries and pending runtime extensions. [The machine-readable source map](docs/AGENT_SOURCE_INDEX.json) supports Codex/Claude tools. Meta-specific work starts at [META_START_HERE.md](docs/META_START_HERE.md). Fetch current main and open PR heads before editing; dated status paragraphs below are historical checkpoints.

## Source-bound status

**W8 provisioning update, 13 November 2026:** all 34 Pro/Legacy environments now have actual provider IDs, individual settings readbacks and prior source-bound Cloud task evidence in [the private provisioning record](ops/cloud-provisioning-20261113.json). The manifests permit dry-run planning; a fresh account/provider/source check and bounded work ownership remain required for each task. This does not qualify Chibi runtime, model evaluations or an autonomous Fleet adapter.

**Continuation checkpoint, 13 November 2026:** the [private 34-pet work queue](docs/DEVELOPMENT_QUEUE.md) records one completed/reviewed Aiven source slice ([PR #11](https://github.com/SalesSquad/junction-pets/pull/11), merged at `f1bbd3b7a6b1e93e104a28b559263d068248c332`), **two owner-observed running Cloud development tasks** (MariaDB, AfterQuery) and **31 queued/unstarted** slices. The first [actual Pro Cloud Aiven developer task](https://chatgpt.com/local/6af6b453-cd8c-8191-92f7-a8559f0350d3) used the separately selected `chibi-marketplace-cloud` executor; the historical 34 Pro/Legacy environment IDs were not visible in the newly observed Cloud task picker. Aiven's reviewed author HEAD `48db6f84b504c38cfaa3b03ef1f7638588761f3d` had 252/252 full Node tests and 23/23 focused checks, **not** model/recipient acceptance. MariaDB's source checkout was worker-verified at `f1bbd3b7`; AfterQuery's checkout verification remained pending when its task URL was observed. The queue is a versioned work-item record, not a scheduler.

The table below describes the **13 November 2026 source checkpoint**, including the W8 provisioning records. Recorded configuration is not a fresh provider readback, an active task or a production deployment. Recheck the exact checkout and provider state before dispatch.

| Capability | Verified or authored | Still not proven |
| --- | --- | --- |
| Companion content | 34 package directories, four source files per companion, three use cases per package; 34 private Plugin Creator registrations | Company sponsorship, recipient installation, live Chibi use |
| Development ownership | 34 distinct `junction-dev-<company>` logical IDs, 34 recorded provider environment IDs and a planning-only 102-role continuity roster | Fresh task admission, a cross-cloud writer lease, or 34 currently running developers |
| Evaluation | 204 authored behavior cases, deterministic source suites and an opt-in [public Haiku smoke](services/eval-runner/HAIKU_PUBLIC_SMOKE.md) | 204 real model evaluations or independent live provider/recipient acceptance; a dry-run smoke is not model execution |
| Council and contracts | Versioned collaboration schemas and an experimental Aiven-inspired LangGraph host-injected adapter | Production delegation, tenant grants, model execution, PostgreSQL continuity and host-signed receipts |
| Chibi integration | Export/adapter interface; private [Chibi PR #113](https://github.com/SalesSquad/chibi/pull/113) merged at `5913e0aa` with 119 Rust unit tests passed, four PostgreSQL tests ignored and 12 targeted collaboration checks passed; [PR #116](https://github.com/SalesSquad/chibi/pull/116) merged the disabled seam into the source catalog | Active authenticated host route, database/recipient integration, adoption, activated grants, signed runtime receipts or real delegated model task |

Historical evidence is preserved separately: W3 commit [`be3b9f6`](https://github.com/SalesSquad/junction-pets/commit/be3b9f605752c0d3be790bbb6c1832bda9e96f4c) reported 208/208 Node checks in [its Codex Cloud task](https://chatgpt.com/local/6af64d73-352c-8191-b84d-a8c2dc328042) and 104/104 Python checks in an authorized local runner. PR #9 commit [`92a0be0`](https://github.com/SalesSquad/junction-pets/commit/92a0be0ef0f0e9066ec2672a320530eecdb12cec) has a later [Cloud task receipt](https://chatgpt.com/codex/tasks/task_e_6af679f222048326be81704ff0c93d9d). These receipts qualify only their recorded source and commands; they do not establish current worker activity or qualify a later commit. Current host status remains in [`config/host-config.json`](config/host-config.json); authored behavior cases are specified in [BEHAVIOR_EVALS.md](docs/BEHAVIOR_EVALS.md).

## Quick start

Requires Node.js 22+, npm and access to this repository:

```sh
npm ci --ignore-scripts
npm run validate
npm test
npm run test:nested
npm run build
```

`npm test` is the root lane. Directories with their own `package-lock.json`
are nested packages whose dependencies the root `npm ci` does not install;
their tests run in the explicit nested lane, `npm run test:nested`, which
installs each such package from its own lockfile (`--ignore-scripts`) and
runs exactly the test files the root lane partitions out
(`node scripts/run-tests.mjs --list` shows the partition). `npm run test:all`
runs both lanes. A single nested package can be run by root path, e.g.
`npm run test:nested -- templates/eve-chibi-agent`.

`npm run dev` starts the catalog development UI. `npm run test:wave2` runs the focused contract/service/owner UI suites. `npm run ops:status` derives a **private, dated snapshot** from source manifests and receipts. `npm run ops:developers` prints the source-bound, **planning-only** 34-developer/102-role continuity roster from a clean Git checkout. The separate [durable development queue](docs/DEVELOPMENT_QUEUE.md) preserves actual-versus-planned company slices. `npm run ops:preview` builds the separate owner-only Mission Control and synthetic Council previews. No command above starts the queued tasks, deploys Chibi, grants user access or executes the 204 model cases.

The optional Python Council test environment is documented in [`services/council/README.md`](services/council/README.md). It needs a separate Python 3.12/3.13 environment and host-injected security dependencies; a passing unit test does not create an authenticated host.

## Repository map

| Path | Source of truth / purpose | Owner |
| --- | --- | --- |
| [`pets/<company>/`](pets/) | `pet.json`, `AGENTS.md`, `STORY.md`, `evals.json` and cited public source; independent package version | Assigned single pet writer |
| [`evidence/company-roster.json`](evidence/company-roster.json) | The 34-company roster, categories and uncertainty | Research/integrator |
| [`catalog-contract.md`](catalog-contract.md), [`schemas/`](schemas/) | Shared package and adapter contracts | Integrator |
| [`contracts/pet-collaboration/v1/`](contracts/pet-collaboration/v1/) | Portable request/receipt schemas; no identity or grant issuer | Contract integrator |
| [`services/council/`](services/council/), [`services/dispatch-ledger/`](services/dispatch-ledger/) | Experimental delegated orchestration and durable ledger interfaces | Service specialists/integrator |
| [`apps/catalog/`](apps/catalog/) | Public-facing discovery UI, previews and QR link | Catalog owner |
| [`apps/mission-control/`](apps/mission-control/), [`ops/`](ops/) | Private orchestration UI, desired Cloud fleet, leases and receipts | Orchestration integrator |
| [`plugins/`](plugins/) | Generated, source-bound skills-only companion plugin packages | Plugin integrator |
| [`lib/`](lib/), [`scripts/`](scripts/), [`tests/`](tests/) | Shared model, exporters, generators and test gates | Integrator; a pet test writer may own only explicitly leased `tests/pet-<company>.test.mjs` |
| [`config/host-config.json`](config/host-config.json) | Chibi host address/readiness; no user credentials | Host integrator |

Generated `dist/` outputs are **not** authored source. A pet's `AGENTS.md` is its **runtime persona**; root `AGENTS.md` and [`ops/AGENTS.md`](ops/AGENTS.md) instruct **development workers**. Do not confuse these three roles.

## One company, one continuing development lane

Every company has a stable logical developer ID (`junction-dev-<company>`), desired environment name (`junction-<company>`), an owned path (`pets/<company>/`) and a branch pattern (`codex/junction-<company>-*`). These are machine-validated in [`ops/registry.mjs`](ops/registry.mjs). Each developer resumes from a **GitHub SHA + work ID + receipt + open PR**, never from an assumed persistent VM or a remembered chat. A Codex Cloud environment is reusable configuration; a new task is an isolated workspace. Environments must be actually published, their opaque IDs verified, and repo access checked before dispatch.

The wider plan describes **102 eventual code/test/review roles** (three per company), **not 102 concurrently running workers**. Start with a small verified cohort, limit execution to real capacity, use isolated task branches and disjoint paths, and let one integrator own cross-package files. The [playbook](docs/CLOUD_DEVELOPER_PLAYBOOK.md) contains onboarding, lease limits, evidence and fallback rules; the [development system](docs/DEVELOPMENT_SYSTEM.md) contains Mission Control contracts. The [Wave 2 execution plan](docs/JUNCTION_SWARM_WAVE2_EXECUTION.md) is a **dated plan**; verify its targets against the current GitHub source rather than treating them as achieved.

## Product boundary and next proof

This repository owns independently authored companion content, the catalog, typed Council contracts, synthetic demos and Chibi export adapters. The private [`SalesSquad/chibi`](https://github.com/SalesSquad/chibi) repository **alone** owns accounts, tenant separation, consent, Cedar policy, offer/adoption, tool/model execution, conversations and private memory. LangGraph coordinates proposed steps but cannot mint Chibi grants. QR codes select a product URL; they carry no credentials or authorization.

The next recipient-facing proof is one exact version of one companion passing the full **Chibi sign-in → explicit offer acceptance → permitted activation → real bounded task → auditable receipt** path. Until then, label catalog, Council, model and adoption examples as authored/synthetic/test-only. See [CHIBI_INTEGRATION.md](docs/CHIBI_INTEGRATION.md), [JUNCTION_SUBMISSION.md](docs/JUNCTION_SUBMISSION.md), [EVENT_GUIDE.md](docs/EVENT_GUIDE.md), the [34 companions](docs/COMPANIONS.md) and [the private worker system](docs/DEVELOPMENT_SYSTEM.md).

The Junction package source is public. Any challenge submission, public export, licensing change, Chibi installation, spend, merge or deployment requires its own approved workflow; a passing build is not that approval.
