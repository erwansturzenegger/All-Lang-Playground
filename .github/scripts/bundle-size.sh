#!/usr/bin/env bash
# Fails when the initial bundle printed by frontend/build.mjs exceeds the limit.
# Usage: bundle-size.sh <build.log> <limit-KiB>
set -euo pipefail
log=${1:?build log}
limit=${2:-500}
line=$(grep -E '^initial: ' "$log" | tail -1 || true)
if [ -z "$line" ]; then
  echo "::error::no 'initial:' line in $log"
  exit 1
fi
kib=$(sed -E 's/^initial: ([0-9.]+) KiB.*/\1/' <<<"$line")
echo "initial bundle: $kib KiB (limit $limit KiB)"
if awk -v a="$kib" -v b="$limit" 'BEGIN { exit !(a >= b) }'; then
  echo "::error::initial bundle $kib KiB exceeds $limit KiB"
  exit 1
fi
