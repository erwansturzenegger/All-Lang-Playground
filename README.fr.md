[English](README.md) | **Français**

# allLang Playground

> Un IDE web auto-hébergé, léger et rapide pour **coder, compiler, exécuter et tester dans 12 langages** — chaque langage dans son propre conteneur, créé à la demande, avec une vraie limite mémoire et un bouton kill qui marche.

[🌐 Site web](https://erwansturzenegger.github.io/All-Lang-Playground/fr/) · [🗺️ Roadmap](ROADMAP.fr.md)

![Exécution d'un fichier Java](docs/screenshot-run.png)

## Pourquoi

Les IDE en ligne sont soit lourds (VS Code serveur, ~300 Mo+ de RAM avant d'écrire une ligne), soit limités à un langage. allLang Playground vise l'inverse :

- **Le core pèse ~10 Mo de RAM** (un binaire Go statique) et sert l'UI, l'API, les terminaux et le proxy de ports.
- **Un conteneur par langage, seulement quand il sert.** Pas besoin d'une JVM pour faire du JS : chaque toolchain est une image séparée qu'on installe en un clic depuis l'UI, et son conteneur s'arrête tout seul après 10 min d'inactivité.
- **Rapide** : un run démarre en ~170–330 ms une fois le langage installé (Java compris).
- **Mémoire maîtrisée** : limite noyau (cgroup) par langage, limite optionnelle par run, état `OOM` explicite, kill fiable de tout l'arbre de processus.

## Fonctionnalités

- Éditeur **CodeMirror 6** : onglets, coloration lazy-loadée pour ~25 langages, recherche, multi-curseurs, autosave.
- **Terminaux xterm.js** : un par run + terminaux libres dans n'importe quel langage, redimensionnables.
- **Run en un raccourci** (`Ctrl/Cmd+Enter`) : la commande est détectée (fichier seul ou projet `pom.xml`, `package.json`, `Cargo.toml`, `go.mod`, `*.csproj`...) et reste éditable.
- **Gestion des dépendances** sans configuration : JBang `//DEPS` pour Java, PEP 723 + `uv` pour Python, npm/pnpm, go mod, cargo, composer, bundler, NuGet — caches partagés et persistants.
- **Proxy de ports** : une app qui écoute sur `8080` est visible sur `https://votre-domaine/8080/` (ou `https://8080.votre-domaine/`), avec aperçu intégré.
- Panneaux **Langages** (installer, désinstaller, démarrer, arrêter, limite RAM), **Processus** (RSS, CPU, kill), **Ports**.
- **Quick open** (`Ctrl+P`), **palette de commandes** (`Ctrl+Shift+P`), **recherche globale** (`Ctrl+Shift+F`, ripgrep).
- **Upload de fichiers et de dossiers complets** (glisser-déposer ou bouton, arborescence conservée), téléchargement de fichiers ou de dossiers en `.tar.gz`.
- Barre de statut avec la RAM en direct (core + chaque langage).
- Bundle initial ~460 Ko, aucun framework, aucune police ni CDN externe.

| Langage | Outils inclus |
|---|---|
| 🟩 Node.js 22 | npm, pnpm, tsx, TypeScript |
| 🥟 Bun · 🦕 Deno | runtimes natifs |
| 🐍 Python 3.13 | uv, pip |
| ☕ Java 21 (+ Kotlin) | Temurin JDK, JBang, Maven |
| 🐹 Go 1.23 | |
| 🦀 Rust | rustc, cargo |
| ⚙️ C / C++ | gcc/g++, make, CMake, gdb, clang-format |
| 🐘 PHP 8.3 | Composer |
| 💎 Ruby 3.3 | Bundler |
| 🟪 .NET 8 | SDK, `csrun` pour les fichiers `.cs` isolés |
| 🌙 Lua 5.4 | |
| 🐚 Bash | dans le core, rien à installer |

## Démarrage rapide

Prérequis : Docker (Engine 24+, cgroup v2) et Docker Compose.

```bash
git clone https://github.com/erwansturzenegger/All-Lang-Playground.git && cd All-Lang-Playground
cp .env.example .env
# éditer .env : PG_PASSWORD (≥ 8 caractères) et PG_SECRET (openssl rand -hex 32)
make up            # build + démarre le core sur http://127.0.0.1:7000
```

Ouvrez http://127.0.0.1:7000, connectez-vous, puis installez les langages voulus depuis le panneau **Langages**. On peut aussi les préconstruire avec `make langs` (tous) ou `make lang L=java` (un seul).

Autres commandes : `make down`, `make logs`, `make build`, `make dev` (frontend en watch + `go run`, voir le `Makefile`).

### Mise en production

Placez le core derrière un reverse proxy HTTPS. Des exemples prêts à l'emploi sont fournis : [`deploy/Caddyfile`](deploy/Caddyfile) et [`deploy/nginx.conf`](deploy/nginx.conf) (WebSockets et streaming inclus). Pour le mode sous-domaine des ports (`8080.code.example.com`), définissez `PG_DOMAIN` et un DNS + certificat wildcard.

## Architecture

```
navigateur ──HTTPS──> reverse proxy ──> pg-core :7000  (binaire Go ~10 Mo RAM)
                                          │ UI embarquée + API + WebSockets + proxy de ports
                                          │ pilote Docker via /var/run/docker.sock
                                          │ volumes : /workspace (code), /cache (m2, npm, uv, cargo...)
                                          ▼
              conteneurs annexes, un par langage, créés à la demande
              alllang-sc-java   alllang-sc-python   alllang-sc-node ...
                --network container:pg-core   même localhost → /8080/ marche directement
                --pid container:pg-core       le core voit et tue tous les processus
                --memory N                    vraie limite RAM noyau par langage
```

- Les runs passent par l'API Docker Engine (exec + hijack) : **aucun processus client** ne reste dans le core pendant un run.
- Chaque session est marquée par `PG_SESSION=<id>` dans son environnement : le core retrouve tous ses processus via `/proc` pour la mémoire, le CPU et le kill (SIGTERM, puis SIGKILL après 2 s).
- Détails, API REST/WebSocket et format du catalogue : [`docs/ARCHITECTURE.fr.md`](docs/ARCHITECTURE.fr.md).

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
| Limite par run (champ « Mo » de la barre de run) | watchdog 1 s sur la RSS cumulée de la session |
| Arrêt après inactivité (`PG_IDLE_STOP_MIN`, 10 min) | le conteneur du langage est supprimé, les caches restent |
| JVM | `jrun` lance avec `-XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxRAMPercentage=75` (surchargeable via `PG_JVM_OPTS`) |
| .NET / Node | `DOTNET_gcServer=0`, heap limité ; `--max-old-space-size` |

## Dépendances par langage

Règle : si un fichier marqueur (`pom.xml`, `package.json`, `Cargo.toml`...) existe en remontant les dossiers, la commande projet s'exécute dans le dossier du marqueur ; sinon, le fichier est exécuté seul. Un fichier `.alllang.json` (`{"lang":"java","command":"..."}`) dans un dossier force la commande.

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

## Proxy de ports

- **Par chemin** : `https://code.example.com/8080/` (préfixe retiré, en-tête `X-Forwarded-Prefix`). Les apps qui génèrent des chemins absolus (`/static/app.js`) peuvent casser ; un repli basé sur le `Referer` en rattrape une partie.
- **Par sous-domaine** (si `PG_DOMAIN` est défini) : `https://8080.code.example.com/`, sans aucune réécriture, compatible avec toutes les apps.

## Ajouter un langage

1. `langs/<id>/Dockerfile` : base officielle Debian bookworm (slim), `bash git curl ca-certificates procps`, caches vers `/cache/<outil>`, `WORKDIR /workspace`, pas d'`ENTRYPOINT`/`CMD` bloquant.
2. Une entrée dans `langs/catalog.json` (`id, name, icon, description, defaultMemMB, extensions, versionCmd, env, fileRun, projectRun, shell` ; placeholders `{file} {name} {path} {dir}`).
3. `make lang L=<id>`, puis testez depuis l'UI. Voir [`CONTRIBUTING.fr.md`](CONTRIBUTING.fr.md).

![Panneau Langages](docs/screenshot-langs.png)

## Roadmap

Voir [`ROADMAP.fr.md`](ROADMAP.fr.md) pour les évolutions prévues. Une démo et une présentation sont sur le [site du projet](https://erwansturzenegger.github.io/All-Lang-Playground/fr/).

## Licence

[MIT](LICENSE). Les composants tiers (bibliothèques embarquées, images de base, toolchains) gardent leurs propres licences : l'inventaire complet est dans [`THIRD_PARTY.fr.md`](THIRD_PARTY.fr.md). L'UI propose aussi un lien « Licences tierces » qui affiche les textes complets des licences embarquées.

Ce projet n'est affilié à aucun des éditeurs des langages et outils cités. Les noms et logos appartiennent à leurs propriétaires respectifs.
