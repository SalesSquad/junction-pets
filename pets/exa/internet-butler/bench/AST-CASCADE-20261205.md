# AST/cascade mutation-triage diagnostic — 5 December 2026

Research-only continuation of the existing test-aware mutation matrix. Same exposed historical Butler/Agents/Conductor split (2,106/612/875 pairs); not an independent release holdout. Four Mac CPU worker processes, 24 actual fits: base/AST features, multinomial logistic, two-stage logistic and extra trees. Development-only selection by macro F1, then NLL. No repo/test identifiers or outcome labels intentionally used as features; original test text can nevertheless encode project-specific information.

The selected base-feature cascade obtained historical test accuracy 83.77%, macro F1 45.36%, 29/31 surviving mutants prioritized, and 2/31 unresolved. It predicted zero of the 94 error-class test pairs correctly. Earlier unweighted structured baseline macro F1 was 45.62%; the new candidate is not superior. Grid is exploratory, does not include every earlier regularization setting. Six focused tests passed. Four imported source blobs were matched to main. Full repository suite and native/non-Python qualification not run.

Artifacts: prior pinned matrix is in the existing owner-private receipt archive; new protocol, self-created research-only joblib artifact and aggregate receipt in package butler-ast-cascade-20261205-93fdf810. Only load trusted self-created joblib bytes; never load untrusted serialized estimators. Local byte readback only, not remote iCloud replication. No trained weights committed, production activation, training admission, automatic test skipping, or changes to existing model gates.

Reproduce in authorized scratch using the exact historical matrix as plan.json/butler.json/agents.json/conductor.json, existing dependency files and Python/NumPy/scipy/sklearn. From the Butler directory:

    python3 bench/train_ast_cascade.py --matrix /approved/matrix --out NEW_RESULT
    python3 -m unittest discover -s bench -p test_ast_cascade.py

Next: acquire multiple genuinely new project families, retain error type and causal assertion/branch data; compare mutation-level risk on unexposed groups with uncertainty, time budget, and no authority changes.
