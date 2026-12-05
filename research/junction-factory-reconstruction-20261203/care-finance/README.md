# Care/finance reconstruction (2026-12-03)

This directory is bound to Junction commit `4f487d9a242838c0e751f418ee360b3b0d35b8da`.
The checkout's `HEAD` matched that commit before work began. Each versioned JSON
file in `candidates/` is a machine-readable **intermediate IR candidate**, not a
canonical Factory Product IR or Axiom Agent IR. Factory PR 203 and Axiom PR 125
were not present in local refs, objects, history, or files, and this checkout has
no configured remote. That absence is not evidence that those PRs do not exist.

`reconstructed/` contains independent, deliberately bounded implementations.
They do not import or wrap the originals. `tests/` imports originals only as
frozen differential oracles. `s-pankki-rahasaa-coach` is exceptional: its
Junction directory has no implementation, fixture, schema, or test, and its
cited external commit is absent from the object database. Its router is therefore
only a fail-closed executable sketch of the intermediate contract, not a
reconstruction claimed to match original behavior.

## Evidence and limits

See `evidence/run.json` for exact commands, exits, counts, source binding, and
coverage gaps. `evidence/counterexamples.json` retains safety-relevant cases.
No real provider, company, banking, patient, model, robot, deployment, or remote
write was used.
