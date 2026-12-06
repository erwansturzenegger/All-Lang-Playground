#!/usr/bin/env bash
# End-to-end test: start the core with docker compose, install a language plugin by building it
# locally through the HTTP API, run the plugin's hello program and compare its output.
# Usage: e2e.sh [plugin-id]   (default lang-lua)
set -euo pipefail

plugin=${1:-lang-lua}
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$root"
base=http://127.0.0.1:7000
password=e2e-test-password
manifest="plugins/$plugin/manifest.json"
[ -f "$manifest" ] || { echo "::error::$manifest not found"; exit 1; }

compose=(docker compose -f docker-compose.yml -f .github/e2e/compose.override.yml)
cookies=$(mktemp)
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "::group::core logs"; "${compose[@]}" logs --no-color core || true; echo "::endgroup::"
    echo "::group::containers"; docker ps -a || true; echo "::endgroup::"
  fi
  "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$cookies"
  exit "$status"
}
trap cleanup EXIT

cat >.env <<ENV
PG_PASSWORD=$password
PG_SECRET=$(openssl rand -hex 32)
ENV

echo "== start the core"
"${compose[@]}" up -d --build core
for _ in $(seq 1 60); do
  curl -fsS -o /dev/null "$base/_/login" && break
  sleep 2
done
curl -fsS -o /dev/null "$base/_/login"

echo "== log in"
curl -fsS -c "$cookies" -H 'Content-Type: application/json' -d "{\"password\":\"$password\"}" "$base/_/api/login" -o /dev/null
api() { curl -fsS -b "$cookies" -H 'Content-Type: application/json' "$@"; }

echo "== the core starts with the plugin available but not installed"
api "$base/_/api/plugins" | jq -e --arg id "$plugin" '.plugins[] | select(.id == $id) | .installedVersion == null' >/dev/null

echo "== install $plugin (local build)"
api -X POST -d '{}' "$base/_/api/plugins/$plugin/install" | jq -e '.jobId' >/dev/null
deadline=$((SECONDS + 1200))
until api "$base/_/api/plugins" | jq -e --arg id "$plugin" '.plugins[] | select(.id == $id) | .installedVersion != null' >/dev/null; do
  if [ "$SECONDS" -ge "$deadline" ]; then echo "::error::install timed out"; exit 1; fi
  sleep 5
done
lang=$(jq -r '.language.id' "$manifest")
api "$base/_/api/langs" | jq -e --arg l "$lang" '.[] | select(.id == $l)' >/dev/null

echo "== run the hello program"
test_file=$(jq -r '.language.test.file' "$manifest")
test_cmd=$(jq -r '.language.test.command' "$manifest")
curl -fsS -b "$cookies" -X PUT --data-binary "@plugins/$plugin/$test_file" "$base/_/api/fs/file?path=$test_file" -o /dev/null
node .github/scripts/e2e-ws.mjs --base "$base" --password "$password" --lang "$lang" \
  --command "$test_cmd" --expect-file "plugins/$plugin/test/expected.txt"

echo "== the version appears in the language list"
api "$base/_/api/langs" | jq -e --arg l "$lang" '.[] | select(.id == $l) | .versions | length > 0' >/dev/null
echo "e2e passed"
