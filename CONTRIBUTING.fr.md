[English](CONTRIBUTING.md) | **Français**

# Contribuer

Les contributions sont bienvenues : issues, nouveaux langages, corrections, traductions.

## Principes

1. **Légèreté d'abord.** Chaque Mo de RAM et chaque Ko de bundle compte. Pas de framework frontend, pas de nouvelle dépendance Go sans bonne raison (aujourd'hui il n'y en a que deux).
2. **Rapidité.** Un run doit démarrer en moins d'une seconde quand le langage est installé.
3. **Licences permissives uniquement** pour ce qui est embarqué (MIT, BSD, Apache-2.0, ISC). Toute nouvelle dépendance doit être ajoutée à [`THIRD_PARTY.fr.md`](THIRD_PARTY.fr.md).

## Structure

| Dossier | Contenu |
|---|---|
| `server/` | backend Go (package unique `main`), UI embarquée via `go:embed` depuis `server/web/` (généré) |
| `frontend/` | TypeScript vanilla + esbuild, CodeMirror 6, xterm.js |
| `plugins/` | un plugin `lang-<id>/` par langage (manifeste, Dockerfile, test de fumée) |
| `tools/plugintool/` | outil Go (stdlib seulement) : validation des plugins, empreintes, index du registre, notes de version |
| `.github/` | CI, workflow de release, scripts |
| `deploy/` | exemples de configuration Caddy et nginx |
| `docs/ARCHITECTURE.fr.md` | architecture et contrat d'API complet |
| `docs/PLUGINS.fr.md` | spécification des plugins, versions et registre (schéma du manifeste) |
| `docs/RELEASING.fr.md` | comment les versions sont publiées et vérifiées |

## Développement

```bash
cp .env.example .env            # PG_PASSWORD ≥ 8 caractères
make up                         # stack complète dans Docker
cd frontend && npm ci && npm run typecheck && npm run build
docker run --rm -v "$PWD/server":/src -w /src golang:1.27-bookworm go test -race ./...
```

`npm run dev` dans `frontend/` lance un backend factice (sans Docker) pour travailler sur l'UI.

## Ajouter un langage

Un langage est un plugin dans `plugins/lang-<id>/` (contrat : [`docs/PLUGINS.fr.md`](docs/PLUGINS.fr.md)).

1. `make plugin-new P=<id>` génère `plugins/lang-<id>/` (`manifest.json`, `Dockerfile`, `README.md`, `test/hello.<ext>`, `test/expected.txt`).
2. `Dockerfile` : `ARG VERSION=<défaut>`, image officielle basée sur Debian trixie (slim si possible), `bash git curl ca-certificates procps`, caches dans `/cache/<outil>`, `WORKDIR /workspace`, pas d'`ENTRYPOINT`/`CMD` bloquant. Seules les **release lines** sont sélectionnables (une image par ligne, construite depuis le tag amont flottant de cette ligne).
3. `manifest.json` : id, nom, icône, description bilingue, `toolLicenses` (outils permissifs ou amont non modifiés), `tiobe`, `bundles`, `language.versions` (la plus récente d'abord, avec `buildArgs`), `versionFiles`, `extensions`, `fileRun`, `projectRun`, `test`.
4. `test/hello.<ext>` affiche exactement le contenu de `test/expected.txt` (`Hello, allLang!`).
5. `make plugin-test P=<id>` (éventuellement `V=<version>`) construit l'image et exécute le test de fumée ; `make plugin P=<id> V=<version>` se contente de la construire.
6. Validez le manifeste :
   ```bash
   docker run --rm -v "$PWD":/src -w /src/tools/plugintool golang:1.27-bookworm sh -c 'go build -o /tmp/plugintool . && cd /src && /tmp/plugintool validate'
   ```
   La CI exécute la même vérification sur chaque plugin.
7. Lancez le langage depuis l'UI (fichier seul **et** projet), puis mettez à jour le tableau du README (`README.md`, `README.fr.md`), `THIRD_PARTY.md` / `THIRD_PARTY.fr.md` (licences) et régénérez Dependabot avec `.github/scripts/gen-dependabot.sh`.

## Intégration continue

`.github/workflows/ci.yml` s'exécute sur chaque pull request et push sur `main` : actionlint, shellcheck, hadolint (Dockerfile racine et chaque plugin), tests de plugintool et `plugintool validate`, `go vet` / tests / govulncheck, typecheck du frontend, build et budget de 500 Kio pour le bundle initial, `npm audit`, build d'image + test de fumée pour les plugins touchés par le diff, et un test de bout en bout (core + `lang-lua`, hello via WebSocket). Toutes les GitHub Actions sont épinglées sur un SHA de commit (`plugintool actions --check`).

Seuls les jobs concernés par un changement s'exécutent : le job `changes` (`.github/scripts/changes.sh`) compare la pull request à sa base, donc un changement de documentation ne lance aucun build. Tout s'exécute quand la CI elle-même change, lors d'un lancement manuel, du run hebdomadaire planifié et quand la release appelle la CI. CodeQL ne tourne que si du code change dans `server/`, `frontend/` ou `tools/`, plus une fois par semaine.

## Releases

**Une release se fait uniquement en lançant le workflow `Release` (`workflow_dispatch`).** Ne créez jamais de tag ni de GitHub Release à la main, et ne poussez jamais d'images sur GHCR vous-même : rien n'est publié sur un push ou une fusion. Voir [`docs/RELEASING.fr.md`](docs/RELEASING.fr.md).

## Pull requests

- Une PR par sujet, avec une description du « pourquoi ».
- La CI (typecheck, build, `go vet`, tests, build Docker) doit passer.
- La documentation existe en anglais et en français : mettez à jour les deux versions.
- Pour un changement visible dans l'UI, joignez une capture d'écran.
