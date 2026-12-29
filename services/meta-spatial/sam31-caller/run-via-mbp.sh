#!/bin/sh
# Lens — SAM 3.1 production caller: real run via the MBP.
#
# The SAM 3.1 route (HF ZeroGPU Space aighz1991/portfolio-gpu-probe)
# is private and the gated weights ride on the account's HF session,
# which exists only on the MBP — the same shape as the L0 caller's
# weights living only on CI03. This script is the conductor-side
# entry point; the actual work runs on the MBP via mac-dispatch at
# an exact merged SHA of junction-pets:
#
#   ~/workspace/upcloud/mac-dispatch.sh --task sam31-caller \
#     --repo SalesSquad/junction-pets --sha <merged-main-sha> \
#     --host mbp --class test --timeout 2400 \
#     --cmd 'sh services/meta-spatial/sam31-caller/run-via-mbp.sh --inner'
#
# With --inner (i.e. already inside the MBP checkout) it runs the
# driver with the interpreter that provides the `hf` CLI (the saved
# session lives in that environment), scores the result with
# sam31-caller.mjs, prints the receipt and leaves result + receipt
# in /tmp/sam31-caller/ on the MBP. Fetch them back with a Commander
# exec (cat) — small JSON, reliable.
#
# Synthetic images only — no child data, no real images, ever.
# ZeroGPU cost per run: the app function's wallSeconds (qualification
# run 2026-12-19: ~102 s warm; a cold container re-clones and
# re-downloads inside the same function, so budget the full 2 400 s
# daily quota accordingly and check the receipt's zerogpuSeconds).
set -eu

if [ "${1:-}" != "--inner" ]; then
  echo "run this via mac-dispatch on the MBP with --inner; see header" >&2
  exit 2
fi

cd "$(dirname "$0")"
WORK=/tmp/sam31-caller
mkdir -p "$WORK"

HF_BIN="$(command -v hf || true)"
if [ -z "$HF_BIN" ]; then
  echo "hf CLI not found on this host; the HF session lives with it" >&2
  exit 3
fi
# Base interpreter: the hf entry point's shebang (its environment is
# a modern Python with huggingface_hub). Fall back to python3 if it
# is a shell shim.
HF_PY="$(head -n 1 "$HF_BIN" | sed 's/^#!//' | awk '{print $1}')"
case "$HF_PY" in
  *python*) : ;;
  *) HF_PY=python3 ;;
esac

# The driver talks to the Space with gradio_client (the raw HTTP
# queue/call routes fail against this @spaces.GPU app — see driver
# docstring). It runs in a dedicated venv so the hf CLI's own
# environment is never mutated; the venv's huggingface_hub reads
# the same saved token file, so the session is shared, not copied.
VENV="$HOME/sam31-caller-venv"
if [ ! -x "$VENV/bin/python" ]; then
  "$HF_PY" -m venv "$VENV"
  "$VENV/bin/pip" install -q gradio_client huggingface_hub
fi

"$VENV/bin/python" sam31-driver.py > "$WORK/result.json"
node sam31-caller.mjs --result "$WORK/result.json" --receipt "$WORK/receipt.json"
echo "SAM31_CALLER_RECEIPT $WORK/receipt.json"
