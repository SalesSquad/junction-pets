# Exact Git source-binding canary

This bounded experiment extends the existing typed encoder benchmark, not a new
model service or a replacement for Knowledge OS. For exact repository, commit,
root path and blob identity, use the read-only source-binding index over an
independently pinned, owner-observed Git root snapshot. A missing tuple is
not observed, not proof of absence. The source pin must be supplied by a trusted
owner, not by an untrusted request. A digest alone does not authenticate origin;
the experiment acquired actual metadata via authenticated GitHub GraphQL.
No source bodies, live CI outcomes, write permissions or dispatch are inferred.

The private input contains 20 repositories, 688 regular root file anchors.
Two identical blobs shared across the new training/dev/test partitions were
excluded before constructing questions. The resulting 585 questions use
six manually assigned repository families (11/3/6 repos), distinct split
templates and shuffled candidates. Exact lookup is the structured reference,
not independent human semantic judgment. The preexisting models may have
seen these families or related inputs; this is not lifetime-held-out evidence.

Reproduction with existing compatible typed_encoder.py and independently
verified private prior checkpoints (warm.json, scratch.json):

    python3 -m unittest discover -s bench -p 'test_source_binding*.py' -v
    python3 bench/train_source_binding.py --source SNAPSHOT --source-sha SHA256 --package PRIVATE_PACKAGE --warm-sha WARM_SHA256 --scratch-sha SCRATCH_SHA256 --out NEW_PRIVATE_DIR

The snapshot schema is butler.git-root-provenance/v1, with records containing
repo, commit, tree, split, family, and entries (path, blob, mode). This is
metadata-only and root-only. The digest is independently supplied. The
training script uses four workers and chooses each arm on dev NLL, never
test metrics. Two actual runs reproduced the five evaluated arms' counts.
The checked model implementation was the original private package's pinned
typed encoder; no claim that arbitrary future encoder revisions are compatible.

See source-binding-public-receipt-20261205.json for the aggregate result.
Best neural arm: 60/159, with 48 unsupported claims in 53 unknown cases.
Fresh arm: 59/159, with 24 unsupported claims. Exact index: 159/159,
0 unsupported claims. These results reject neural-only exact source authority;
all candidates remain unqualified. The new index is an opt-in benchmark
component, not yet wired to live retrieval, tenant policy or deployment.
The private source, detailed receipts and model weights are deliberately
excluded from this public repository. Existing evidence-ranking and AST
training PRs are separate lanes. No new cloud resources or external model calls.
