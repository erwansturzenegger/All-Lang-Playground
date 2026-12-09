# Releasing

Releases are cut by hand from the **Release** workflow (`.github/workflows/release.yml`). Nothing is published on push.

## Run a release

1. Make sure `main` holds what you want to ship and CI is green.
2. Actions, **Release**, **Run workflow** on `main`:
   - `bump`: `auto` (default) reads the Conventional Commits since the last tag (`feat` = minor, `fix` and others = patch, `!` or `BREAKING CHANGE` = major). The first release is `1.0.0`.
   - `version`: optional explicit version (`1.2.0`), must be higher than the last tag.
   - `force_rebuild`: rebuild every image even if its fingerprint already exists.
3. Wait. The release is published only if every step is green. A failed run leaves no tag and no release; re-run it (it is idempotent).

The run refuses to start when the tag already exists, when it is not on `main`, or when CI is red.

## Nightly build (test the head without a release)

Run **Release** with `channel: nightly`, on `main` or on any branch. It runs the same CI, builds, signing and checks, then:

- version `<next>-nightly.<date>.<sha>`, embedded in the core;
- images tagged `ghcr.io/…/alllang-core:nightly` and `alllang-<language>:<line>-nightly` (plus the fingerprint tag); stable tags (`latest`, `2.3`, `3.13`…) never move;
- a **draft** release named `nightly` with every asset (notes, signed `index.json`, `registry.tar.gz`…), visible only to people with write access and replaced by the next nightly;
- no git tag, no "latest" release, no site deployment.

To try it: `docker pull ghcr.io/erwansturzenegger/alllang-core:nightly`. Plugins come from the published registry; to test changed plugins, extract `registry.tar.gz` from the draft and point `PG_PLUGIN_REGISTRY` at it. Images are public on GHCR like every package of the repository. A language image built by a nightly is reused unchanged by the next release when its fingerprint matches.

## What it does

1. **prepare**: computes the version from commits.
2. **ci**: runs `ci.yml` (lint, tests, build, e2e).
3. **plan**: computes a fingerprint per image (`plugintool fingerprint`: Dockerfile, plugin files, build args and the digests of the base images). An image whose fingerprint tag already exists on the registry is reused, not rebuilt.
4. **build**: native per-architecture builds (`amd64` on `ubuntu-24.04`, `arm64` on `ubuntu-24.04-arm`), a smoke test of each image (runs the plugin's `test/` file), then push by digest.
5. **publish images**: multi-arch manifest and tags, keyless cosign signature, build provenance attestation, SPDX SBOM, Trivy scan. A fixable CRITICAL vulnerability in the core image blocks the release.
6. **collect**: registry (`index.json`, manifests, plugin archives, optional signature), `SHA256SUMS`, release notes.
7. **publish**: annotated tag `vX.Y.Z` and the GitHub Release with its assets.
8. **pages**: deploys the site with the new registry (`/plugins/index.json`).

Image tags: core `X.Y.Z`, `X.Y`, `latest`, `fp-<12 hex>`; languages `<version>`, `<version>-vX.Y.Z`, `<version>-fp-<12 hex>`.

## Assets

`index.json`, `index.json.sig` (when signing is configured), `registry.tar.gz`, one archive per plugin, one `sbom-<image>.spdx.json` per image, `images.json`, `trivy-summary.json`, `SHA256SUMS`. The release notes list everything the release uses (images, dependencies, actions).

## Verify

```sh
# image signature (keyless)
cosign verify ghcr.io/erwansturzenegger/alllang-core:1.0.0 \
  --certificate-identity-regexp 'https://github.com/erwansturzenegger/All-Lang-Playground/.github/workflows/release.yml@.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com

# provenance
gh attestation verify oci://ghcr.io/erwansturzenegger/alllang-core:1.0.0 --repo erwansturzenegger/All-Lang-Playground

# assets
sha256sum -c SHA256SUMS
```

## Secrets

- `REGISTRY_SIGNING_KEY` (**required**): ed25519 key that signs `index.json`. The release derives its public key and builds it into the core image, which then verifies the index by default. The release fails without it.
  ```sh
  head -c 32 /dev/urandom | base64 > /tmp/seed   # any 32 random bytes are a valid ed25519 seed
  gh secret set REGISTRY_SIGNING_KEY < /tmp/seed
  ```
  Derive the public key (no local Go needed), then delete the seed:
  ```sh
  docker run --rm -e REGISTRY_SIGNING_KEY="$(cat /tmp/seed)" -v "$PWD/tools/plugintool":/s -w /s \
    golang:1.27-bookworm go run . sign --print-pubkey
  rm /tmp/seed
  ```
- `PG_REGISTRY_PUBKEY`: not a repository secret. Server environment variable that overrides the built-in key (custom registry) or disables the check (`none`).

## Other workflows

`ci.yml` (PR and main), `codeql.yml`, `pages.yml` (manual redeploy of the latest release's site), Dependabot (`.github/dependabot.yml`, regenerate with `.github/scripts/gen-dependabot.sh` when a plugin is added). All actions are pinned to a commit SHA with the tag in a comment; `plugintool actions --check` enforces it.
