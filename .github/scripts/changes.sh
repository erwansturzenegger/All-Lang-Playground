#!/usr/bin/env bash
# Decides which CI jobs a change needs. Writes key=true|false lines to $GITHUB_OUTPUT.
# Usage: changes.sh <base-sha|""> [all]
# Everything runs when: no usable base (first push, release call, schedule), "all" is passed,
# or the CI definition itself changed.
set -euo pipefail

base=${1:-}
force=${2:-}
out=${GITHUB_OUTPUT:-/dev/stdout}

keys=(workflows shell docker plugintool server frontend e2e)

all() {
  echo "Running every job: $1"
  for k in "${keys[@]}"; do echo "$k=true" >> "$out"; done
  echo 'go=["server","tools/plugintool"]' >> "$out"
  exit 0
}

[ "$force" = all ] && all "full run requested"
[ -n "$base" ] || all "no base commit"
git cat-file -e "$base^{commit}" 2>/dev/null || all "base commit $base not available"

changed=$(git diff --name-only "$base" HEAD)
echo "Changed files:"
printf '%s\n' "$changed" | sed 's/^/  /'

has() { grep -Eq "$1" <<<"$changed"; }

# A change to the CI itself re-runs everything.
has '^\.github/(workflows/ci\.yml|scripts/changes\.sh)$' && all "CI definition changed"

flag() { if has "$2"; then echo "$1=true"; else echo "$1=false"; fi >> "$out"; }

flag workflows  '^\.github/(workflows|actions)/'
flag shell      '\.sh$'
flag docker     '(^|/)Dockerfile$|^\.hadolint\.yaml$'
flag plugintool '^(plugins|tools/plugintool)/|^\.github/(workflows|actions)/'
flag server     '^server/'
flag frontend   '^frontend/'
flag e2e        '^(server|frontend|plugins/lang-lua)/|^(Dockerfile|docker-compose\.yml|\.dockerignore)$|^\.github/(e2e/|scripts/e2e)'

mods=()
has '^server/' && mods+=('"server"')
has '^tools/plugintool/' && mods+=('"tools/plugintool"')
(IFS=,; echo "go=[${mods[*]-}]") >> "$out"
