.PHONY: up down logs build plugins plugin plugin-test plugin-new dev
PLUGINS := $(patsubst plugins/lang-%/manifest.json,%,$(wildcard plugins/lang-*/manifest.json))

up:      ## start the core
	docker compose up -d --build
down:
	docker compose down
logs:
	docker compose logs -f core
build:   ## build the core image
	docker compose build core

plugins: ## build the default version of every language plugin
	@for p in $(PLUGINS); do $(MAKE) --no-print-directory plugin P=$$p || exit 1; done

plugin:  ## build one plugin version: make plugin P=java V=21 (V defaults to the manifest default)
	@test -n "$(P)" || { echo "usage: make plugin P=java [V=21]"; exit 1; }
	@m=plugins/lang-$(P)/manifest.json; test -f $$m || { echo "unknown plugin: $(P)"; exit 1; }; \
	v="$(V)"; [ -n "$$v" ] || v=$$(jq -r .language.defaultVersion $$m); \
	[ -n "$$(jq -r --arg v "$$v" '.language.versions[] | select(.version==$$v) | .version' $$m)" ] || { echo "unknown version $$v for $(P)"; exit 1; }; \
	args=$$(jq -r --arg v "$$v" '.language.versions[] | select(.version==$$v) | .buildArgs // {} | to_entries[] | "--build-arg \(.key)=\(.value)"' $$m); \
	id=$$(jq -r .language.id $$m); \
	echo "== alllang-$$id:$$v"; \
	docker build $$args -t alllang-$$id:$$v plugins/lang-$(P)

plugin-test: ## build + run the smoke test: make plugin-test P=java [V=21]
	@test -n "$(P)" || { echo "usage: make plugin-test P=java [V=21]"; exit 1; }
	@$(MAKE) --no-print-directory plugin P=$(P) V=$(V)
	@m=plugins/lang-$(P)/manifest.json; \
	v="$(V)"; [ -n "$$v" ] || v=$$(jq -r .language.defaultVersion $$m); \
	id=$$(jq -r .language.id $$m); cmd=$$(jq -r .language.test.command $$m); \
	out=$$(docker run --rm -v "$(CURDIR)/plugins/lang-$(P)":/workspace:ro -w /workspace alllang-$$id:$$v bash -c "$$cmd") || { echo "FAIL $(P):$$v (command failed)"; exit 1; }; \
	exp=$$(cat plugins/lang-$(P)/test/expected.txt); \
	if [ "$$out" = "$$exp" ]; then echo "PASS $(P):$$v"; else echo "FAIL $(P):$$v"; echo "--- expected"; echo "$$exp"; echo "--- got"; echo "$$out"; exit 1; fi

plugin-new: ## scaffold a language plugin: make plugin-new P=zig
	@test -n "$(P)" || { echo "usage: make plugin-new P=<id>"; exit 1; }
	@d=plugins/lang-$(P); test ! -e $$d || { echo "$$d already exists"; exit 1; }; \
	mkdir -p $$d/test; \
	printf '%s\n' '{' \
	'  "schema": 1,' \
	'  "id": "lang-$(P)",' \
	'  "type": "language",' \
	'  "version": "1.0.0",' \
	'  "name": "$(P)",' \
	'  "icon": "📦",' \
	'  "description": { "en": "TODO", "fr": "TODO" },' \
	'  "homepage": "https://example.org",' \
	'  "license": "MIT",' \
	'  "toolLicenses": [ { "name": "TODO", "license": "MIT" } ],' \
	'  "tags": [],' \
	'  "bundles": [],' \
	'  "tiobe": null,' \
	'  "compat": { "core": ">=1.0.0" },' \
	'  "permissions": ["docker.image", "network"],' \
	'  "language": {' \
	'    "id": "$(P)",' \
	'    "defaultVersion": "1",' \
	'    "versions": [ { "version": "1", "label": "$(P) 1", "buildArgs": { "VERSION": "1" }, "lts": false } ],' \
	'    "versionFiles": [],' \
	'    "toolVersions": {},' \
	'    "defaultMemMB": 512,' \
	'    "extensions": [".ext"],' \
	'    "codemirror": null,' \
	'    "versionCmd": "$(P) --version",' \
	'    "env": {},' \
	'    "fileRun": { ".ext": "$(P) {file}" },' \
	'    "projectRun": [],' \
	'    "shell": "bash",' \
	'    "test": { "file": "test/hello.ext", "command": "$(P) test/hello.ext" }' \
	'  }' \
	'}' > $$d/manifest.json; \
	printf '%s\n' 'ARG VERSION=1' 'FROM debian:trixie-slim' \
	'LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \' \
	'      org.opencontainers.image.title="alllang-$(P)" \' \
	'      org.opencontainers.image.licenses="MIT"' \
	'RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \' \
	'    && apt-get clean' \
	'# TODO: install the toolchain for the selected VERSION; caches go to /cache/<tool>' \
	'WORKDIR /workspace' > $$d/Dockerfile; \
	printf '%s\n' '# $(P) plugin (`lang-$(P)`)' '' 'TODO: tools, licenses, notes.' > $$d/README.md; \
	echo 'TODO' > $$d/test/hello.ext; echo 'Hello, allLang!' > $$d/test/expected.txt; \
	echo "created $$d"

dev:     ## frontend in watch mode + Go server serving the UI from the frontend build (PG_STATIC_DIR=server/web)
	@mkdir -p .dev/workspace
	(cd frontend && npm run watch) & \
	cd server && PG_STATIC_DIR=$(CURDIR)/server/web PG_WORKSPACE=$(CURDIR)/.dev/workspace \
	  PG_PLUGINS_DIR=$(CURDIR)/plugins PG_STATE_DIR=$(CURDIR)/.dev/state go run .
