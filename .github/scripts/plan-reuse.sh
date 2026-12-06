#!/usr/bin/env bash
# Decide, for every fingerprinted image, whether it already exists on the registry (reuse) or must be built.
# Usage: plan-reuse.sh <fingerprints.json> <plan.json>
# An image is reused when the tag <fingerprint tag> already exists on its repository (docs/PLUGINS.md D9).
set -euo pipefail
fp=${1:?fingerprints.json}
out=${2:?plan.json}

inspect() { # ref -> digest on stdout; returns 0 found, 3 absent, 1 error
  local ref=$1 msg n
  for n in 1 2 3; do
    if msg=$(docker buildx imagetools inspect "$ref" --format '{{.Manifest.Digest}}' 2>&1); then
      printf '%s' "$msg"
      return 0
    fi
    if grep -qiE 'not found|manifest unknown|404|name unknown|denied.*not exist' <<<"$msg"; then return 3; fi
    echo "inspect $ref failed (attempt $n): $msg" >&2
    sleep $((n * 3))
  done
  return 1
}

tmp=$(mktemp)
echo '[]' >"$tmp"
while IFS=$'\t' read -r name repo tag; do
  ref="$repo:$tag"
  reuse=false digest="" built=""
  set +e
  digest=$(inspect "$ref")
  rc=$?
  set -e
  case $rc in
    0)
      reuse=true
      built=$(docker buildx imagetools inspect "$ref" --format '{{json .Image}}' 2>/dev/null |
        jq -r '[.. | objects | select(has("Labels")) | .Labels["alllang.release"]? // empty] | first // ""' || true)
      echo "reuse  $name ($ref -> $digest, built in ${built:-unknown})"
      ;;
    3) echo "build  $name ($ref not found)" ;;
    *) echo "::error::cannot query $ref"; exit 1 ;;
  esac
  jq --arg n "$name" --argjson r "$reuse" --arg d "$digest" --arg b "$built" \
    '. + [{name: $n, reuse: $r, existingDigest: $d, builtIn: $b}]' "$tmp" >"$tmp.new"
  mv "$tmp.new" "$tmp"
done < <(jq -r '.[] | [.name, .repo, .tag] | @tsv' "$fp")

jq --slurpfile p "$tmp" '[.[] | . as $e | $e + ($p[0][] | select(.name == $e.name) | del(.name))]' "$fp" >"$out"
echo "reuse: $(jq '[.[] | select(.reuse)] | length' "$out"), build: $(jq '[.[] | select(.reuse | not)] | length' "$out")"
