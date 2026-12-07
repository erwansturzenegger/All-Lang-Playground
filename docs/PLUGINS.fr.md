[English](PLUGINS.md) | **Français**

# Plugins, versions de langages et registre — spécification v1

Statut : **acceptée** (ADR-0001). Ce document est le contrat partagé par le core (`server/`), l'UI (`frontend/`), les plugins (`plugins/`), l'outillage (`tools/plugintool/`) et la CI (`.github/workflows/`).

## 1. Décisions

| # | Décision | Justification |
|---|---|---|
| D1 | Chaque langage est un **plugin**. Une installation neuve contient **uniquement le core (Bash)**. | Rien de lourd n'est installé sans demande. |
| D2 | Une image Docker **par (langage, version)** : `alllang-<lang>:<version>` (roadmap §1.1, option A). | Isolation, limite de RAM stricte par version, cohérent avec le modèle sidecar. |
| D3 | Les images multi-arch pré-construites (`linux/amd64`, `linux/arm64`) sont publiées sur GHCR **uniquement par le workflow de release**, et tirées **par digest**. | Installation en quelques secondes, reproductible, inviolable sans trace. |
| D4 | Le build local depuis le `Dockerfile` du plugin reste toujours possible (hors ligne, réseau isolé, architecture inconnue). | Aucune dépendance stricte à GHCR. |
| D5 | Le registre est un `index.json` **statique** sur GitHub Pages, régénéré à chaque release. Seul le core le récupère (pas de CORS, un seul point de confiance). | Hébergement gratuit, aucun serveur. |
| D6 | Intégrité : sha256 de chaque archive/manifeste dans l'index ; images par digest ; signatures Sigstore keyless (cosign) et attestations de provenance GitHub sur les images ; signature ed25519 **optionnelle** de `index.json` (`index.json.sig`) quand le secret de dépôt `REGISTRY_SIGNING_KEY` existe. Le core vérifie la signature quand une clé publique est configurée (`PG_REGISTRY_PUBKEY`, clé brute de 32 octets en base64) et refuse une signature invalide. | Défense en profondeur sans secret obligatoire. |
| D8 | **Seules les release lines sont sélectionnables** (Java `17`, Node `24`, .NET `10`, Go `1.27`, Python `3.13`, PHP `8.4`… c'est-à-dire la version qu'un projet épingle en pratique). Chaque image est construite depuis le tag amont flottant de cette ligne : elle contient donc toujours la **dernière mineure/patch** de la ligne au moment du build. Les fichiers de projet avec une version précise (`17.0.2`, `3.13.1`) sont ramenés à leur ligne. | Choix simple, toujours à jour. |
| D9 | **Ne jamais reconstruire une image identique.** Chaque image a une *empreinte* (fingerprint) = sha256 de (`Dockerfile` du plugin + autres fichiers du plugin hors `README.md`/`test/` + build args + digest résolu de chaque image `FROM` pour la plateforme cible). Les images publiées portent le label `alllang.fingerprint` et le tag `<version>-fp-<fingerprint[0:12]>`. Si ce tag existe déjà sur GHCR, la release le **re-tague** (`docker buildx imagetools create`) au lieu de construire. Un nouveau patch amont change le digest de base, donc déclenche une reconstruction. | Économise des minutes de runner et de l'espace registre. |
| D7 | Types de plugin réservés dans le schéma : `language` (implémenté), `theme`, `template`, `ui` (plus tard). | Compatibilité ascendante. |

## 2. Organisation du dépôt

```
plugins/
  lang-<id>/
    manifest.json        # schéma ci-dessous
    Dockerfile           # ARG VERSION=<defaultVersion>; FROM ...:${VERSION}...
    README.md            # outils, licences, notes (anglais)
    test/hello.<ext>     # programme de test de fumée
    test/expected.txt    # sortie standard attendue exacte (saut de ligne final ignoré)
tools/plugintool/        # Go (stdlib seulement): validate, matrix, index, sign, notes, pack
```

L'image du core embarque tout l'arbre `plugins/` dans `/app/plugins` (`PG_PLUGINS_DIR`) afin que les plugins fournis puissent être construits hors ligne. `langs/` n'existe plus.

## 3. `manifest.json` (schéma 1)

