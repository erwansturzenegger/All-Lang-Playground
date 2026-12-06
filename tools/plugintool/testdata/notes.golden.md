# allLang Playground v1.0.0

## TL;DR

- **2 language plugins** (3 images) plus Bash built in. 6 changes since v0.9.0: 2 features, 1 fix.
- **3 images built** in this release, **1 reused unchanged** from earlier releases (an identical image is never rebuilt).
- Core image: `ghcr.io/o/alllang-core:1.0.0` (linux/amd64, linux/arm64).
- Install: `docker pull ghcr.io/o/alllang-core:1.0.0`, then pick your languages in the UI (first-run wizard).
- Every image is multi-arch (amd64 + arm64), signed with cosign, attested (build provenance) and has an SPDX SBOM.
- Language registry: https://example.github.io/Some-Repo/plugins/index.json
- Vulnerability scan (fixed vulnerabilities only): 0 critical, 1 high across all images.
- Full diff: [v0.9.0...v1.0.0](https://github.com/Example/Some-Repo/compare/v0.9.0...v1.0.0)

## Quick start

Create a `.env` with `PG_PASSWORD` (8+ characters) and `PG_SECRET` (`openssl rand -hex 32`), then:

```yaml
services:
  core:
    image: ghcr.io/o/alllang-core:1.0.0
    container_name: pg-core
    restart: unless-stopped
    ports:
      - "127.0.0.1:7000:7000"   # local only; never expose without PG_PASSWORD and HTTPS
    environment:
      PG_PASSWORD: ${PG_PASSWORD:?set PG_PASSWORD in .env}
      PG_SECRET: ${PG_SECRET:-}
      PG_WORKSPACE_VOLUME: alllang-workspace
      PG_CACHE_VOLUME: alllang-cache
    volumes:
      - alllang-workspace:/workspace
      - alllang-cache:/cache
      - /var/run/docker.sock:/var/run/docker.sock   # = root on the host
    cap_add: [SYS_PTRACE]
    mem_limit: 256m
volumes:
  alllang-workspace: { name: alllang-workspace }
  alllang-cache: { name: alllang-cache }
```

Then `docker compose up -d` and open http://127.0.0.1:7000.

## Highlights

- **Breaking:** **BREAKING** drop langs/ catalog ([`4444444`](https://github.com/Example/Some-Repo/commit/4444444aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))
- **core:** plugin system and registry ([#21](https://github.com/Example/Some-Repo/pull/21), [`1111111`](https://github.com/Example/Some-Repo/commit/1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))
- **ui:** version manager panel ([#22](https://github.com/Example/Some-Repo/pull/22), [`2222222`](https://github.com/Example/Some-Repo/commit/2222222aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))

## Changelog

### Features

- **core:** plugin system and registry ([#21](https://github.com/Example/Some-Repo/pull/21), [`1111111`](https://github.com/Example/Some-Repo/commit/1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))
- **ui:** version manager panel ([#22](https://github.com/Example/Some-Repo/pull/22), [`2222222`](https://github.com/Example/Some-Repo/commit/2222222aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))

### Bug fixes

- **proxy:** keep websocket upgrade ([#23](https://github.com/Example/Some-Repo/pull/23), [`3333333`](https://github.com/Example/Some-Repo/commit/3333333aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))

### Refactoring

- **BREAKING** drop langs/ catalog ([`4444444`](https://github.com/Example/Some-Repo/commit/4444444aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))

### Documentation

- plugin specification ([`5555555`](https://github.com/Example/Some-Repo/commit/5555555aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))

### Other changes

- Tweak things ([`6666666`](https://github.com/Example/Some-Repo/commit/6666666aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa))

## Everything this release uses

### Core image

| Image | Tag | Digest | Platforms | Size (amd64 / arm64) | Status |
|---|---|---|---|---|---|
| `ghcr.io/o/alllang-core` | `1.0.0` | `sha256:000000000000` | linux/amd64, linux/arm64 | 31.2 MB / 29.9 MB | built in v1.0.0 |

### Build base images

Upstream images the core and the language images are built from, pinned by digest at build time:

| Image | amd64 digest | arm64 digest |
|---|---|---|
| `node:26-bookworm-slim` | `sha256:eeeeeeeeeeee` | `sha256:ffffffffffff` |
| `debian:bookworm-slim` | `sha256:aaaaaaaaaaaa` | `sha256:bbbbbbbbbbbb` |

### Language images (3)

| Language | Line | Tool version | Image | Digest | Base image | Size amd64 / arm64 | Status | Licenses |
|---|---|---|---|---|---|---|---|---|
| Alpha | `2` | alpha 2.1 | `ghcr.io/o/alllang-alpha:2-v1.0.0` | `sha256:333333333333` | `debian:bookworm-slim` `sha256:aaaaaaaaaaaa` | 210.4 MB / 200.0 MB | reused from v0.9.0 | Alpha: Apache-2.0 |
| Alpha | `1` | alpha 1.9 \| patched | `ghcr.io/o/alllang-alpha:1-v1.0.0` | `sha256:555555555555` | `alpine:3.1` `sha256:cccccccccccc` | 150.0 MB / 149.0 MB | built in v1.0.0 | Alpha: Apache-2.0 |
| Beta | `nightly` | beta nightly 2026-12-05 | `ghcr.io/o/alllang-beta:nightly-v1.0.0` | `sha256:666666666666` | `ghcr.io/example/beta:nightly` `sha256:dddddddddddd` | 90.0 MB / - | built in v1.0.0 | Beta: Apache-2.0 |

<details><summary>Pinned references (copy and paste)</summary>

```text
ghcr.io/o/alllang-core@sha256:0000000000000000000000000000000000000000000000000000000000000000
ghcr.io/o/alllang-alpha:2@sha256:3333333333333333333333333333333333333333333333333333333333333333
ghcr.io/o/alllang-alpha:1@sha256:5555555555555555555555555555555555555555555555555555555555555555
ghcr.io/o/alllang-beta:nightly@sha256:6666666666666666666666666666666666666666666666666666666666666666
```

</details>

### Bundled dependencies

<details><summary>Go modules in the core binary (1)</summary>

| Name | Version | License |
|---|---|---|
| `github.com/creack/pty` | v1.1.24 | MIT |

</details>

<details><summary>npm packages in the web UI, production only (1)</summary>

| Name | Version | License |
|---|---|---|
| `@xterm/xterm` | 6.0.0 | MIT |

</details>

### GitHub Actions used by this release

| Action | Version | Commit |
|---|---|---|
| `actions/checkout` | v7.0.1 | `aaaaaaaaaaaa` |

## Release assets

- `SHA256SUMS` - checksums of every attached file
- `images.json` - complete metadata of every image (digests per platform, fingerprints, sizes, base images, tool versions)
- `index.json` - plugin registry index of this release
- `index.json.sig` - ed25519 signature of index.json

- Plugin registry (GitHub Pages): https://example.github.io/Some-Repo/plugins/index.json
- Core image: `ghcr.io/o/alllang-core`
- Language images: `ghcr.io/o/alllang-<language>:<version>`

## Verify what you download

```sh
# Signature (cosign keyless, GitHub OIDC identity)
cosign verify ghcr.io/o/alllang-core:1.0.0 \
  --certificate-identity-regexp '^https://github.com/Example/Some-Repo/\.github/workflows/release\.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com

# Build provenance
gh attestation verify oci://ghcr.io/o/alllang-core:1.0.0 --repo Example/Some-Repo

# Release files
sha256sum -c SHA256SUMS
```

Plugins are pulled by digest from the registry index. The core embeds the registry public key and refuses an index whose `index.json.sig` is missing or invalid.

### Vulnerability scan (Trivy, fixed vulnerabilities only)

Totals over all 4 images: 0 critical, 1 high, 4 medium, 9 low.

<details><summary>Per-image results</summary>

| Image | Critical | High | Medium | Low |
|---|---|---|---|---|
| `alllang-core` | 0 | 0 | 0 | 0 |
| `alllang-alpha:2` | 0 | 1 | 4 | 9 |
| `alllang-alpha:1` | n/a | n/a | n/a | n/a |
| `alllang-beta:nightly` | n/a | n/a | n/a | n/a |

</details>

A critical finding in the core blocks the release; findings in language images are reported here and fixed by the next base image update.

## Languages not included

Not in the top 30:

#### Why

- Foo: closed source

## Résumé en français

- **2 plugins de langage** (3 images) plus Bash intégré. 6 changements depuis v0.9.0 : 2 nouveautés, 1 correction.
- **3 images construites** dans cette version, **1 réutilisées à l'identique** des versions précédentes (une image identique n'est jamais reconstruite).
- Image du cœur : `ghcr.io/o/alllang-core:1.0.0` (linux/amd64, linux/arm64). Installation : `docker pull ghcr.io/o/alllang-core:1.0.0`, puis choisissez vos langages dans l'interface.
- Toutes les images sont multi-architecture (amd64 + arm64), signées (cosign), attestées (provenance de build) et accompagnées d'un SBOM SPDX.
- Registre des langages : https://example.github.io/Some-Repo/plugins/index.json
- Analyse de vulnérabilités (correctifs disponibles uniquement) : 0 critiques, 1 élevées sur l'ensemble des images.
- Vérification (cosign, attestation, SHA256SUMS) : voir la section « Verify what you download ».
