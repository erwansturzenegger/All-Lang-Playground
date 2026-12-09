#!/usr/bin/env bash
# Assemble everything a release publishes: registry, signature, notes and the flat asset directory.
#
# Usage: collect.sh <tag> <sha> <previous-tag-or-empty> <finals-dir> <commits.json> <out-dir>
# <finals-dir> holds final-<image>.json and sbom-<image>.spdx.json (one pair per image).
# Needs plugintool on PATH and a built frontend (server/web/assets/THIRD_PARTY_LICENSES.txt).
# Env: GITHUB_REPOSITORY, REGISTRY_SIGNING_KEY (optional)
set -euo pipefail
tag=${1:?tag}
sha=${2:?sha}
previous=${3:-}
finals=${4:?finals dir}
commits=${5:?commits.json}
out=${6:?out dir}
repo=${GITHUB_REPOSITORY:?}

rm -rf "$out"
mkdir -p "$out/assets" "$out/work"
work="$out/work"

jq -s 'sort_by(if .name == "core" then "" else .name end)' "$finals"/final-*.json >"$work/images.json"
echo "images: $(jq length "$work/images.json")"

plugintool actions --out "$work/actions.json"
plugintool deps --licenses server/web/assets/THIRD_PARTY_LICENSES.txt --out "$work/deps.json"

plugintool index --images "$work/images.json" --release "$tag" --out "$out/plugins"
if [ -n "${REGISTRY_SIGNING_KEY:-}" ]; then
  plugintool sign --in "$out/plugins/index.json"
else
  echo "REGISTRY_SIGNING_KEY not set: index.json stays unsigned"
fi

# flat assets
a="$out/assets"
cp "$work/images.json" "$a/images.json"
cp "$out/plugins/index.json" "$a/index.json"
[ -f "$out/plugins/index.json.sig" ] && cp "$out/plugins/index.json.sig" "$a/index.json.sig"
cp "$finals"/sbom-*.spdx.json "$a/"
find "$out/plugins" -name '*.tar.gz' -exec cp {} "$a/" \;
jq '[.[] | {name, trivy}]' "$work/images.json" >"$a/trivy-summary.json"
tar -C "$out/plugins" -czf "$a/registry.tar.gz" .
(cd "$a" && sha256sum -- * >SHA256SUMS)

jq -n --arg release "$tag" --arg repo "$repo" --arg commit "$sha" --arg date "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --arg previous "$previous" \
  --slurpfile images "$work/images.json" --slurpfile actions "$work/actions.json" --slurpfile deps "$work/deps.json" \
  --argjson assets "$(cd "$a" && printf '%s\n' * | jq -R . | jq -sc .)" \
  '{release: $release, repo: $repo, commit: $commit, date: $date, previous: $previous,
    images: $images[0],
    buildImages: ([$images[0][].froms[]?] | group_by(.ref) | map(.[0])),
    actions: $actions[0], goModules: $deps[0].goModules, npm: $deps[0].npm, assets: $assets}' >"$work/release-meta.json"

plugintool notes --meta "$work/release-meta.json" --commits "$commits" --out "$out/notes.md"
if [ "${CHANNEL:-release}" = nightly ]; then
  {
    # shellcheck disable=SC2016 # backticks are Markdown, not command substitution
    printf '> [!WARNING]\n> **Nightly build of `%s`, not a release.** Images are tagged `nightly` (core) and `<line>-nightly` (languages); stable tags are untouched. To try it: `docker pull %s`, and point `PG_PLUGIN_REGISTRY` at the extracted `registry.tar.gz` to test changed plugins.\n\n' \
      "${sha:0:12}" "$(jq -r '.[] | select(.name == "core") | .ref' "$work/images.json")"
    cat "$out/notes.md"
  } >"$out/notes.tmp" && mv "$out/notes.tmp" "$out/notes.md"
fi
echo "notes: $(wc -l <"$out/notes.md") lines, assets: $(find "$a" -type f | wc -l)"
