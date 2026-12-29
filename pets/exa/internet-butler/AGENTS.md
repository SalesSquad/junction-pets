# Internet Butler developer contract

Canonical source: `SalesSquad/junction-pets:main/pets/exa/internet-butler/`.
The standalone `SalesSquad/internet-butler` repository is historical/demo source, not a second development lane.
Root [AGENTS.md](../../../AGENTS.md) applies, with the following explicit owner direction (2026-12-04) for this Butler subtree only: **land verified owned changes directly on main; do not create routine task PRs or additional integration branches.** Existing PRs are consolidated once. This supersedes older task-branch/PR-only workflow for Butler, not other monorepo lanes or repository protection.

## Source and ownership

Read [CHECKPOINT.md](docs/CHECKPOINT.md), then [PROGRESS.md](PROGRESS.md), [README.md](README.md) and the affected source/tests. Recheck authenticated main HEAD, open PRs and active owner before writing. One writer per overlapping source scope. Keep the existing source, contracts and generated producers; do not introduce a second Butler, scheduler, decision authority or provider registry. Shared root, other pets, Chibi and deployment require their existing owners.

## Direct-main landing

- Start from the exact current main commit in isolated scratch. Prefer the current capable local execution environment, using the owner's verified Nexus portable toolchain on x86-64 Linux. Use native GitHub for repository operations; no Mac Mini gh dependency.
- Review the intended diff, run the smallest decisive affected test and all existing required material-risk gates. Preserve independent review for security/authority/consent/release changes. No disabled CI, paid calls, credentials, or deployment without authority.
- Land one coherent exact-tree commit with current main as parent, non-force expected-head update. Respect GitHub protections. If main moves, reread and reconcile rather than overwrite; never force-push. Do not mark draft/live/research gates passed without evidence.
- Update the existing checkpoint with exact source and evidence, unresolved gates, and next runnable work. Source landing is not model promotion, deployment, live-provider qualification or a permission grant.
- Preserve historical receipts and negative results. Store bulky generated outputs, model weights and private cassettes in the existing approved private artifact stores with hashes and references; don't rewrite Git history or delete evidence.

## Public system audit requests

For black-box/white-box research, competitor analysis, capability parity or exhaustive public-system inventory, follow [System Audit](docs/SYSTEM-AUDIT.md) and compile the existing investigation with `--profile=system-audit`. This is a public-read planning recipe, not permission to execute providers or a claim of exhaustive coverage. Use existing research/task and Knowledge OS paths; distinguish source enumeration, semantic review, synthetic tests and live validation.
