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
| `langs/` | `catalog.json` + one Dockerfile per language |
| `deploy/` | Caddy and nginx configuration examples |
| `docs/ARCHITECTURE.md` | architecture and full API contract |

## Development

```bash
cp .env.example .env            # PG_PASSWORD ≥ 8 characters
make up                         # full stack in Docker
cd frontend && npm ci && npm run typecheck && npm run build
docker run --rm -v "$PWD/server":/src -w /src golang:1.27-bookworm go test -race ./...
```

`npm run dev` in `frontend/` starts a mock backend (no Docker) for working on the UI.

## Adding a language

1. `langs/<id>/Dockerfile`: official Debian bookworm base, `bash git curl ca-certificates procps`, caches under `/cache/<tool>`, `WORKDIR /workspace`, no blocking `ENTRYPOINT`/`CMD`, pinned versions where possible.
2. An entry in `langs/catalog.json` (see `docs/ARCHITECTURE.md`).
3. `make lang L=<id>`, then test a single file **and** a project from the UI.
4. Update the README table (`README.md` and `README.fr.md`) and `THIRD_PARTY.md` / `THIRD_PARTY.fr.md` (versions and licenses).

## Pull requests

- One PR per topic, with a description of the "why".
- CI (typecheck, build, `go vet`, tests, Docker build) must pass.
- Documentation exists in English and French: update both versions.
- For a visible UI change, attach a screenshot.
