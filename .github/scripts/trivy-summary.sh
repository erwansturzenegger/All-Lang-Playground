#!/usr/bin/env bash
# Add the Trivy counts of <trivy.json> to <final.json>; fail when the core has a CRITICAL finding.
# Usage: trivy-summary.sh <trivy.json> <final.json>
set -euo pipefail
report=${1:?trivy.json}
final=${2:?final.json}
count() { jq --arg s "$1" '[.Results[]?.Vulnerabilities[]? | select(.Severity == $s)] | length' "$report"; }
crit=$(count CRITICAL) high=$(count HIGH) med=$(count MEDIUM) low=$(count LOW) unk=$(count UNKNOWN)
jq --argjson c "$crit" --argjson h "$high" --argjson m "$med" --argjson l "$low" --argjson u "$unk" \
  '.trivy = {critical: $c, high: $h, medium: $m, low: $l, unknown: $u}' "$final" >"$final.new"
mv "$final.new" "$final"
echo "trivy: critical=$crit high=$high medium=$med low=$low"
if [ "$(jq -r .kind "$final")" = core ] && [ "$crit" -gt 0 ]; then
  echo "::error::the core image has $crit fixable CRITICAL vulnerabilities"
  exit 1
fi
