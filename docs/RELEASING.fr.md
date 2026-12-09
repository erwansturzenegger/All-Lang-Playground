# Publier une version

Les versions sont publiées à la main depuis le workflow **Release** (`.github/workflows/release.yml`). Rien n'est publié sur un simple push.

## Lancer une release

1. Vérifier que `main` contient ce qu'on veut livrer et que la CI est verte.
2. Actions, **Release**, **Run workflow** sur `main` :
   - `bump` : `auto` (défaut) lit les Conventional Commits depuis le dernier tag (`feat` = mineure, `fix` et autres = correctif, `!` ou `BREAKING CHANGE` = majeure). La première version est `1.0.0`.
   - `version` : version explicite facultative (`1.2.0`), supérieure au dernier tag.
   - `force_rebuild` : reconstruit toutes les images même si leur empreinte existe déjà.
3. Attendre. La release n'est publiée que si toutes les étapes sont vertes. Un échec ne laisse ni tag ni release ; on peut relancer (idempotent).

Le workflow refuse de démarrer si le tag existe, si on n'est pas sur `main` ou si la CI est rouge.

## Build nightly (tester le head sans release)

Lancer **Release** avec `channel: nightly`, sur `main` ou sur n'importe quelle branche. Il exécute la même CI, les mêmes builds, signatures et vérifications, puis :

- version `<suivante>-nightly.<date>.<sha>`, intégrée au cœur ;
- images taguées `ghcr.io/…/alllang-core:nightly` et `alllang-<langage>:<ligne>-nightly` (plus le tag d'empreinte) ; les tags stables (`latest`, `2.3`, `3.13`…) ne bougent jamais ;
- une release **brouillon** nommée `nightly` avec tous les fichiers (notes, `index.json` signé, `registry.tar.gz`…), visible seulement par les personnes ayant les droits d'écriture et remplacée par le nightly suivant ;
- ni tag git, ni release « latest », ni déploiement du site.

Pour l'essayer : `docker pull ghcr.io/erwansturzenegger/alllang-core:nightly`. Les plugins viennent du registre publié ; pour tester des plugins modifiés, extraire `registry.tar.gz` du brouillon et y faire pointer `PG_PLUGIN_REGISTRY`. Les images sont publiques sur GHCR comme tous les paquets du dépôt. Une image de langage construite par un nightly est réutilisée telle quelle par la release suivante si son empreinte est identique.

## Ce qu'il fait

1. **prepare** : calcule la version.
2. **ci** : exécute `ci.yml` (lint, tests, build, e2e).
3. **plan** : calcule une empreinte par image (`plugintool fingerprint` : Dockerfile, fichiers du plugin, build args et digests des images de base). Une image dont le tag d'empreinte existe déjà sur le registre est réutilisée, pas reconstruite.
4. **build** : builds natifs par architecture (`amd64` sur `ubuntu-24.04`, `arm64` sur `ubuntu-24.04-arm`), test de fumée de chaque image (exécute le fichier `test/` du plugin), puis push par digest.
5. **publication des images** : manifeste multi-arch et tags, signature cosign sans clé, attestation de provenance, SBOM SPDX, scan Trivy. Une vulnérabilité CRITICAL corrigeable dans l'image core bloque la release.
6. **collect** : registre (`index.json`, manifestes, archives de plugins, signature facultative), `SHA256SUMS`, notes de version.
7. **publish** : tag annoté `vX.Y.Z` et GitHub Release avec ses fichiers.
8. **pages** : déploie le site avec le nouveau registre (`/plugins/index.json`).

Tags d'images : core `X.Y.Z`, `X.Y`, `latest`, `fp-<12 hex>` ; langages `<version>`, `<version>-vX.Y.Z`, `<version>-fp-<12 hex>`.

## Fichiers de la release

`index.json`, `index.json.sig` (si la signature est configurée), `registry.tar.gz`, une archive par plugin, un `sbom-<image>.spdx.json` par image, `images.json`, `trivy-summary.json`, `SHA256SUMS`. Les notes listent tout ce que la release utilise (images, dépendances, actions).

## Vérifier

```sh
# signature d'image (sans clé)
cosign verify ghcr.io/erwansturzenegger/alllang-core:1.0.0 \
  --certificate-identity-regexp 'https://github.com/erwansturzenegger/All-Lang-Playground/.github/workflows/release.yml@.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com

# provenance
gh attestation verify oci://ghcr.io/erwansturzenegger/alllang-core:1.0.0 --repo erwansturzenegger/All-Lang-Playground

# fichiers
sha256sum -c SHA256SUMS
```

## Secrets

- `REGISTRY_SIGNING_KEY` (**obligatoire**) : clé ed25519 qui signe `index.json`. La release en déduit la clé publique et l'intègre à l'image du core, qui vérifie alors l'index par défaut. Sans elle, la release échoue.
  ```sh
  head -c 32 /dev/urandom | base64 > /tmp/seed   # 32 octets aléatoires = une graine ed25519 valide
  gh secret set REGISTRY_SIGNING_KEY < /tmp/seed
  ```
  Calculer la clé publique (sans Go installé), puis supprimer la graine :
  ```sh
  docker run --rm -e REGISTRY_SIGNING_KEY="$(cat /tmp/seed)" -v "$PWD/tools/plugintool":/s -w /s \
    golang:1.27-bookworm go run . sign --print-pubkey
  rm /tmp/seed
  ```
- `PG_REGISTRY_PUBKEY` : pas un secret de dépôt. Variable d'environnement du serveur qui remplace la clé intégrée (registre personnalisé) ou désactive la vérification (`none`).

## Autres workflows

`ci.yml` (PR et main), `codeql.yml`, `pages.yml` (redéploiement manuel du site de la dernière release), Dependabot (`.github/dependabot.yml`, à régénérer avec `.github/scripts/gen-dependabot.sh` quand un plugin est ajouté). Toutes les actions sont épinglées par SHA avec le tag en commentaire ; `plugintool actions --check` le vérifie.
