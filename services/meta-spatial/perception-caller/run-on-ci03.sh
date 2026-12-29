#!/bin/sh
# Lens L0 Perception caller — real run on CI03 (competence package J8).
#
# Runs ON conductor-rust-ci-03 (reach it via conductor dot-shell, the
# route in docs/LENS_L0_CI03_20261218.md in SalesSquad/agents):
#   sudo -n -u dot /usr/local/libexec/dot-shell run conductor-rust-ci-03 900 "" < run-on-ci03.sh
# (the script is fed on stdin; set JP_CALLER_SRC to a checkout of
# junction-pets containing services/meta-spatial/perception-caller, or
# let the default below point at the staged copy used for the J8 run).
#
# Synthetic oracle images only — no child data, no real images, ever.
# Weights stay on CI03 and are read through the sudo venv wrapper,
# exactly as in the L0 receipt (checkpoints are mode 0600).
set -eu

SRC="${JP_CALLER_SRC:-/mnt/conductor-ci-build/dot/muse-lens-perception-caller-20261218/src}"
VENV="${LENS_VENV:-/mnt/conductor-ci-build/dot/muse-lens-l0-20261216/venv}"
INTAKE="${LENS_INTAKE:-/mnt/conductor-ci-build/conductoradmin/dino-sam-intake.dGMEohvs}"
SAM_DIR="$INTAKE/sam3-3c879f39826c281e95690f02c7821c4de09afae7"
DINO_DIR="$INTAKE/dinov3-vitl16-pretrain-sat493m-f692fa42da72c6797b67cd73494a168d1120d3ee"
WORK="${LENS_CALLER_WORK:-/mnt/conductor-ci-build/dot/muse-lens-perception-caller-20261218/run}"

mkdir -p "$WORK/oracle" "$WORK/out"
# Weights are conductoradmin-owned (0600): infer.py must run via sudo.
printf '#!/bin/sh\nexec sudo -n %s/bin/python "$@"\n' "$VENV" > "$WORK/python-sudo.sh"
chmod +x "$WORK/python-sudo.sh"

"$VENV/bin/python" "$SRC/services/meta-spatial/server-inference/make-oracle.py" "$WORK/oracle"
node "$SRC/services/meta-spatial/perception-caller/perception-caller.mjs" \
  --image "$WORK/oracle/oracle-a.png" --reference "$WORK/oracle/oracle-b.png" \
  --out "$WORK/out" --python "$WORK/python-sudo.sh" \
  --sam-dir "$SAM_DIR" --dino-dir "$DINO_DIR" \
  --receipt "$WORK/perception-receipt.json"
echo "PERCEPTION_CALLER_RECEIPT $WORK/perception-receipt.json"
