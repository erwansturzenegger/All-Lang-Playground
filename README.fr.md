[English](README.md) | **Français**

<p align="center"><img src="docs/assets/banner.svg" alt="allLang Playground" width="880"></p>

<p align="center">

[![Release](https://img.shields.io/github/v/release/erwansturzenegger/All-Lang-Playground?style=flat-square&color=2e9e6a)](https://github.com/erwansturzenegger/All-Lang-Playground/releases/latest) [![CI](https://img.shields.io/github/actions/workflow/status/erwansturzenegger/All-Lang-Playground/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/erwansturzenegger/All-Lang-Playground/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-2e9e6a?style=flat-square)](LICENSE) ![Languages](https://img.shields.io/badge/languages-25-2e9e6a?style=flat-square) ![Platforms](https://img.shields.io/badge/platform-amd64%20%7C%20arm64-6b7c80?style=flat-square)

</p>

> Un IDE web auto-hébergé, léger et rapide pour **coder, compiler, exécuter et tester dans 25 langages** — chaque langage dans son propre conteneur, créé à la demande, avec une vraie limite mémoire et un bouton kill qui marche.

[Site web](https://erwansturzenegger.github.io/All-Lang-Playground/fr/) · [Releases](https://github.com/erwansturzenegger/All-Lang-Playground/releases) · [Roadmap](ROADMAP.fr.md) · [Spécification des plugins](docs/PLUGINS.fr.md)

![Exécution d'un fichier Java](docs/screenshot-run.png)

## Pourquoi

Les IDE en ligne sont soit lourds (VS Code serveur, ~300 Mo+ de RAM avant d'écrire une ligne), soit limités à un langage. allLang Playground vise l'inverse :

- **Le core pèse ~10 Mo de RAM** (un binaire Go statique) et sert l'UI, l'API, les terminaux et le proxy de ports.
- **Core seul par défaut.** Une installation neuve ne contient que le core (Bash). Chaque langage est un plugin, installé en un clic (ou depuis l'assistant de premier lancement) sous forme d'image pré-construite, et son conteneur s'arrête tout seul après 10 min d'inactivité.
- **Rapide** : un run démarre en ~170–330 ms une fois le langage installé (Java compris).
- **Mémoire maîtrisée** : limite noyau (cgroup) par langage, limite optionnelle par run, état `OOM` explicite, kill fiable de tout l'arbre de processus.

## Fonctionnalités

- **Un atelier digne d'un IDE de bureau dans un onglet** : barre de menus (Fichier, Édition, Sélection, Affichage, Atteindre, Exécution, Terminal, Fenêtre, Aide) où chaque commande affiche son raccourci, menus contextuels partout, champ de recherche central, dialogues natifs et fenêtre de réglages (apparence, couleur d'accent, éditeur, exécution et **raccourcis clavier modifiables**). Les raccourcis et l'ordre des boutons suivent le système (`⌘` sur macOS, `Ctrl` ailleurs) ; en plein écran, le navigateur laisse aussi passer `Ctrl/⌘+W`, `N` et `T`.
- **Configurations d'exécution** : lancez le fichier courant sans rien régler, ou enregistrez des configurations nommées (fichier ou commande, langage et version, dossier de travail, arguments, variables d'environnement, limite mémoire) pour ce navigateur ou pour l'espace de travail dans `.alllang/run.json`. Le contrôle d'exécution de la barre de titre affiche la durée et le code de sortie.
- Éditeur **CodeMirror 6** : onglets, coloration syntaxique chargée à la demande, recherche, multi-curseur, sauvegarde automatique.
- **Explorateur** : tri naturel (`#2` avant `#10`), sélection multiple (`Ctrl/Cmd+clic`, `Maj+clic`, `Ctrl+A`), couper/copier/coller/dupliquer, glisser-déposer (`Ctrl` enfoncé pour copier), téléchargement d'une sélection en `.tar.gz`, **Formater** (`Maj+Alt+F`) avec le formateur de chaque langage, rafraîchissement automatique quand les fichiers changent sur le disque (les fichiers ouverts sont rechargés aussi).
- **Run en un raccourci** (`Ctrl/Cmd+Entrée`) : la commande est détectée (fichier seul ou projet avec `pom.xml`, `package.json`, `Cargo.toml`, `go.mod`, `*.csproj`...) et reste modifiable.
- **Débogueur** (`F5`, Python, Node.js et TypeScript) : points d'arrêt dans la marge (`F9`) avec conditions, nombre de passages et logpoints, pas à pas principal, détaillé et sortant (`F10`, `F11`, `Maj+F11`), variables modifiables pendant la pause, expressions espionnes, pile des appels, arrêt sur exception, console de débogage et valeurs au survol. Basé sur le Debug Adapter Protocol, d'autres langages suivront.
- **Gestionnaire de versions de langages** : choix de la version depuis la barre d'état ou le menu Exécution, par fichier ou par projet. Voir [Versions de langages](#versions-de-langages).
- **Terminaux** (xterm.js) : un par run plus des terminaux libres dans le conteneur de n'importe quel langage, **Terminal ici** par langage depuis l'explorateur, rattachement après rechargement de la page, recherche (`Ctrl/Cmd+F`, bascules regex et casse), renommage d'un onglet (double-clic), copier/coller (`Ctrl+Maj+C/V`, menu contextuel), liens `fichier:ligne:col` et URL cliquables.
- **Panneau Extensions** et **assistant de premier lancement** : installer, mettre à jour et retirer des langages depuis un registre statique. Voir [Plugins](#plugins).
- **Gestion des dépendances** sans configuration : JBang `//DEPS` pour Java, PEP 723 + `uv` pour Python, npm/pnpm, go mod, cargo, composer, bundler, NuGet et d'autres, avec des caches partagés et persistants.
- **Proxy de ports** : une app qui écoute sur `8080` est visible sur `https://votre-domaine/8080/` (ou `https://8080.votre-domaine/`), avec un aperçu intégré.
- Panneaux **Langages**, **Processus** (RSS, CPU, kill) et **Ports**.
- **Quick open** (`Ctrl+P`, `>` pour les commandes, `:` pour une ligne), **palette de commandes** (`F1` ou `Ctrl+Shift+P`), **recherche globale** (`Ctrl+Shift+F`, ripgrep).
- Éditeur : complétion adaptée au langage (mots-clés, fonctions natives et snippets pour une trentaine de langages), menu contextuel complet (sous-menus ligne, sélection, transformation et repli), retour à la ligne (`Alt+Z`) et zoom (`Ctrl+=`/`Ctrl+-`). Changement d'onglet avec `Alt+PageSuiv`/`Alt+PagePréc` (les navigateurs se réservent `Ctrl+Tab`).
- **Upload de fichiers et de dossiers complets** (glisser-déposer ou bouton, arborescence conservée), téléchargement de fichiers ou dossiers en `.tar.gz`.
- Barre de statut avec la RAM en direct (core + chaque langage), position du curseur, indentation, langage et version, et historique des notifications.
- Aucun framework, aucune police ni CDN externe ; le bundle initial reste sous 500 Kio (contrôlé en CI).

### Langages

25 plugins de langage : le top 30 TIOBE (décembre 2026) exécutable comme conteneurs Linux libres, plus Prolog. Bash est intégré au core. Le tableau est généré depuis [`plugins/*/manifest.json`](plugins/) ; les versions sont des **release lines** (chaque image suit la dernière mineure/patch de sa ligne), le défaut est celui utilisé quand rien d'autre n'est choisi.

| Langage | Versions disponibles | Défaut | Rang TIOBE |
|---|---|---|---|
| Python | 3.15, 3.14, 3.13, 3.12 | 3.14 | 1 |
| C / C++ | 15, 14, 13 | 15 | 2 |
| Java | 25, 21, 17, 11 | 25 | 3 |
| .NET (C#) | 11, 10 | 10 | 5 |
| Bun | 1 | 1 | 6 |
| Deno | 2 | 2 | 6 |
| Node.js | 26, 24, 22 | 24 | 6 |
| SQL | latest | latest | 8 |
| Rust | stable, beta, nightly | stable | 9 |
| PHP | 8.5, 8.4, 8.3 | 8.5 | 10 |
| Visual Basic .NET | 10, 8 | 10 | 11 |
| Go | 1.27, 1.26 | 1.27 | 13 |
| MATLAB (GNU Octave) | 9, 7 | 9 | 14 |
| Perl | 5.42, 5.40 | 5.42 | 15 |
| Swift | 6.2, 6.1 | 6.2 | 16 |
| Fortran | 14, 12 | 14 | 17 |
| Dart | 3 | 3 | 18 |
| Assembly | latest | latest | 19 |
| Object Pascal (Free Pascal) | 3.2 | 3.2 | 20 |
| Lua | 5.4, 5.1, luajit | 5.4 | 23 |
| Ada | 14, 12 | 14 | 24 |
| Objective-C | 14 | 14 | 29 |
| COBOL | 3.2 | 3.2 | 30 |
| Prolog | 11, 10 | 11 | — |
| Ruby | 4.0, 3.4, 3.3 | 4.0 | — |

Six langages du top 30 ne sont pas proposés faute de runtime Linux libre et auto-hébergeable (Scratch, SAS, VB6, ABAP, VBScript, PL/SQL) : voir [`plugins/EXCLUDED.md`](plugins/EXCLUDED.md).

## Démarrage rapide

Prérequis : Docker (Engine 24+, cgroup v2) et Docker Compose.

```bash
git clone https://github.com/erwansturzenegger/All-Lang-Playground.git && cd All-Lang-Playground
cp .env.example .env
# éditer .env : PG_PASSWORD (≥ 8 caractères) et PG_SECRET (openssl rand -hex 32)
PG_VERSION=1.0.0 docker compose up -d   # image du core multi-arch pré-construite sur GHCR
```

Ou construire le core localement : `make up` (build + démarrage).

Le core écoute sur http://127.0.0.1:7000. Ouvrez-le, connectez-vous : l'**assistant de premier lancement** propose « Core seul » (par défaut) ou un ensemble de bundles (web, systèmes, JVM, .NET, data, logique, scripting, mobile, legacy). Vous pouvez changer d'avis à tout moment dans le panneau **Extensions**. Les images de langage sont pré-construites et tirées par digest depuis GHCR (de quelques secondes à une minute) ; s'il n'existe pas d'image pour votre architecture, ou si le registre est injoignable, elles sont construites localement depuis le `Dockerfile` du plugin (`make plugins` les pré-construit toutes, `make plugin P=java V=21` une seule).

Autres commandes : `make down`, `make logs`, `make build`, `make dev` (frontend en watch + `go run`, voir le `Makefile`).

### Configuration

Dans `.env` (voir `.env.example`) ou dans l'environnement du core :

| Variable | Défaut | Signification |
|---|---|---|
| `PG_PASSWORD` | obligatoire | mot de passe de connexion (≥ 8 caractères) |
| `PG_SECRET` | aléatoire à chaque démarrage | clé HMAC du cookie de session (à définir pour rester connecté après un redémarrage) |
| `PG_DOMAIN` | vide | active le mode sous-domaine pour les ports |
| `PG_IDLE_STOP_MIN` | `10` | arrête un conteneur de langage après N minutes d'inactivité |
| `PG_VERSION` | `latest` | tag de l'image du core tirée par `docker-compose.yml` |
| `PG_PLUGIN_REGISTRY` | registre officiel sur GitHub Pages | URL de base du registre ; `file:///chemin/` pour un miroir hors ligne ; `off` le désactive (les plugins fournis sont alors construits localement) |
| `PG_REGISTRY_PUBKEY` | clé intégrée (images de release) | clé publique ed25519 du registre en base64 ; `index.json.sig` est obligatoire dès qu'une clé est connue. Les images de release intègrent la clé officielle ; indiquer une autre clé pour un registre personnalisé, ou `none` pour désactiver la vérification |
| `PG_PREFER_BUILD` | `0` | `1` = toujours construire les images de langage localement au lieu de les tirer |

### Mise en production

Placez le core derrière un reverse proxy HTTPS. Des exemples prêts à l'emploi sont fournis : [`deploy/Caddyfile`](deploy/Caddyfile) et [`deploy/nginx.conf`](deploy/nginx.conf) (WebSockets et streaming inclus). Pour le mode sous-domaine des ports (`8080.code.example.com`), définissez `PG_DOMAIN` et utilisez un enregistrement DNS wildcard + un certificat wildcard.

## Plugins

Chaque langage est un plugin (`plugins/lang-<id>/` : manifeste, Dockerfile, test de fumée). Le core télécharge un **registre statique** (`index.json`, publié sur GitHub Pages à chaque release, avec une [page de catalogue](https://erwansturzenegger.github.io/All-Lang-Playground/fr/plugins.html) consultable) et installe depuis celui-ci. Intégrité : sha256 de chaque archive, images tirées **par digest**, signatures cosign keyless et provenance de build sur les images, et signature ed25519 optionnelle de l'index vérifiée avec `PG_REGISTRY_PUBKEY`. Réseau isolé ? Miroitez le registre et pointez `PG_PLUGIN_REGISTRY` vers un chemin `file:///`. Spécification complète : [`docs/PLUGINS.fr.md`](docs/PLUGINS.fr.md).

## Versions de langages

- Plusieurs versions par langage, chacune dans sa propre image (`alllang-<lang>:<version>`) et son propre sidecar avec sa propre limite mémoire. Seules les **release lines** sont proposées (Java `21`, Node `24`, Python `3.13`...) ; une image contient toujours la dernière mineure/patch de sa ligne au moment du build. Rust propose `stable`, `beta` et `nightly`.
- Un projet peut épingler des versions dans un fichier `.alllang.json` : `{"versions": {"java": "17", "node": "22"}}` (le parent le plus proche l'emporte). **Exécution > Version du langage pour le projet…** l'écrit.
- Les fichiers existants sont aussi détectés (`.tool-versions`, `.nvmrc`, `.python-version`, `pom.xml`, `go.mod`... selon le langage ; voir `versionFiles` dans chaque manifeste). `17.0.2` correspond à la ligne `17`.
- Ordre de résolution : version de la configuration d'exécution (ou celle choisie avec **Exécution > Langage de ce fichier…**), `.alllang.json`, fichier de version détecté, puis le défaut du langage. Si la version voulue n'est pas installée, l'IDE propose de l'installer.
- Le panneau **Langages** liste chaque version en sous-ligne : installer, désinstaller, démarrer, arrêter, limite RAM et défaut par version.

## Releases et vérification

Les releases ne sont publiées que par le workflow **Release** (manuel). Il publie les images du core et des langages sur GHCR (multi-arch, réutilisées quand leur empreinte de contenu n'a pas changé), les signe et les atteste, les scanne avec Trivy, joint un SBOM SPDX par image et un `SHA256SUMS`, puis crée le tag, la GitHub Release et déploie le registre et le site. Vérifier une image :

```bash
cosign verify ghcr.io/erwansturzenegger/alllang-core:1.0.0 \
  --certificate-identity-regexp 'https://github.com/erwansturzenegger/All-Lang-Playground/.github/workflows/release.yml@.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

Détails (provenance, sommes de contrôle, clé de signature optionnelle de l'index) : [`docs/RELEASING.fr.md`](docs/RELEASING.fr.md). L'historique est dans [`CHANGELOG.md`](CHANGELOG.md).

## Architecture

```
navigateur ──HTTPS──> reverse proxy ──> pg-core :7000  (binaire Go ~10 Mo RAM)
                                          │ UI embarquée + API + WebSockets + proxy de ports
                                          │ pilote Docker via /var/run/docker.sock
                                          │ volumes : /workspace (code), /cache (m2, npm, uv, cargo...)
                                          ▼
              conteneurs annexes, un par langage, créés à la demande
              alllang-sc-java-21   alllang-sc-python-3.13   alllang-sc-node-24 ...
                --network container:pg-core   même localhost → /8080/ marche directement
                --pid container:pg-core       le core voit et tue tous les processus
                --memory N                    vraie limite RAM noyau par langage
```

- Les runs passent par l'API Docker Engine (exec + hijack) : **aucun processus client** ne reste dans le core pendant un run.
- Chaque session est marquée par `PG_SESSION=<id>` dans son environnement : le core retrouve tous ses processus via `/proc` pour la mémoire, le CPU et le kill (SIGTERM, puis SIGKILL après 2 s).
- Détails et API REST/WebSocket : [`docs/ARCHITECTURE.fr.md`](docs/ARCHITECTURE.fr.md). Contrat des plugins, versions et registre : [`docs/PLUGINS.fr.md`](docs/PLUGINS.fr.md).

## Sécurité — à lire avant d'exposer

- **Le socket Docker est monté dans le core, ce qui équivaut à un accès root sur l'hôte.** Quiconque se connecte à l'IDE peut exécuter du code et contrôler la machine. C'est un outil **personnel / mono-utilisateur**, pas un bac à sable multi-tenant.
- Le core refuse de démarrer sans mot de passe d'au moins 8 caractères (sauf `PG_INSECURE=1`, pour le dev local uniquement).
- Toujours derrière HTTPS. Par défaut le port n'est lié qu'à `127.0.0.1`.
- Le proxy de ports est protégé par la même authentification.
- Signaler une vulnérabilité : voir [`SECURITY.fr.md`](SECURITY.fr.md).

## Gestion mémoire

| Mécanisme | Effet |
|---|---|
| `mem_limit: 256m` sur le core | le core lui-même consomme ~10 Mo |
| `--memory` par langage (réglable dans l'UI) | limite noyau ; un run qui la dépasse est tué → état `OOM`, le conteneur survit |
| Limite par run (limite mémoire d'une configuration d'exécution, ou valeur par défaut dans Réglages > Exécution) | watchdog 1 s sur la RSS cumulée de la session |
| Arrêt après inactivité (`PG_IDLE_STOP_MIN`, 10 min) | le conteneur du langage est supprimé, les caches restent |
| JVM | `jrun` lance avec `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxRAMPercentage=75` (surchargeable via `PG_JVM_OPTS`) |
| .NET / Node | `DOTNET_gcServer=0`, heap limité ; `--max-old-space-size` |

## Dépendances par langage

Règle : si un fichier marqueur (`pom.xml`, `package.json`, `Cargo.toml`...) existe en remontant les dossiers, la commande projet s'exécute dans le dossier du marqueur ; sinon, le fichier est exécuté seul. Un fichier `.alllang.json` dans un dossier peut forcer la commande (`{"lang":"java","command":"..."}`, plus `"debug"` pour la commande lancée par **Déboguer**, qui doit contenir `{port}`) et épingler des versions (`{"versions":{"java":"17"}}`).

Les **configurations de run** (le menu à côté de Run) sont enregistrées dans le workspace, dans `.alllang/run.json`, et peuvent donc être versionnées avec le projet. `kind` vaut `file` (un fichier lancé avec sa commande détectée) ou `command` ; `path` et `cwd` sont relatifs au workspace ; `env` définit des variables d'environnement pour le run (64 au plus ; `TERM`, `COLUMNS`, `LINES` et `PG_SESSION` sont réservées) ; `memLimitMB` est la limite par run (0 = aucune).

```json
{
  "configs": [
    {
      "id": "api",
      "name": "API",
      "kind": "file",
      "path": "src/Main.java",
      "lang": "java",
      "version": "21",
      "cwd": "src",
      "args": "--port 8080",
      "env": { "LOG": "debug" },
      "memLimitMB": 512
    },
    { "id": "tests", "name": "Tests", "kind": "command", "command": "mvn test" }
  ]
}
```

| Langage | Fichier seul | Projet (marqueur → commande) | Caches |
|---|---|---|---|
| Java/Kotlin | `jrun F.java` (JBang) : `//DEPS group:artifact:version` en tête de fichier ; les jars d'un dossier `lib/` voisin sont ajoutés au classpath | `pom.xml` → Maven, `build.gradle` → Gradle wrapper | `/cache/jbang`, `/cache/m2` |
| Python | `uv run f.py` ; dépendances inline PEP 723 (`# /// script`) | `pyproject.toml` → `uv run {file}` | `/cache/uv` |
| Node | `node` / `tsx` | `package.json` → `npm start` | `/cache/npm`, `/cache/pnpm` |
| Bun / Deno | `bun f` / `deno run -A f` (imports `npm:` `jsr:`) | `package.json` → `bun run start` ; `deno.json` → `deno task start` | `/cache/bun`, `/cache/deno` |
| Go | `go run f.go` | `go.mod` → `go run .` | `/cache/go` |
| Rust | `rustc -O` puis exécution | `Cargo.toml` → `cargo run` | `/cache/cargo`, `/cache/cargo-target` |
| C/C++ | `gcc` / `g++ -std=c++20` | `CMakeLists.txt`, `Makefile` | — |
| PHP | `php f.php` | `composer.json` → `composer install && php {file}` | `/cache/composer` |
| Ruby | `ruby f.rb` | `Gemfile` → `bundle exec ruby {file}` | `/cache/gem` |
| .NET | `csrun f.cs` | `*.csproj` → `dotnet run` | `/cache/nuget` |
| Lua | `lua f.lua` | — | — |

Autres langages : commandes de run, outils et caches se trouvent dans le `manifest.json` et le `README.md` de chaque plugin sous [`plugins/`](plugins/).

## Proxy de ports

- **Par chemin** : `https://code.example.com/8080/` (préfixe retiré, en-tête `X-Forwarded-Prefix`). Les apps qui génèrent des chemins absolus (`/static/app.js`) peuvent casser ; un repli basé sur le `Referer` en rattrape une partie.
- **Par sous-domaine** (si `PG_DOMAIN` est défini) : `https://8080.code.example.com/`, sans aucune réécriture, compatible avec toutes les apps.

## Ajouter un langage

1. `make plugin-new P=<id>` génère `plugins/lang-<id>/` : `manifest.json`, `Dockerfile` (`ARG VERSION`, image officielle basée sur Debian trixie, `bash git curl ca-certificates procps`, caches dans `/cache/<outil>`, `WORKDIR /workspace`, pas d'`ENTRYPOINT`/`CMD` bloquant), `README.md` et un test de fumée `test/hello.<ext>` avec son `test/expected.txt`.
2. Renseignez le manifeste (nom, icône, versions, extensions, commandes de run, licences des outils ; schéma dans [`docs/PLUGINS.fr.md`](docs/PLUGINS.fr.md)).
3. `make plugin-test P=<id>` construit l'image et exécute le test de fumée. La CI valide le manifeste et lance le même test.
4. Testez depuis l'UI, puis voir [`CONTRIBUTING.fr.md`](CONTRIBUTING.fr.md).

![Panneau Langages](docs/screenshot-langs.png)

## Roadmap

Voir [`ROADMAP.fr.md`](ROADMAP.fr.md) pour les évolutions prévues. Une démo et une présentation sont sur le [site du projet](https://erwansturzenegger.github.io/All-Lang-Playground/fr/).

## Licence

[MIT](LICENSE). Les composants tiers (bibliothèques embarquées, images de base, toolchains) gardent leurs propres licences : l'inventaire complet est dans [`THIRD_PARTY.fr.md`](THIRD_PARTY.fr.md). L'UI propose aussi un lien « Licences tierces » qui affiche les textes complets des licences embarquées.

Ce projet n'est affilié à aucun des éditeurs des langages et outils cités. Les noms et logos appartiennent à leurs propriétaires respectifs.
