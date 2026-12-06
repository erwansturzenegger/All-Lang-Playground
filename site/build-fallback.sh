#!/usr/bin/env bash
# Regenerate assets/plugins-fallback.json (shown when plugins/index.json is missing or empty).
# Same shape as the registry index, from the plugin manifests. Usage: site/build-fallback.sh
set -euo pipefail
cd "$(dirname "$0")/.."
jq -s '{version: 1, fallback: true, plugins: [.[] | select(.type == "language") | {
    id, type, version, name, icon, description, tags, tiobe,
    images: ([.language.versions[] | {key: .version, value: {}}] | from_entries)
  }] | sort_by(.tiobe // 999)}' plugins/*/manifest.json >site/assets/plugins-fallback.json
echo "$(jq '.plugins | length' site/assets/plugins-fallback.json) plugins"
