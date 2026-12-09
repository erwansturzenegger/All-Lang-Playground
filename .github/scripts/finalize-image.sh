#!/usr/bin/env bash
# Publish the multi-arch manifest and tags of one image and collect its facts.
#
# Usage: finalize-image.sh <plan.json> <name> <release-without-v> <digests-dir> <out-dir>
# - built image : multi-arch index created from the per-arch digests pushed by the build jobs
# - reused image: existing index re-tagged with the new tags (no build, no layer copy)
# Writes <out-dir>/final-<name>.json (ImageMeta) and appends digest/repo/ref to $GITHUB_OUTPUT.
set -euo pipefail
plan=${1:?plan.json}
name=${2:?name}
release=${3:?release}
digests=${4:?digests dir}
out=${5:?out dir}
mkdir -p "$out"

e() { jq -r --arg n "$name" ".[] | select(.name == \$n) | $1" "$plan"; }
kind=$(e .kind) repo=$(e .repo) version=$(e '.version // ""') fptag=$(e .tag)
reuse=$(e .reuse) existing=$(e '.existingDigest // ""') builtIn=$(e '.builtIn // ""')
fingerprint=$(e .fingerprint)

# CHANNEL=nightly: only the moving nightly tags (+ fingerprint); stable tags (latest, 2.3, 3.13...) never move
if [ "${CHANNEL:-release}" = nightly ]; then
  if [ "$kind" = core ]; then reltag=nightly; else reltag="$version-nightly"; fi
  tags=("$reltag" "$fptag")
elif [ "$kind" = core ]; then
  major_minor=${release%.*}
  tags=("$release" "$major_minor" latest "$fptag")
  reltag=$release
else
  tags=("$version" "$version-v$release" "$fptag")
  reltag="$version-v$release"
fi

targs=()
for t in "${tags[@]}"; do targs+=(-t "$repo:$t"); done

if [ "$reuse" = true ]; then
  sources=("$repo@$existing")
  [ -n "$builtIn" ] || builtIn=unknown
else
  sources=()
  for f in "$digests"/*; do
    [ -f "$f" ] || continue
    sources+=("$repo@$(cat "$f")")
  done
  [ "${#sources[@]}" -gt 0 ] || { echo "::error::no digest for $name"; exit 1; }
  builtIn="v$release"
fi

docker buildx imagetools create "${targs[@]}" "${sources[@]}"

ref="$repo:$reltag"
digest=$(docker buildx imagetools inspect "$ref" --format '{{.Manifest.Digest}}')
raw=$(docker buildx imagetools inspect "$ref" --raw)
platforms=$(jq -c '[.manifests[]? | select(.platform.os != "unknown") | {key: (.platform.os + "/" + .platform.architecture), value: .digest}] | from_entries' <<<"$raw")
if [ "$platforms" = "{}" ] || [ -z "$platforms" ]; then
  echo "::error::$ref is not a multi-arch index"; exit 1
fi

sizes='{}'
while IFS=$'\t' read -r plat pd; do
  s=$(docker buildx imagetools inspect "$repo@$pd" --raw | jq '.config.size + ([.layers[].size] | add)')
  sizes=$(jq -c --arg p "$plat" --argjson s "$s" '. + {($p): $s}' <<<"$sizes")
done < <(jq -r 'to_entries[] | [.key, .value] | @tsv' <<<"$platforms")

tool=""
if [ "$kind" = language ]; then
  plugin=$(e .plugin)
  manifest="plugins/$plugin/manifest.json"
  shellbin=$(jq -r '.language.shell' "$manifest")
  vcmd=$(jq -r '.language.versionCmd' "$manifest")
  envargs=()
  while IFS= read -r kv; do [ -n "$kv" ] && envargs+=(-e "$kv"); done < <(jq -r '.language.env // {} | to_entries[] | "\(.key)=\(.value)"' "$manifest")
  amd=$(jq -r '.["linux/amd64"]' <<<"$platforms")
  # pull first, quietly: otherwise docker's own "Unable to find image ... locally" becomes the first output line.
  # 2>&1 stays on the run itself because some tools print their version on stderr (java -version).
  if timeout 300 docker pull -q --platform linux/amd64 "$repo@$amd" >/dev/null 2>&1; then
    tool=$(timeout 300 docker run --rm --pull never --platform linux/amd64 "${envargs[@]}" "$repo@$amd" "$shellbin" -c "$vcmd" 2>&1 | head -1 || true)
  else
    echo "::warning::cannot pull $repo@$amd for its tool version"
  fi
fi

froms=$(e '.froms')
jq -n --arg name "$name" --arg kind "$kind" --arg plugin "$(e '.plugin // ""')" --arg lang "$(e '.lang // ""')" \
  --arg version "$version" --arg repo "$repo" --arg ref "$ref" --arg digest "$digest" \
  --argjson platforms "$platforms" --arg fp "$fingerprint" --argjson reused "$reuse" --arg builtIn "$builtIn" \
  --argjson sizes "$sizes" --arg tool "$tool" --argjson froms "$froms" \
  --argjson tags "$(printf '%s\n' "${tags[@]}" | jq -R . | jq -sc .)" \
  '{name: $name, kind: $kind, plugin: $plugin, lang: $lang, version: $version, repo: $repo, ref: $ref, digest: $digest,
    platforms: $platforms, fingerprint: $fp, reused: $reused, builtIn: $builtIn, sizeBytes: $sizes,
    toolVersion: $tool, froms: $froms, tags: $tags, sbom: ("sbom-" + $name + ".spdx.json")}' >"$out/final-$name.json"

{
  echo "digest=$digest"
  echo "repo=$repo"
  echo "ref=$ref"
} >>"${GITHUB_OUTPUT:-/dev/null}"
echo "finalized $ref $digest"
