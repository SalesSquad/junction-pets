# Knowledge OS app

A Junction `apps/` entry for Knowledge OS, Graphify, DAM and Repo Control. The public-safe shell lets the owner select a project/module and an **explicit immutable snapshot**, search source metadata, inspect source revision/observation time/coverage, and follow safe source references. It ships no private documents, owner operational URLs, counts, keys or runtime claims.

## Catalog and local preview

The existing `scripts/build-catalog.mjs` producer copies **only `public/`** into the catalog's generated `/apps/knowledge-os/` directory. The catalog navigation links there and preserves its mount prefix. No new catalog, package workspace, database, scheduler or provider runtime is introduced.

For a static preview from the repository root:

```sh
python3 -m http.server 4189 --bind 127.0.0.1 --directory apps/knowledge-os/public
```

A static preview intentionally cannot read private sources: its missing API is shown as not configured. UI actions never create claims, schedules, grants, merges or index activation.

## Existing private host integration

`host-adapter.mjs` exports `createKnowledgeAppHandler`, with matching TypeScript declarations in `host-adapter.d.mts`. Mount its `/api/context` and `/api/search` handlers under the same app prefix as its static files on the existing **owner-private** host. Inject server-owned functions:

- `authorize(request)` derives `{actorId,audience:'owner-private'}` from the host's trusted authentication; no request-body flag or browser-supplied actor is accepted. Missing authorization fails closed.
- `readProject({actorId,projectId})` reads the existing integration projection. Preserve its separate source and receipt freshness and detached-history semantics.
- `listDatasets({actorId,projectId})` reads the existing Node's explicit source manifest as `{projectId,module,digest,observedAt,coverage}[]`. No "latest" fallback, local scan or guessed digest.
- `searchDataset({actorId,projectId,module,digest,query,limit})` calls the existing authenticated metadata reader. No original corpus or DB is copied here.

The Workspace's existing knowledge reader result shape is retained. The host must bind each reader to the authorized owner and the selected manifest's policy. Unattended Node data access and visitor identity are distinct; do not fabricate an actor from a service token or expose an unauthenticated proxy. Private endpoint URLs and credentials belong in the existing host binding, not this app's public bundle.

The API rejects anonymous access, foreign-origin search, undeclared or mismatched project/module/digest selectors, oversized input and mismatched upstream records. Search coverage must agree with the selected immutable manifest; contradictory result counts and duplicate record identities are unavailable, not promoted to complete evidence. A row requires a nonblank record ID, title, source reference and source revision; an empty summary is allowed. Opaque source references remain visible metadata rather than inferred web links. A bounded catalog may report the returned-row count while explicitly indicating truncation. Provider errors return fixed messages. Search results show source evidence and coverage; they do not attest live Graphify execution or a completed cloud migration. Existing Cala/RoundLens source and ownership remain unchanged.

## Focused checks

```sh
node --test apps/knowledge-os/host-adapter.test.mjs
node --check apps/knowledge-os/public/app.mjs
```

Tests use injected source fixtures and prove only adapter boundaries. Actual private host mounting, auth, D1 data, browser runtime and publication require matching live evidence. Root owns PR integration and deployment.

## Source-attribution regression (2026-12-10)

Base `d769f3aef81c3f8f11eabab771597fa112897ad8`, frozen regression-only `1ed9e84dfb39f6fb54397a2e7deb3b8d077f5428`, CI01 `5460c7e01178d09e` terminal 1 (11/12, ordinary missing ID returned 200). Candidate `5e06f3d607579d54bfce06430684adc82fe7ea43`, CI01 `4185e91f917845e4` terminal 0, 12/12 tests and public module syntax. Eight nonblank-field omissions and three attributable positive rows (including opaque and Finnish references) are covered by two added tests. Actual runtime Node 18.19.1; repository's Node >=22 production qualification is **not met**. Auto-route `359cf7a026880e2c` failed the explicit Node 22 preflight, no tests executed there. No live reader, receiving HQ copy, authenticated browser or production claim.

### Supported runtime and receiving-product qualification

The existing CI01 runtime previously used in [App Builder #143](https://github.com/SalesSquad/app-builder-workspace/pull/143) job `65718ec05bc70b29` was read back at Node 24.22.3 and verified against its exact source-owned binary pin `a7ec1b37e6ff9d187e4198c5b6df9a4eb1c74dd31804fb3bac55cc4ceca1ac01`. Existing original vendor archive verification receipt not independently recovered; this is reuse of previously qualified owner runtime, not a new vendor certification. Exact candidate `77edebeabb8f1da78389574f015daf0d996dcf87`, CI01 job `beac85d4c544b90f` terminal 0: all 12/12 local adapter tests, public module syntax and clean working-tree diff; repo runtime >=22 gate satisfied. Previous run `e5bafe6ea74e02ec` also passed the 12 tests and syntax but terminal128 due to unavailable parent object in the shallow source checkout; rerun omitted that unrelated historical comparison. The candidate changes only this report after those tests.

Receiving HQ default `02e7a7f7c4e6bd152e7d3f84c79972e763edfefd` still uses vendor blob `1bf0b771b59a1b8e3a4f7d76be37a57a54306bee`, predating the prior Junction #431 fix and this candidate. Its source-owned tests on CI01 with the same pinned Node24, job `cace78d4d009139a` terminal1: 7/7 standalone knowledge-query tests passed, mounted app runtime test failed to load the unavailable locked `zod` dependency. No new installs, no vendor mutation, no claim of HQ adoption; live service/browser unrun.
