#!/usr/bin/env bash
# Create the GitHub Release (draft, with every asset), then the annotated tag, then publish.
# Re-run safe: a leftover draft is replaced; an existing tag on the same commit is reused.
# Usage: publish-release.sh <tag> <sha> <notes.md> <assets-dir>
# Env: GH_TOKEN, GITHUB_REPOSITORY
set -euo pipefail
tag=${1:?tag}
sha=${2:?sha}
notes=${3:?notes file}
assets=${4:?assets dir}

if [ "$(gh release view "$tag" --json isDraft --jq .isDraft 2>/dev/null || true)" = true ]; then
  echo "removing leftover draft release $tag"
  gh release delete "$tag" --yes
fi

mapfile -t files < <(find "$assets" -maxdepth 1 -type f | sort)

# CHANNEL=nightly: the draft is the whole publication. Drafts are visible only to people with write
# access, no tag is created and nothing becomes "latest"; the next nightly replaces it.
if [ "${CHANNEL:-release}" = nightly ]; then
  gh release create "$tag" "${files[@]}" --draft --target "$sha" --title "allLang Playground nightly (${RELEASE:-$sha})" --notes-file "$notes"
  echo "nightly draft updated: $(gh release view "$tag" --json url --jq .url)"
  exit 0
fi

gh release create "$tag" "${files[@]}" --draft --target "$sha" --title "allLang Playground $tag" --notes-file "$notes"

if git ls-remote --exit-code --tags origin "refs/tags/$tag" >/dev/null 2>&1; then
  remote=$(git ls-remote origin "refs/tags/$tag^{}" | cut -f1)
  [ -n "$remote" ] || remote=$(git ls-remote origin "refs/tags/$tag" | cut -f1)
  [ "$remote" = "$sha" ] || { echo "::error::tag $tag exists on another commit"; exit 1; }
  echo "tag $tag already points to $sha"
else
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
  git tag -a "$tag" -m "allLang Playground $tag" "$sha"
  if ! git push origin "refs/tags/$tag"; then
    echo "::warning::annotated tag push failed (object format $(git rev-parse --show-object-format)); creating a lightweight tag through the API"
    git tag -d "$tag"
    gh api "repos/$GITHUB_REPOSITORY/git/refs" -f "ref=refs/tags/$tag" -f "sha=$sha" >/dev/null
  fi
fi

gh release edit "$tag" --draft=false --latest --verify-tag
echo "released $tag"