```jsonc
{
  "schema": 1,
  "id": "lang-java",                 // ^[a-z0-9][a-z0-9-]{1,40}$, préfixe = type
  "type": "language",
  "version": "1.0.0",                // semver du plugin (à incrémenter quand le plugin change)
  "name": "Java",
  "icon": "☕",
  "description": { "en": "…", "fr": "…" },
  "homepage": "https://openjdk.org",
  "license": "MIT",                  // licence des fichiers du plugin eux-mêmes
  "toolLicenses": [ { "name": "OpenJDK", "license": "GPL-2.0-only WITH Classpath-exception-2.0" } ],
  "tags": ["jvm", "compiled"],       // tags libres ; aussi utilisés par les bundles du premier lancement
  "bundles": ["jvm", "backend"],     // voir §7
  "tiobe": 3,                        // rang TIOBE (déc. 2026) ou null
  "compat": { "core": ">=1.0.0" },
  "permissions": ["docker.image", "network"],
  "language": {
    "id": "java",                    // id d'exécution : image alllang-java:<v>, sidecar alllang-sc-java-<v>
    "defaultVersion": "25",
    "versions": [                    // la plus récente d'abord ; chacune = une image
      { "version": "25", "label": "Temurin 25 (LTS)", "buildArgs": { "VERSION": "25" }, "lts": true },
      { "version": "21", "label": "Temurin 21 (LTS)", "buildArgs": { "VERSION": "21" }, "lts": true }
    ],
    "versionFiles": [                // détection par projet, la première correspondance gagne (voir §5)
      { "file": ".java-version" },
      { "file": ".sdkmanrc", "regex": "^java=(\\d+)" },
      { "file": "pom.xml", "regex": "<maven\\.compiler\\.release>(\\d+)<" }
    ],
    "toolVersions": { "asdf": "java" }, // clé utilisée dans .tool-versions
    "defaultMemMB": 1024,
    "extensions": [".java", ".kt", ".kts"],
    "codemirror": "java",            // clé de coloration connue de l'UI (ou null)
    "versionCmd": "java -version 2>&1 | head -1",
    "env": { },
    "fileRun": { ".java": "jrun {file}" },
    "format": { ".java": "google-java-format -i {files}" }, // optional
    "debug": {                       // optional, see below
      "fileRun": { ".java": "jdebug --port {port} {file}" },
      "projectRun": [ { "marker": "pom.xml", "command": "mvn -q exec:exec -Ddebug.port={port}" } ],
      "request": "attach", "config": { }
    },
    "projectRun": [ { "marker": "pom.xml", "command": "mvn -q compile exec:java" } ],
    "shell": "bash",
    "test": { "file": "test/hello.java", "command": "jrun test/hello.java" }
  }
}
```

Les chaînes de version respectent `^[a-z0-9][a-z0-9.+-]{0,30}$`. Le tag d'image et le suffixe du sidecar reprennent la version telle quelle (`alllang-rust:nightly`, `alllang-sc-rust-nightly`). Placeholders dans les commandes : `{file} {name} {path} {dir}` (inchangés).

`format` (facultatif, core 2.1+) associe une extension de `extensions` à la commande du formateur lancée par **Formater** dans l'explorateur et l'éditeur (`Maj+Alt+F`). Elle tourne dans le conteneur du langage depuis `/workspace`, `{files}` étant remplacé par les chemins des fichiers entre quotes (relatifs à `/workspace`, 100 au plus par appel). L'outil doit être présent dans l'image : la commande doit fonctionner hors ligne et modifier les fichiers sur place. Les cores plus anciens ignorent le champ.

