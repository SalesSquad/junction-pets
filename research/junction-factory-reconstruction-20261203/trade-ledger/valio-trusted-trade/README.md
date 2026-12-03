# Valio Trusted Trade reconstruction

This bounded, independent candidate reconstructs the strict purchasing intent,
fictional catalog quote, buyer approval, revalidation, and simulation-only
commit flow observed at Junction commit
`4f487d9a242838c0e751f418ee360b3b0d35b8da`. It is an intermediate Product IR
contract because no existing Factory Product/Agent IR was located. It is not a
wrapper around the source implementation and has no Valio, supplier, identity,
settlement, or real-order authority. See `evidence.v1.json` for executed
baseline and differential tests, counterexamples, and explicit coverage gaps.
