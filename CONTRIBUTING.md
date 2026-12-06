**English** | [Français](CONTRIBUTING.fr.md)

# Contributing

Contributions are welcome: issues, new languages, fixes, translations.

## Principles

1. **Lightness first.** Every MB of RAM and every KB of bundle counts. No frontend framework, no new Go dependency without a good reason (there are only two today).
2. **Speed.** A run must start in under a second once the language is installed.
3. **Permissive licenses only** for anything bundled (MIT, BSD, Apache-2.0, ISC). Every new dependency must be added to [`THIRD_PARTY.md`](THIRD_PARTY.md).

## Structure

| Folder | Contents |
|---|---|
| `server/` | Go backend (single `main` package), UI embedded via `go:embed` from `server/web/` (generated) |
| `frontend/` | vanilla TypeScript + esbuild, CodeMirror 6, xterm.js |
| `plugins/` | one `lang-<id>/` plugin per language (manifest, Dockerfile, smoke test) |
| `tools/plugintool/` | Go tool (stdlib only): validate plugins, fingerprints, registry index, release notes |
| `.github/` | CI, release workflow, scripts |
| `deploy/` | Caddy and nginx configuration examples |
| `docs/ARCHITECTURE.md` | architecture and full API contract |
| `docs/PLUGINS.md` | plugin, version and registry specification (manifest schema) |
| `docs/RELEASING.md` | how releases are cut and verified |

## Development

```bash
cp .env.example .env            # PG_PASSWORD ≥ 8 characters
make up                         # full stack in Docker
cd frontend && npm ci && npm run typecheck && npm run build
docker run --rm -v "$PWD/server":/src -w /src golang:1.27-bookworm go test -race ./...
```

`npm run dev` in `frontend/` starts a mock backend (no Docker) for working on the UI.

## Adding a language

A language is a plugin under `plugins/lang-<id>/` (contract: [`docs/PLUGINS.md`](docs/PLUGINS.md)).

1. `make plugin-new P=<id>` scaffolds `plugins/lang-<id>/` (`manifest.json`, `Dockerfile`, `README.md`, `test/hello.<ext>`, `test/expected.txt`).
2. `Dockerfile`: `ARG VERSION=<default>`, official Debian trixie-based image (slim when possible), `bash git curl ca-certificates procps`, caches under `/cache/<tool>`, `WORKDIR /workspace`, no blocking `ENTRYPOINT`/`CMD`. Only **release lines** are selectable (one image per line, built from the floating upstream tag of that line).
3. `manifest.json`: id, name, icon, bilingual description, `toolLicenses` (permissive or unmodified upstream tools), `tiobe`, `bundles`, `language.versions` (newest first, with `buildArgs`), `versionFiles`, `extensions`, `fileRun`, `projectRun`, `test`.
4. `test/hello.<ext>` prints exactly the content of `test/expected.txt` (`Hello, allLang!`).
5. `make plugin-test P=<id>` (optionally `V=<version>`) builds the image and runs the smoke test; `make plugin P=<id> V=<version>` only builds it.
6. Validate the manifest:
   ```bash
   docker run --rm -v "$PWD":/src -w /src/tools/plugintool golang:1.27-bookworm sh -c 'go build -o /tmp/plugintool . && cd /src && /tmp/plugintool validate'
   ```
   CI runs the same check on every plugin.
7. Run the language from the UI (single file **and** project), then update the README table (`README.md`, `README.fr.md`), `THIRD_PARTY.md` / `THIRD_PARTY.fr.md` (licenses) and regenerate Dependabot with `.github/scripts/gen-dependabot.sh`.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and push to `main`: actionlint, shellcheck, hadolint (root Dockerfile and every plugin), plugintool tests and `plugintool validate`, `go vet` / tests / govulncheck, frontend typecheck, build and the 500 KiB initial bundle budget, `npm audit`, image build + smoke test for the plugins touched by the diff, and an end-to-end test (core + `lang-lua`, hello over WebSocket). All GitHub Actions are pinned to a commit SHA (`plugintool actions --check`).

Only the jobs affected by a change run: the `changes` job (`.github/scripts/changes.sh`) diffs the pull request against its base, so a docs-only change runs no build at all. Everything runs when the CI itself changes, on manual runs, on the weekly scheduled run and when the release calls the CI. CodeQL runs only when code under `server/`, `frontend/` or `tools/` changes, plus once a week.

## Releases

**A release is made only by running the `Release` workflow (`workflow_dispatch`).** Never create a tag or a GitHub Release by hand, and never push images to GHCR yourself: nothing is published on push or merge. See [`docs/RELEASING.md`](docs/RELEASING.md).

## Pull requests

- One PR per topic, with a description of the "why".
- CI (typecheck, build, `go vet`, tests, Docker build) must pass.
- Documentation exists in English and French: update both versions.
- For a visible UI change, attach a screenshot.