`debug` (facultatif, core 2.2+) active **Déboguer** (`F5`) pour le langage. `fileRun` et `projectRun` fonctionnent comme pour l'exécution mais lancent le programme sous un agent de débogage qui sert le [Debug Adapter Protocol](https://microsoft.github.io/debug-adapter-protocol/) en TCP sur `127.0.0.1:{port}` ; chaque commande doit contenir `{port}`, que le core remplace par un port libre. Un agent qui a besoin d'un second port (Node.js : le serveur DAP js-debug sur `{port}`, l'inspecteur du programme sur `{port2}`) peut aussi utiliser `{port2}`. Le programme tourne comme une session d'exécution normale (terminal, limite mémoire, processus). Le navigateur parle ensuite DAP à l'agent via `GET /_/ws/debug/{session}` : il envoie `initialize`, puis `request` (`attach`, par défaut, ou `launch`) avec `config` comme arguments. Les chaînes de `config` peuvent utiliser `{port}`, `{port2}` (une chaîne réduite à un placeholder de port devient un nombre), `{cwd}` (dossier absolu du projet) et `{workspace}`. Les chemins sont échangés en absolu sous `/workspace`. L'agent doit être présent dans l'image. Les adaptateurs qui ouvrent des sessions enfants via la requête inverse `startDebugging` (js-debug) sont pris en charge : chaque enfant est une autre connexion au même port. Exemple (Python) : `"fileRun": { ".py": "python -m debugpy --listen 127.0.0.1:{port} --wait-for-client {file}" }`, `"config": { "justMyCode": true }`.

## 4. Images

| Image | Où | Tags |
|---|---|---|
| Locale | construite ou tirée par le core | `alllang-<lang>:<version>` (labels `alllang.plugin=<id>`, `alllang.plugin.version`, `alllang.lang`, `alllang.version`) |
| Publiée | `ghcr.io/erwansturzenegger/alllang-<lang>` | `<version>` (mobile), `<version>-v<release>`, `<version>-fp-<fingerprint12>` (adressé par le contenu, réutilisé d'une release à l'autre) |
| Core | `ghcr.io/erwansturzenegger/alllang-core` | `<release>`, `<major>.<minor>`, `latest` |

Installation = `docker pull <ref>@<digest de cette architecture>` puis tag sous le nom local ; si le registre n'a pas d'image pour cette architecture/version ou est injoignable → `docker build --build-arg VERSION=…` depuis le dossier du plugin (fourni ou archive téléchargée). La progression passe par le WebSocket de jobs existant.

## 5. Résolution de version (par run / terminal)

Pour un fichier ou un dossier, le core résout la version du langage `L` :

1. Version explicite dans la requête (champ `version`).
2. `.alllang.json` le plus proche en remontant depuis le dossier : `{"versions": {"java": "17"}}` (accepte aussi les anciennes clés `{"lang","command"}` plus `"version"`).
3. Fichier de version le plus proche parmi `language.versionFiles`, puis `.tool-versions` (`<clé asdf> <version>`). Les valeurs sont normalisées vers une version disponible par correspondance exacte, puis par préfixe (`17.0.2` → `17`, `3.12.1` → `3.12`, `^8.3` → `8.3`).
4. La version **installée** par défaut du langage (choisie par l'utilisateur, stockée dans l'état), sinon `defaultVersion`.

`GET /_/api/detect` renvoie `version`, `versionSource` (`request|alllang.json|<nom du fichier>|default`) et `versionInstalled`.

## 6. Registre `index.json` (publié sur `https://erwansturzenegger.github.io/All-Lang-Playground/plugins/index.json`)

```jsonc
{
  "schema": 1,
  "generatedAt": "2026-12-06T12:00:00Z",
  "release": "v1.0.0",
  "core": { "image": "ghcr.io/erwansturzenegger/alllang-core", "version": "1.0.0", "digest": "sha256:…" },
  "plugins": [
    {
      "id": "lang-java", "type": "language", "version": "1.0.0",
      "name": "Java", "icon": "☕", "description": { "en": "…", "fr": "…" },
      "tags": ["jvm"], "bundles": ["jvm"], "tiobe": 3, "compat": { "core": ">=1.0.0" },
      "manifest": "lang-java/1.0.0/manifest.json", "manifestSha256": "…",
      "archive":  "lang-java/1.0.0/lang-java-1.0.0.tar.gz", "archiveSha256": "…", "archiveSize": 1234,
      "images": {
        "25": { "ref": "ghcr.io/erwansturzenegger/alllang-java:25-v1.0.0",
                "digest": "sha256:…",                       // digest de l'index multi-arch
                "platforms": { "linux/amd64": "sha256:…", "linux/arm64": "sha256:…" },
                "fingerprint": "…", "reused": true, "builtIn": "v1.0.0",
                "sizeMB": 210, "toolVersion": "openjdk version \"25.0.1\"" }
      }
    }
  ]
}
```

Les chemins sont relatifs à l'URL de l'index. `index.json.sig` (optionnel) = signature ed25519 en base64 des octets exacts de `index.json`.

## 7. Bundles du premier lancement

Valeurs de `bundles` : `web` (node, bun, deno, php, typescript), `systems` (c/cpp, rust, go, zig-like, asm), `jvm`, `dotnet`, `data` (python, r, julia, sql, octave), `logic` (prolog), `scripting` (python, ruby, perl, lua), `mobile` (swift, dart, objc), `legacy` (fortran, cobol, pascal, ada). L'assistant de premier lancement propose « Core seul » (par défaut) ou n'importe quel ensemble de bundles.

## 8. État et configuration du core

L'état vit dans `PG_STATE_DIR` (défaut `/cache/.alllang`) : `state.json` = `{ "firstRunDone": bool, "plugins": { "<id>": { "version": "1.0.0", "source": "registry|bundled", "defaultVersion": "21", "versions": { "21": { "memLimitMB": 1024 } } } } }`, archives téléchargées dans `plugins/<id>/<version>/`. Les écritures sont atomiques (fichier temporaire + renommage).

| Variable | Défaut | Signification |
|---|---|---|
| `PG_PLUGIN_REGISTRY` | `https://erwansturzenegger.github.io/All-Lang-Playground/plugins/` | URL de base du registre ; `file:///path/` pour les miroirs isolés ; `off` le désactive |
| `PG_REGISTRY_PUBKEY` | clé intégrée (images de release) | clé publique ed25519 du registre en base64 ; `index.json.sig` est obligatoire dès qu'une clé est connue. Les images de release intègrent la clé officielle ; indiquer une autre clé pour un registre personnalisé, ou `none` pour désactiver la vérification |
| `PG_PLUGINS_DIR` | `/app/plugins` | plugins fournis |
| `PG_STATE_DIR` | `/cache/.alllang` | état et téléchargements |
| `PG_PREFER_BUILD` | `0` | `1` = toujours construire localement au lieu de tirer |

## 9. Ajouts à l'API HTTP

Le tout sous l'authentification existante. Erreurs : `{"error": "..."}` en anglais.

| Méthode et chemin | Corps | Réponse |
|---|---|---|
| `GET /_/api/plugins` | — | `{ registry: {url, ok, error, release, fetchedAt, signed, verified}, firstRun: bool, coreVersion, plugins: [Plugin] }` |
| `POST /_/api/plugins/refresh` | — | identique à GET (force la récupération du registre) |
| `POST /_/api/plugins/{id}/install` | `{ "versions": ["21"]? }` (défaut : defaultVersion) | `{ jobId }` |
| `POST /_/api/plugins/{id}/update` | — | `{ jobId }` |
| `POST /_/api/plugins/{id}/uninstall` | `{ "removeImages": true }` | `{ ok: true }` |
| `POST /_/api/firstrun` | `{ "plugins": ["lang-python", …] }` (vide = core seul) | `{ jobIds: [] }` |
| `GET /_/api/langs` | — | liste existante, désormais **une entrée par langage installé** avec `versions: [LangVersion]`, `defaultVersion`, `pluginId` |
| `POST /_/api/langs/{id}/install` | `{ "version": "17" }` | `{ jobId }` (ajoute une version) |
| `POST /_/api/langs/{id}/uninstall` | `{ "version": "17" }` | `{ ok }` |
| `POST /_/api/langs/{id}/start` · `/stop` | `{ "version": "17" }` | `{ ok }` |
| `PUT /_/api/langs/{id}/config` | `{ "version": "17", "memLimitMB": 512, "default": true }` | `{ ok }` |
| `GET /_/api/detect?path=…&version=…` | — | ajoute `version`, `versionSource`, `versionInstalled`, `versions` (disponibles) |
| `POST /_/api/project/version` | `{ "path": "dir/file", "lang": "java", "version": "17" }` | écrit/fusionne `.alllang.json` à la racine du projet (dossier du marqueur, sinon dossier du fichier) |
| `POST /_/api/sessions` | ajoute `version` (optionnel, résolu selon §5) | inchangée |
| `PATCH /_/api/sessions/{id}` | `{ "title": "…" }` | `SessionInfo` |

`Plugin` = `{ id, type, name, icon, description{en,fr}, tags, bundles, tiobe, latestVersion, installedVersion|null, source: "registry|bundled", updateAvailable, compatible, sizeMB?, language: { id, defaultVersion, versions: [{ version, label, lts, installed, prebuilt }] } }`.
`LangVersion` = `{ version, label, installed, building, running, imageSizeMB, memLimitMB, memUsedBytes, toolVersion, isDefault }`.
`SessionInfo` reçoit `version`.

## 10. Pipeline de release (résumé)

Workflow `Release`, `workflow_dispatch` uniquement (entrées : `bump` = auto|patch|minor|major, `version` explicite optionnelle). Il exécute toute la CI, calcule chaque empreinte, **réutilise** les images dont l'empreinte existe déjà sur GHCR, construit et teste (test de fumée) uniquement les autres (core + versions de langages) nativement sur amd64 et arm64, pousse sur GHCR, signe (cosign keyless) et atteste, scanne (Trivy), produit les SBOM, génère `index.json` et les archives de plugins, écrit les notes de version, **puis** crée le tag et la GitHub Release, et déploie enfin GitHub Pages (site + registre). Rien n'est poussé sur GHCR ni sur Pages en dehors de ce workflow.
