#!/usr/bin/env bash
# Smoke test of a freshly built image.
#
#   smoke.sh language <image> <plugin-dir>   run the plugin's hello program and compare the output
#   smoke.sh core <image>                    start the core and check that it answers
#
# Environment (language): TEST_COMMAND SHELL_BIN MEM_MB ENV_LINES PLATFORM VERSION_CMD TOOL_VERSION_OUT
set -euo pipefail

kind=${1:?kind}
image=${2:?image}

smoke_core() {
  local name="smoke-core-$$" code=1
  docker run -d --name "$name" -p 127.0.0.1:7000:7000 -e PG_PASSWORD=smoke-test-password "$image" >/dev/null
  for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null http://127.0.0.1:7000/_/login; then code=0; break; fi
    sleep 1
  done
  if [ "$code" -ne 0 ]; then
    docker logs "$name" || true
  else
    docker exec "$name" docker --version
    docker exec "$name" test -d /app/plugins
    echo "core answers on /_/login and bundles plugins/"
  fi
  docker rm -f "$name" >/dev/null
  return "$code"
}

smoke_language() {
  local plugin=${3:?plugin dir}
  local tmp args=() kv actual expected
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' RETURN
  cp -R "$plugin/test" "$tmp/test"
  args=(--rm --memory "${MEM_MB:-512}m" -v "$tmp:/workspace" -w /workspace)
  if [ -n "${PLATFORM:-}" ]; then args+=(--platform "$PLATFORM"); fi
  while IFS= read -r kv; do
    if [ -n "$kv" ]; then args+=(-e "$kv"); fi
  done <<<"${ENV_LINES:-}"

  actual=$(timeout 300 docker run "${args[@]}" "$image" "${SHELL_BIN:-bash}" -c "${TEST_COMMAND:?TEST_COMMAND}")
  expected=$(cat "$plugin/test/expected.txt")
  if [ "$actual" != "$expected" ]; then
    echo "::error::smoke test output differs for $image"
    diff <(printf '%s\n' "$expected") <(printf '%s\n' "$actual") || true
    return 1
  fi
  echo "hello test passed: $(printf '%s' "$actual" | head -1)"

  if [ -n "${VERSION_CMD:-}" ]; then
    local tool
    tool=$(timeout 120 docker run "${args[@]}" "$image" "${SHELL_BIN:-bash}" -c "$VERSION_CMD" 2>&1 | head -1 || true)
    echo "tool version: $tool"
    if [ -n "${TOOL_VERSION_OUT:-}" ]; then printf '%s' "$tool" >"$TOOL_VERSION_OUT"; fi
  fi
}

case "$kind" in
  core) smoke_core ;;
  language) smoke_language "$@" ;;
  *) echo "unknown kind $kind" >&2; exit 2 ;;
esac
